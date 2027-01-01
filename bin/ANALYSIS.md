# Research Radar

## Current route

`/analysis/` serves the static OpenAlex dashboard in `analysis/`.
The daily workflow runs at 01:17 UTC. Run `python bin/radar_daily.py DIR`
against a checkout of radar-data. It refreshes the past 7 completed UTC dates
and older dates weekly. Each compact row contains the numeric OpenAlex work ID,
title, primary topic, keywords and referenced IDs. The browser loads 60 days
of weekly bundles to compare consecutive periods of 1–30 days. Raw daily files
remain on the data branch. A failed run does not publish partial results.

The separate cumulative leaderboard uses the following policy:
It queries on demand, caching each UTC date/window/field in session storage.
Refresh bypasses the session cache. Only the 90-day AI view falls back to
`analysis/snapshot.json` (date and results); the archive scripts below do not update it.

## Archived implementation

The static application lives at `/analysis/`. It shares the existing Pages deployment;
it does not require a server, browser API credentials, or a new DNS record.

## Refresh the snapshot

Supply `OPENALEX_API_KEY` through your local secret manager/environment, then run:

```sh
python3 bin/update_analysis.py
```

Alternatively use `--key-stdin` to read the key from standard input. Never commit the key.
The refresh fetches high-citation and recent samples, validates first-submission dates
against arXiv, and writes `assets/data/analysis.json` atomically. A second snapshot on a
different date provides the baseline for citation deltas. Publication-date filtering
upstream can miss papers; displayed rankings are explicitly sample rankings.

Direction assignment uses arXiv categories, with title-based Agent and Generative
tags. Report discovery uses lab-name title searches plus manually verified report IDs.
Anthropic's official system-card directory is linked because reports need not be on arXiv.
This is not an exhaustive report archive.

There is no unattended refresh schedule in this version. Refresh, commit the data,
and deploy through the existing site workflow when updating. Do not give the browser
the API key or embed it in any asset.

Bookmarks are stored locally in `research-radar-saved`; they do not sync across devices.
All links and screenshots used to inspect the reference site were read-only. The
reference site's database, code, branding, and scoring model are not redistributed.

## Validate

Serve the repository root with a local static HTTP server. Run `bin/test_analysis.cjs`
with Playwright available in `NODE_PATH`; pass the site's base URL as its first argument.
The test covers viewport overflow, filtering, bookmarking, persistence, details,
reports, CSV export, and missing-data recovery.
