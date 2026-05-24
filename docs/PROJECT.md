# Top US Health Systems — Project Plan

A working memory of what we're building, the decisions behind it, and what's
still open.

## Goal

Build a **versioned, query-able dataset of US Integrated Delivery Networks
(IDNs) that own at least one acute care hospital**, ranked by net patient
revenue. The dataset has two uses:

1. **Sales / outreach targeting** — name, HQ, ownership, and corporate
   executives for the top ~500 systems.
2. **Change detection** — a per-system YAML snapshot is committed to git on
   every refresh, so `git diff` reveals facility openings/closings,
   M&A activity, and leadership turnover.

## Scope decisions

| Question | Decision |
|---|---|
| What counts as a "system"? | US-headquartered IDN with **≥ 1 acute care hospital** |
| How many? | **Target 500** (realistic ceiling — ~400–500 IDNs exist nationally) |
| Primary rank metric | **Net patient revenue** (latest reported) |
| Secondary fields | hospital count, staffed beds, employees, ownership, HQ |
| Facility scope per system | **Every facility type** (acute, ambulatory, urgent care, surgery centers, clinics, post-acute, etc.), tagged with type |
| Executive scope | **Corporate C-suite only** (CEO/CFO/COO/CMO/CNO/CIO/CHRO, Presidents, EVPs, Board Chair). Explicitly excludes physicians and department heads. |
| News window | **Last 180 days**, auto-tagged: opening / closing / acquisition / divestiture / leadership-change / partnership / expansion / financial |
| Output format | **CSV** for the master list; **YAML, one file per system**, for the rich snapshot |
| Run cadence | One-shot now; cron + auto-commit later |

## Architecture

```
                    ┌─────────────────────────────────────────────┐
                    │ Perplexity sonar-reasoning-pro              │
build_health_       │ chunked (50/call, 10 calls)                 │
systems.py    ────▶ │ rank-by-NPR, source-cited                   │
                    └────────────┬────────────────────────────────┘
                                 ▼
                       data/top_health_systems.csv   (master list)
                                 │
                                 │ (per row → main URL)
                                 ▼
                    ┌─────────────────────────────────────────────┐
                    │ ScrapingBee (render_js on facilities)        │
scrape_system.py ──▶│   → home / leadership / facilities / news    │
                    │ Claude Haiku 4.5 extracts JSON               │
                    └────────────┬────────────────────────────────┘
                                 ▼
                  data/systems/<slug>.yaml   (versioned snapshot)
                                 │
                                 │
                                 ▼
                    ┌─────────────────────────────────────────────┐
viewer.py +    ────▶│ stdlib HTTP server + vanilla JS table        │
web/index.html      │ sortable, filterable, summary stats          │
                    └─────────────────────────────────────────────┘
```

## Components built

| Path | Purpose |
|---|---|
| `scripts/build_health_systems.py` | Perplexity-driven master list builder, chunked, resumable |
| `scripts/scrape_system.py` | One-shot per-system snapshot: ScrapingBee + Claude → YAML |
| `scripts/viewer.py` | Stdlib HTTP server (no install) for the browser UI |
| `web/index.html` | Sortable / filterable table over the CSV |
| `data/top_health_systems.csv` | Master list output |
| `data/systems/<slug>.yaml` | Per-system snapshot output |
| `data/raw/` | Cached raw Perplexity chunks + ScrapingBee HTML (gitignored where huge) |

## Schemas

### `data/top_health_systems.csv`

| column | type | notes |
|---|---|---|
| rank | int | by net patient revenue |
| system_name | string | |
| hq_city | string | |
| hq_state | string | 2-letter |
| parent_org | string \| null | |
| ownership_type | enum | nonprofit / for-profit / public / government / academic |
| num_acute_hospitals | int | must be ≥ 1 |
| total_hospitals | int | |
| staffed_beds | int \| null | |
| net_patient_revenue_usd | number \| null | whole USD |
| employees | int \| null | |
| website | string \| null | |
| notes | string \| null | |
| source | string | citation (Becker's, AHA, 10-K, Definitive…) |

### `data/systems/<slug>.yaml`

```yaml
slug: hca-healthcare
name: HCA Healthcare
website: https://hcahealthcare.com
hq: { city: Nashville, state: TN }
ownership_type: for-profit
last_scraped: 2026-05-24T18:00:00Z
sources:
  home: https://...
  leadership: https://...
  facilities: https://...
  newsroom: https://...
executives:
  - { name, title, bio_url, linkedin, photo_url }
facilities:
  - { name, type, city, state, address, url, status }
news:
  - { date, title, url, tags: [...], summary }
```

## Run environment

Two-machine setup per Mike's standing rules:

- **Air** = thin client. **Never install packages or write project files here.**
- **Mini** (`primadeanton@primadeantons-mac-mini.tail99008a.ts.net`) = all code, services, secrets, output.
- Secrets via **mini-vault**: `mini-vault run python3 scripts/...` injects keys as env vars.

Required secrets in mini-vault:

- `PERPLEXITY_API_KEY` *(present)*
- `ANTHROPIC_API_KEY` *(present)*
- `SCRAPINGBEE_API_KEY` *(needs to be added)*

## Open items / blockers

- [ ] **SSH access from this Claude Code session to the Mini.** The session
  container has no key in the Mini's `~/.ssh/authorized_keys`. Until that's
  added, this session cannot drive `mini-vault run` on the Mini directly.
  Fix: generate an ed25519 keypair in the session, paste the pubkey into
  the Mini once.
- [ ] **Add `SCRAPINGBEE_API_KEY`** to mini-vault.
- [ ] **First HCA scrape** end-to-end test once the two items above are
  resolved. Targets to look for: discovery hit rate on `/about/leadership.dot`,
  exec count ≈ 10–15 (not 200), facility count near the published ~190
  hospitals (vs. "behind interactive map" failure), tagged news items.
- [ ] **Per-system adapters** for systems whose facility list is behind a
  JS map that Claude can't enumerate from the rendered HTML alone. Known
  candidates: HCA, Ascension, CommonSpirit.
- [ ] **Cron + auto-commit** wrapper. Once one-shot is stable, wrap in
  launchd → run weekly → `git commit -am` → push. The diff feed *is* the
  product.
- [ ] **Master list build.** Run `build_health_systems.py` to produce the
  500-row CSV (separate from the per-system scrape). Can be done in parallel
  with HCA test.

## Cost notes

| Step | Per-system | × 500 systems |
|---|---|---|
| Perplexity sonar-reasoning-pro master list | ~$0.05 / chunk × 10 chunks total | ~$0.50 (one-shot) |
| ScrapingBee fetches | 4 pages × 1–5 credits | ~$5–15 |
| Claude Haiku 4.5 extraction | ~30K input / 1K output × 4 | ~$60 |
| **Total per refresh** | | **≈ $75** |

Weekly cron over a year ≈ $4K. Per-system unit economics make a daily run on
the top 50 + weekly on the rest more cost-efficient — revisit after the first
full refresh measures actual page sizes.
