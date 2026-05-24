#!/usr/bin/env python3
"""One-shot scraper for a single US health system.

Fetches the home page (and three child pages: leadership, facilities, newsroom)
via ScrapingBee, asks Claude to extract structured data from each, and writes a
versioned YAML snapshot to data/systems/<slug>.yaml.

Run on the Mac Mini:
    mini-vault run python3 scripts/scrape_system.py --url https://hcahealthcare.com

Required env:
    SCRAPINGBEE_API_KEY
    ANTHROPIC_API_KEY

The YAML is designed for git versioning — re-running produces a diff showing
exec changes, facility openings/closings, and new press releases.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib import error, parse, request

import yaml

SCRAPINGBEE_URL = "https://app.scrapingbee.com/api/v1/"
ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_MODEL = "claude-haiku-4-5-20251001"
NEWS_WINDOW_DAYS = 180
MAX_HTML_CHARS = 180_000

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "data" / "systems"
RAW_DIR = ROOT / "data" / "raw" / "scrape"


# ---------- scrapingbee ----------

def scrape(url: str, api_key: str, render_js: bool = False, premium: bool = False) -> str:
    params = {
        "api_key": api_key,
        "url": url,
        "render_js": "true" if render_js else "false",
    }
    if premium:
        params["premium_proxy"] = "true"
    full = SCRAPINGBEE_URL + "?" + parse.urlencode(params)
    last_err: Exception | None = None
    for attempt in range(1, 5):
        try:
            req = request.Request(full, headers={"User-Agent": "SourceMeridian/0.1"})
            with request.urlopen(req, timeout=180) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except (error.HTTPError, error.URLError, TimeoutError) as exc:
            last_err = exc
            wait = 2 ** attempt
            print(f"[retry {attempt}] scrape {url}: {exc} (sleeping {wait}s)", file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f"scrape failed for {url}: {last_err}")


# ---------- html cleanup ----------

_strip_patterns = [
    re.compile(r"<script\b.*?</script>", re.DOTALL | re.IGNORECASE),
    re.compile(r"<style\b.*?</style>", re.DOTALL | re.IGNORECASE),
    re.compile(r"<noscript\b.*?</noscript>", re.DOTALL | re.IGNORECASE),
    re.compile(r"<svg\b.*?</svg>", re.DOTALL | re.IGNORECASE),
    re.compile(r"<!--.*?-->", re.DOTALL),
]

def trim_html(html: str, max_chars: int = MAX_HTML_CHARS) -> str:
    for pat in _strip_patterns:
        html = pat.sub("", html)
    html = re.sub(r"\s+", " ", html)
    return html[:max_chars]


# ---------- claude extraction ----------

def claude_extract(prompt: str, html: str, api_key: str, max_tokens: int = 8000) -> dict:
    body = json.dumps({
        "model": ANTHROPIC_MODEL,
        "max_tokens": max_tokens,
        "messages": [{
            "role": "user",
            "content": (
                prompt
                + "\n\nReturn ONLY a JSON object. No prose, no markdown fences.\n\n"
                + "HTML (truncated):\n"
                + html
            ),
        }],
    }).encode()
    req = request.Request(
        ANTHROPIC_URL,
        data=body,
        method="POST",
        headers={
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        },
    )
    last_err: Exception | None = None
    for attempt in range(1, 5):
        try:
            with request.urlopen(req, timeout=240) as resp:
                data = json.loads(resp.read())
            text = data["content"][0]["text"]
            text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.MULTILINE).strip()
            s = text.find("{")
            e = text.rfind("}")
            if s == -1 or e == -1:
                raise ValueError(f"no JSON object in response: {text[:200]!r}")
            return json.loads(text[s : e + 1])
        except (error.HTTPError, error.URLError, ValueError, KeyError, json.JSONDecodeError) as exc:
            last_err = exc
            wait = 2 ** attempt
            print(f"[retry {attempt}] claude: {exc} (sleeping {wait}s)", file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f"claude extraction failed: {last_err}")


# ---------- prompts ----------

DISCOVER_PROMPT = """You are analyzing the HTML home page of a US health system.

Find absolute URLs for the following child pages:
- "leadership": executive / leadership / "our team" / "about us > leadership" page
- "facilities": locations / facilities / "find a hospital" / "our hospitals" page
- "newsroom": newsroom / press releases / news / media center page

Resolve any relative URLs against the base URL provided.

Return JSON: {"leadership": "...", "facilities": "...", "newsroom": "...", "ownership_signal": "for-profit"|"nonprofit"|"academic"|"government"|null, "hq_city": "...", "hq_state": "XX"}.

Use null for any field you cannot determine with confidence. Do not invent URLs.

Base URL: {base_url}
"""

EXECS_PROMPT = """You are analyzing a health system's leadership / executives HTML page.

Extract the corporate executive team only — C-suite (CEO, CFO, COO, CMO, CNO, CIO, CHRO, General Counsel, etc.), Presidents, EVPs, SVPs, Chief * Officer titles, Board Chair.

EXCLUDE:
- Physicians / medical staff (unless they are also a corporate C-suite officer like Chief Medical Officer)
- Department heads below SVP
- Hospital-level administrators (unless the system is a single hospital)

For each executive: name (string), title (string), bio_url (absolute URL or null), linkedin (URL if visibly linked, else null), photo_url (absolute URL or null).

Return JSON: {"executives": [...]}.

Resolve relative URLs against: {base_url}
"""

FACILITIES_PROMPT = """You are analyzing a health system's facilities / locations HTML page.

Extract EVERY distinct facility listed (not just acute-care hospitals).

For each facility:
- name (string)
- type (one of: "acute-care", "ambulatory", "psychiatric", "rehab", "post-acute", "urgent-care", "surgery-center", "imaging", "lab", "clinic", "home-health", "hospice", "other")
- city (string)
- state (2-letter US code)
- address (street address if visible, else null)
- url (facility detail page absolute URL, else null)
- status ("active" by default, or "announced"/"closed"/"divested" if explicitly stated)

Return JSON: {"facilities": [...]}.

If the page only shows a map/search with no enumerated list, return {"facilities": [], "note": "list is behind interactive map"}.

Resolve relative URLs against: {base_url}
"""

NEWS_PROMPT = f"""You are analyzing a health system's newsroom / press release HTML page.

Extract recent news items. Only include items dated within the last {NEWS_WINDOW_DAYS} days (today is {{today}}).

PRIORITIZE items relating to:
- Facility openings, closings, divestitures
- Mergers, acquisitions, partnerships, affiliations
- Leadership changes / executive appointments
- Major expansions, new service lines, capital projects

DEPRIORITIZE / DROP:
- Pure award announcements
- Community sponsorship / charity events
- Routine clinical milestones / awareness months

For each item kept:
- date (YYYY-MM-DD)
- title (string)
- url (absolute)
- tags (list, one or more of: "opening", "closing", "acquisition", "divestiture", "leadership-change", "partnership", "expansion", "financial", "other")
- summary (1-2 sentence factual summary, no marketing language)

Return JSON: {{"news": [...]}} sorted by date descending.

Resolve relative URLs against: {{base_url}}
"""


# ---------- main ----------

def slugify(text: str) -> str:
    text = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return text or "system"


def derive_slug_from_url(url: str) -> str:
    host = parse.urlparse(url).netloc
    host = re.sub(r"^www\.", "", host)
    parts = host.split(".")
    return slugify(parts[0]) if parts else slugify(host)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="health system home page URL")
    parser.add_argument("--slug", help="output filename slug (derived from URL by default)")
    parser.add_argument("--name", help="system display name (asked from page if omitted)")
    parser.add_argument("--render-js", action="store_true", help="render JS on every fetch (more credits)")
    parser.add_argument("--render-facilities-js", action="store_true", default=True,
                        help="render JS on facilities page (default true — most are JS maps)")
    parser.add_argument("--no-render-facilities-js", dest="render_facilities_js", action="store_false")
    parser.add_argument("--out-dir", default=str(OUT_DIR))
    args = parser.parse_args()

    sb_key = os.environ.get("SCRAPINGBEE_API_KEY")
    an_key = os.environ.get("ANTHROPIC_API_KEY")
    if not sb_key:
        print("SCRAPINGBEE_API_KEY not set.", file=sys.stderr)
        return 2
    if not an_key:
        print("ANTHROPIC_API_KEY not set.", file=sys.stderr)
        return 2

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    RAW_DIR.mkdir(parents=True, exist_ok=True)

    slug = args.slug or derive_slug_from_url(args.url)
    today = datetime.now(timezone.utc).date().isoformat()

    # 1. fetch home + discover child URLs
    print(f"[fetch] home: {args.url}")
    home_html = scrape(args.url, sb_key, render_js=args.render_js)
    (RAW_DIR / f"{slug}__home.html").write_text(home_html)

    discover = claude_extract(
        DISCOVER_PROMPT.replace("{base_url}", args.url),
        trim_html(home_html, 80_000),
        an_key,
        max_tokens=2000,
    )

    leadership_url = discover.get("leadership")
    facilities_url = discover.get("facilities")
    newsroom_url = discover.get("newsroom")
    print(f"[discover] leadership={leadership_url}")
    print(f"[discover] facilities={facilities_url}")
    print(f"[discover] newsroom={newsroom_url}")

    executives: list = []
    facilities: list = []
    news: list = []

    if leadership_url:
        print(f"[fetch] leadership")
        html = scrape(leadership_url, sb_key, render_js=args.render_js)
        (RAW_DIR / f"{slug}__leadership.html").write_text(html)
        result = claude_extract(
            EXECS_PROMPT.replace("{base_url}", leadership_url),
            trim_html(html),
            an_key,
        )
        executives = result.get("executives", []) or []

    if facilities_url:
        print(f"[fetch] facilities (render_js={args.render_facilities_js})")
        html = scrape(facilities_url, sb_key, render_js=args.render_facilities_js)
        (RAW_DIR / f"{slug}__facilities.html").write_text(html)
        result = claude_extract(
            FACILITIES_PROMPT.replace("{base_url}", facilities_url),
            trim_html(html),
            an_key,
        )
        facilities = result.get("facilities", []) or []

    if newsroom_url:
        print(f"[fetch] newsroom")
        html = scrape(newsroom_url, sb_key, render_js=args.render_js)
        (RAW_DIR / f"{slug}__newsroom.html").write_text(html)
        prompt = NEWS_PROMPT.replace("{base_url}", newsroom_url).replace("{today}", today)
        result = claude_extract(prompt, trim_html(html), an_key)
        news = result.get("news", []) or []
        cutoff = (datetime.now(timezone.utc) - timedelta(days=NEWS_WINDOW_DAYS)).date()
        filtered = []
        for n in news:
            try:
                d = datetime.strptime(n.get("date", ""), "%Y-%m-%d").date()
            except (ValueError, TypeError):
                continue
            if d >= cutoff:
                filtered.append(n)
        news = filtered

    snapshot = {
        "slug": slug,
        "name": args.name or slug.replace("-", " ").title(),
        "website": args.url,
        "hq": {"city": discover.get("hq_city"), "state": discover.get("hq_state")},
        "ownership_type": discover.get("ownership_signal"),
        "last_scraped": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sources": {
            "home": args.url,
            "leadership": leadership_url,
            "facilities": facilities_url,
            "newsroom": newsroom_url,
        },
        "executives": executives,
        "facilities": facilities,
        "news": news,
    }

    out_path = out_dir / f"{slug}.yaml"
    out_path.write_text(
        yaml.safe_dump(snapshot, sort_keys=False, allow_unicode=True, width=100, default_flow_style=False)
    )
    print(f"[done] wrote {out_path}")
    print(f"  executives: {len(executives)}")
    print(f"  facilities: {len(facilities)}")
    print(f"  news:       {len(news)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
