# Finance Learning App

A personal phone app that turns daily financial news into lasting knowledge:
headlines and market charts every morning, each linked to a short lesson on the
concept behind it.

- **£0 to run**: a GitHub Action fetches data daily; GitHub Pages serves static files.
- **Works on iPhone and Android**: install the Pages URL to your home screen (PWA).
- **Keeps every day**: each day's feed is archived in `site/data/archive/`.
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
`site/data/archive/`.

## Data sources

| Data | Source |
|---|---|
| Headlines (UK) | BBC Business, Guardian Business, City AM (RSS) |
| Headlines (global) | FT, Bloomberg, CNBC (RSS; FT and Bloomberg open in your signed-in browser) |
| FTSE 100, S&P 500, GBP/USD, Brent | yfinance (`^FTSE`, `^GSPC`, `GBPUSD=X`, `BZ=F`), Stooq fallback |
| Bank Rate | Bank of England Database (`IUDBEDR`) |

`python scripts/check_sources.py` checks that every source still returns data.
It can also be run on GitHub: **Actions → Source check → Run workflow**.

## Layout

```
scripts/   Python data pipeline (one module per source in scripts/sources/)
concepts/  one Markdown lesson per concept
tests/     pytest
site/      everything the phone loads (published by GitHub Pages)
```
