#!/usr/bin/env python3
"""Build a ranked list of US IDNs (with at least one acute care hospital) using Perplexity.

Reads PERPLEXITY_API_KEY from env. Queries `sonar-reasoning-pro` in chunks of N
ranks at a time, persists each chunk's raw response to data/raw/, and writes a
consolidated CSV to data/top_health_systems.csv.

Resumable: pass --resume to skip chunks whose raw file already exists.

Run on the Mac Mini via:
    mini-vault run python3 scripts/build_health_systems.py --resume
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib import error, request

API_URL = "https://api.perplexity.ai/chat/completions"
MODEL = "sonar-reasoning-pro"
CHUNK_SIZE = 50
TOTAL = 500

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
RAW_DIR = DATA_DIR / "raw"
CSV_PATH = DATA_DIR / "top_health_systems.csv"

FIELDS = [
    "rank",
    "system_name",
    "hq_city",
    "hq_state",
    "parent_org",
    "ownership_type",
    "num_acute_hospitals",
    "total_hospitals",
    "staffed_beds",
    "net_patient_revenue_usd",
    "employees",
    "website",
    "notes",
    "source",
]


def build_prompt(start: int, end: int, total: int) -> str:
    return f"""You are compiling a definitive ranked list of US Integrated Delivery Networks (IDNs).

DEFINITION OF A SYSTEM (must satisfy all):
- US-headquartered
- Owns or operates AT LEAST ONE acute care hospital
- Functions as an integrated delivery network (multi-facility OR single hospital with owned ambulatory/post-acute care under one parent)

RANKING:
- Rank by most recently reported net patient revenue (USD).
- We are building the top {total} systems overall. In THIS request, return EXACTLY systems ranked #{start} through #{end} (inclusive) by that ordering.
- Do not include systems outside that rank window.
- Do not duplicate systems you would have placed at higher ranks.

ANTI-FABRICATION RULES:
- If you are not confident a system belongs in this rank window, omit it rather than guess.
- For every numeric field you populate, you must be able to cite a specific public source (Becker's Hospital Review, Modern Healthcare, AHA Annual Survey, Definitive Healthcare, IRS Form 990, system annual report, CMS Medicare Cost Report). Put that citation in the `source` field.
- Use null (not 0, not "unknown") for any field you cannot verify.
- Revenue must be in USD as a whole number (e.g. 55000000000 for $55B), not in millions or billions.

OUTPUT SCHEMA (JSON array, one object per system, in rank order):
{{
  "rank": int,
  "system_name": string,
  "hq_city": string,
  "hq_state": string (2-letter US state code),
  "parent_org": string or null,
  "ownership_type": one of "nonprofit" | "for-profit" | "public" | "government" | "academic",
  "num_acute_hospitals": int,
  "total_hospitals": int,
  "staffed_beds": int or null,
  "net_patient_revenue_usd": number or null,
  "employees": int or null,
  "website": string or null,
  "notes": string or null,
  "source": string
}}

OUTPUT FORMAT:
- Return ONLY the JSON array. No prose before or after. No markdown code fences.
- The array must contain at most {end - start + 1} objects.
"""


def call_perplexity(prompt: str, api_key: str, timeout: int = 600) -> dict:
    body = json.dumps(
        {
            "model": MODEL,
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0,
        }
    ).encode()
    req = request.Request(
        API_URL,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
    )
    with request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read())


def extract_json_array(text: str) -> list:
    """Strip <think>...</think> blocks and parse the first JSON array found."""
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()
    # Drop markdown fences if the model added them despite instructions.
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.MULTILINE).strip()
    start = cleaned.find("[")
    end = cleaned.rfind("]")
    if start == -1 or end == -1 or end <= start:
        raise ValueError(f"no JSON array found in response: {cleaned[:200]!r}")
    return json.loads(cleaned[start : end + 1])


def fetch_chunk(start: int, end: int, total: int, api_key: str) -> tuple[list, str]:
    prompt = build_prompt(start, end, total)
    last_err: Exception | None = None
    for attempt in range(1, 5):
        try:
            resp = call_perplexity(prompt, api_key)
            text = resp["choices"][0]["message"]["content"]
            return extract_json_array(text), text
        except (error.HTTPError, error.URLError, ValueError, KeyError, json.JSONDecodeError) as exc:
            last_err = exc
            wait = 2 ** attempt
            print(f"[retry {attempt}] chunk {start}-{end}: {exc} (sleeping {wait}s)", file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f"chunk {start}-{end} failed after retries: {last_err}")


def write_csv(all_rows: list[dict], path: Path) -> int:
    seen: set[str] = set()
    deduped: list[dict] = []
    for row in sorted(all_rows, key=lambda r: r.get("rank") or 99999):
        name = (row.get("system_name") or "").strip().lower()
        if not name or name in seen:
            continue
        seen.add(name)
        deduped.append(row)

    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS, extrasaction="ignore")
        writer.writeheader()
        for row in deduped:
            writer.writerow({k: ("" if row.get(k) is None else row.get(k)) for k in FIELDS})
    return len(deduped)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--resume", action="store_true", help="skip chunks whose raw file exists")
    parser.add_argument("--chunk-size", type=int, default=CHUNK_SIZE)
    parser.add_argument("--total", type=int, default=TOTAL)
    parser.add_argument("--start-at", type=int, default=1, help="start rank (default 1)")
    args = parser.parse_args()

    api_key = os.environ.get("PERPLEXITY_API_KEY")
    if not api_key:
        print("PERPLEXITY_API_KEY not set in environment.", file=sys.stderr)
        print("On the Mini run via: mini-vault run python3 scripts/build_health_systems.py", file=sys.stderr)
        return 2

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    chunks = [
        (i, min(i + args.chunk_size - 1, args.total))
        for i in range(args.start_at, args.total + 1, args.chunk_size)
    ]

    all_rows: list[dict] = []
    for start, end in chunks:
        raw_path = RAW_DIR / f"chunk_{start:04d}_{end:04d}.json"
        if args.resume and raw_path.exists():
            print(f"[skip] chunk {start}-{end} (cached at {raw_path.name})")
            cached = json.loads(raw_path.read_text())
            rows = cached.get("rows", [])
        else:
            print(f"[fetch] chunk {start}-{end} ...")
            rows, raw_text = fetch_chunk(start, end, args.total, api_key)
            raw_path.write_text(
                json.dumps(
                    {"chunk": [start, end], "model": MODEL, "rows": rows, "raw_text": raw_text},
                    indent=2,
                )
            )
            print(f"[ok]    chunk {start}-{end}: {len(rows)} rows")
        all_rows.extend(rows)

    count = write_csv(all_rows, CSV_PATH)
    print(f"[done] wrote {count} unique rows to {CSV_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
