"""Session 1 throwaway: check every data source in the spec still returns data.

Run:  python scripts/check_sources.py
Not used by the app. Delete once sessions 2-3 have real fetchers.
"""
import csv
import io
import sys
import traceback

import feedparser
import requests

UA = {"User-Agent": "Mozilla/5.0 (finance-learning-app source check)"}
TIMEOUT = 20

FEEDS = {
    "BBC Business": "https://feeds.bbci.co.uk/news/business/rss.xml",
    "Guardian Business": "https://www.theguardian.com/uk/business/rss",
    "City AM": "https://www.cityam.com/feed/",
    "CNBC Top News": "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114",
    "CNBC Finance": "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664",
    "FT Home": "https://www.ft.com/rss/home",
    "FT Markets": "https://www.ft.com/markets?format=rss",
    "FT Companies": "https://www.ft.com/companies?format=rss",
    "Bloomberg Markets": "https://feeds.bloomberg.com/markets/news.rss",
    "Bloomberg Economics": "https://feeds.bloomberg.com/economics/news.rss",
}

TICKERS = {"FTSE 100": "^FTSE", "S&P 500": "^GSPC", "GBP/USD": "GBPUSD=X", "Brent": "BZ=F"}
STOOQ = {"FTSE 100": "^ukx", "S&P 500": "^spx", "GBP/USD": "gbpusd", "Brent": "cb.f"}

BOE_URL = (
    "https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp"
    "?csv.x=yes&Datefrom=01/Jan/2024&Dateto=now&SeriesCodes=IUDBEDR"
    "&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N"
)
FRED_URL = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL"

results = {}


def record(name, ok, detail):
    results[name] = (ok, detail)
    print(f"  [{'OK ' if ok else 'FAIL'}] {name}: {detail}")


def check_feeds():
    print("\n== RSS feeds ==")
    for name, url in FEEDS.items():
        try:
            r = requests.get(url, headers=UA, timeout=TIMEOUT)
            r.raise_for_status()
            feed = feedparser.parse(r.content)
            entries = feed.entries
            if not entries:
                record(name, False, f"HTTP {r.status_code} but 0 entries")
                continue
            record(name, True, f"{len(entries)} entries")
            for e in entries[:3]:
                when = e.get("published", e.get("updated", "no date"))
                print(f"         - {e.get('title', '?')[:90]}  ({when})")
        except Exception as exc:
            record(name, False, f"{type(exc).__name__}: {exc}"[:160])


def check_yfinance():
    print("\n== yfinance (last 5 daily closes) ==")
    import yfinance as yf

    for name, ticker in TICKERS.items():
        try:
            hist = yf.Ticker(ticker).history(period="1y", interval="1d")
            if hist.empty:
                record(f"yfinance {name}", False, "empty history")
                continue
            last = hist["Close"].dropna()
            record(
                f"yfinance {name}",
                True,
                f"{len(last)} days, last close {last.iloc[-1]:.4f} on {last.index[-1].date()}",
            )
        except Exception as exc:
            record(f"yfinance {name}", False, f"{type(exc).__name__}: {exc}"[:160])


def check_stooq():
    print("\n== Stooq CSV fallback ==")
    for name, sym in STOOQ.items():
        url = f"https://stooq.com/q/d/l/?s={sym}&i=d"
        try:
            r = requests.get(url, headers=UA, timeout=TIMEOUT)
            r.raise_for_status()
            text = r.text.strip()
            rows = list(csv.DictReader(io.StringIO(text)))
            if not rows or "Close" not in rows[0]:
                record(f"Stooq {name}", False, f"not a price CSV: {text[:80]!r}")
                continue
            record(f"Stooq {name}", True, f"{len(rows)} rows, last {rows[-1]['Date']} close {rows[-1]['Close']}")
        except Exception as exc:
            record(f"Stooq {name}", False, f"{type(exc).__name__}: {exc}"[:160])


def check_boe():
    print("\n== Bank of England Bank Rate (IUDBEDR) ==")
    try:
        r = requests.get(BOE_URL, headers=UA, timeout=TIMEOUT)
        r.raise_for_status()
        text = r.text.strip()
        rows = list(csv.reader(io.StringIO(text)))
        if len(rows) < 2 or "IUDBEDR" not in text:
            record("BoE Bank Rate", False, f"unexpected body: {text[:120]!r}")
            return
        record("BoE Bank Rate", True, f"{len(rows) - 1} rows, last {rows[-1]}")
    except Exception as exc:
        record("BoE Bank Rate", False, f"{type(exc).__name__}: {exc}"[:160])


def check_fred():
    print("\n== FRED (later; keyless CSV check only) ==")
    try:
        r = requests.get(FRED_URL, headers=UA, timeout=TIMEOUT)
        r.raise_for_status()
        lines = r.text.strip().splitlines()
        record("FRED CPIAUCSL", len(lines) > 1, f"{len(lines) - 1} rows, last {lines[-1]}")
    except Exception as exc:
        record("FRED CPIAUCSL", False, f"{type(exc).__name__}: {exc}"[:160])


if __name__ == "__main__":
    for fn in (check_feeds, check_yfinance, check_stooq, check_boe, check_fred):
        try:
            fn()
        except Exception:
            traceback.print_exc()
    failed = [n for n, (ok, _) in results.items() if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} sources OK")
    if failed:
        print("Failed:", ", ".join(failed))
    sys.exit(1 if failed else 0)
