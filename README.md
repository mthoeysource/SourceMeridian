# SourceMeridian

Tools to build and browse a ranked list of the top US health systems (IDNs with
at least one acute care hospital), ranked by net patient revenue.

## Layout

```
scripts/
  build_health_systems.py   # queries Perplexity sonar-reasoning-pro in chunks
  viewer.py                 # stdlib HTTP server for the browser UI
web/
  index.html                # sortable / filterable table, summary stats
data/
  top_health_systems.csv    # consolidated output (written by the builder)
  raw/                      # per-chunk raw JSON responses (cache for --resume)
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
