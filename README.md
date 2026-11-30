# Finance Learning App

A personal phone app that turns daily financial news into lasting knowledge:
headlines and market charts every morning, each linked to a short lesson on the
concept behind it.

- **£0 to run**: a GitHub Action fetches data daily; GitHub Pages serves static files.
- **Works on iPhone and Android**: install the Pages URL to your home screen (PWA).
- **Keeps every day**: each day's feed is archived in `site/data/archive/`. `markets.json` holds a year of daily closes per series.
- **Headlines and links only**: articles open at their source.

## Setup

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

## Daily data

```bash
python scripts/fetch.py
```

Writes `site/data/latest.json`, `site/data/markets.json` and a dated copy in
`site/data/archive/`. `markets.json` holds a year of daily closes per series.

## Data sources

Verified from GitHub Actions on 2026-11-30 (first source check, 14/20 OK).

| Data | Source |
|---|---|
| Headlines (UK) | BBC Business, City AM (RSS) |
| Headlines (global) | FT Markets, FT Companies, Bloomberg Markets, Bloomberg Economics (RSS; articles open in your signed-in browser) |
| Headlines (reserve) | CNBC Finance, FT Home |
| FTSE 100, S&P 500, GBP/USD, Brent | yfinance (`^FTSE`, `^GSPC`, `GBPUSD=X`, `BZ=F`) |
| Bank Rate | Bank of England Database (`IUDBEDR`) |

Dropped: Guardian Business (403 from GitHub runners) and Stooq (CSV downloads
now return an HTML page). Market fallback: the FRED API (free key, saved as the `FRED_API_KEY` repo
secret) covers S&P 500 (`SP500`), GBP/USD (`DEXUSUK`) and Brent (`DCOILBRENTEU`) but not the FTSE 100. If every market source fails, the app
keeps showing the last good data.

The whole job can be test-run on GitHub without committing anything: **Actions → Dev run → Run workflow**.

## Layout

```
scripts/   Python data pipeline (one module per source in scripts/sources/)
concepts/  one Markdown lesson per concept
tests/     pytest
site/      everything the phone loads (published by GitHub Pages)
```
