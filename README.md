# SourceMeridian

Tools to build and browse a ranked list of the top US health systems (IDNs with
at least one acute care hospital), ranked by net patient revenue.

## Layout

```
scripts/
  build_health_systems.py   # queries Perplexity sonar-reasoning-pro in chunks
  scrape_system.py          # ScrapingBee + Claude one-shot system snapshot → YAML
  viewer.py                 # stdlib HTTP server for the browser UI
web/
  index.html                # sortable / filterable table, summary stats
data/
  top_health_systems.csv    # consolidated output (written by the builder)
  systems/<slug>.yaml       # per-system versioned snapshots (written by scrape_system.py)
  raw/                      # per-chunk JSON + raw HTML responses
```

## Requirements

Python 3.10+ with `pyyaml` for the scraper:

```bash
pip install -r requirements.txt
```

## Build the list (run on the Mac Mini)

The builder reads `PERPLEXITY_API_KEY` from the environment. On the Mini, inject
it via `mini-vault run`:

```bash
cd ~/path/to/SourceMeridian
mini-vault run python3 scripts/build_health_systems.py --resume
```

Defaults: 500 systems total, 50-rank chunks (10 API calls), `sonar-reasoning-pro`,
temperature 0. With `--resume`, any chunk whose raw response is already cached
under `data/raw/` is skipped — safe to re-run after a failure or to extend the
list later.

Useful flags:
- `--total 500` — total ranks to gather
- `--chunk-size 50` — ranks per API call
- `--start-at 1` — resume from a specific rank
- `--resume` — skip chunks whose raw file already exists

Output:
- `data/raw/chunk_0001_0050.json`, `chunk_0051_0100.json`, … — raw responses
- `data/top_health_systems.csv` — deduped consolidated CSV

## Snapshot a single system (ScrapingBee + Claude)

```bash
mini-vault run python3 scripts/scrape_system.py --url https://hcahealthcare.com
```

Required env: `SCRAPINGBEE_API_KEY`, `ANTHROPIC_API_KEY` (add the ScrapingBee
key to mini-vault if not already there).

Pipeline per run:
1. ScrapingBee fetches the home page; Claude finds the leadership / facilities /
   newsroom URLs and infers HQ + ownership signal.
2. ScrapingBee fetches each child page (facilities page defaults to JS render
   since most are interactive maps).
3. Claude Haiku 4.5 extracts structured executives, facilities (every type,
   not only acute-care), and news from the last 180 days tagged with
   opening / closing / acquisition / divestiture / leadership-change / etc.
4. Output is written to `data/systems/<slug>.yaml` for git versioning.

Re-run on a schedule to get a change feed: `git diff data/systems/<slug>.yaml`
surfaces exec turnover, facility openings/closings, and new M&A press releases.

Raw scraped HTML is cached under `data/raw/scrape/` (gitignored) for debugging.

## View the results

```bash
python3 scripts/viewer.py            # serves http://localhost:5151/
python3 scripts/viewer.py --port 8080 --no-open
```

Pure stdlib — no install. The page provides:
- sortable columns (click headers)
- search across name / city / state / parent / notes
- state and ownership filters
- header summary: system count, acute hospital count, beds, aggregate NPR

## CSV schema

| column | type | notes |
|---|---|---|
| rank | int | by net patient revenue |
| system_name | string | |
| hq_city | string | |
| hq_state | string | 2-letter state code |
| parent_org | string \| null | |
| ownership_type | enum | nonprofit / for-profit / public / government / academic |
| num_acute_hospitals | int | must be ≥ 1 |
| total_hospitals | int | |
| staffed_beds | int \| null | |
| net_patient_revenue_usd | number \| null | whole USD, not millions |
| employees | int \| null | |
| website | string \| null | |
| notes | string \| null | |
| source | string | citation for the revenue/ranking figure |
