"""Daily closes for indices, FX and oil: yfinance first, FRED as fallback.

Each series is fetched as a full ~1 year history and replaces the stored one.
If every source fails for a series, the previously stored history is kept
(its "updated" date shows how stale it is). Never fatal.
"""
import logging
from datetime import date, datetime

from sources import fred

log = logging.getLogger(__name__)

SERIES = [
    {"id": "ftse100", "name": "FTSE 100", "unit": "points", "ticker": "^FTSE", "fred": None, "decimals": 2},
    {"id": "sp500", "name": "S&P 500", "unit": "points", "ticker": "^GSPC", "fred": "SP500", "decimals": 2},
    {"id": "gbpusd", "name": "GBP/USD", "unit": "USD per GBP", "ticker": "GBPUSD=X", "fred": "DEXUSUK", "decimals": 4},
    {"id": "brent", "name": "Brent crude", "unit": "USD per barrel", "ticker": "BZ=F", "fred": "DCOILBRENTEU", "decimals": 2},
]

MIN_POINTS = 200  # a year of trading days is ~250; fewer means a broken download


def from_yfinance(ticker, start, decimals):
    """Daily closes since start as [[YYYY-MM-DD, close], ...], excluding today's unfinished bar."""
    import yfinance as yf  # imported here so tests and other sources don't need it loaded

    closes = yf.Ticker(ticker).history(start=start.isoformat(), interval="1d", auto_adjust=False)["Close"].dropna()
    today = datetime.now(closes.index.tz).date() if len(closes) else date.today()
    return [[ts.date().isoformat(), round(float(v), decimals)]
            for ts, v in closes.items() if ts.date() < today and v > 0]


def fetch_series(spec, start):
    """Return (points, source label), trying yfinance then FRED. Raises if both fail."""
    errors = []
    attempts = [(f"yfinance {spec['ticker']}", lambda: from_yfinance(spec["ticker"], start, spec["decimals"]))]
    if spec["fred"]:
        attempts.append((f"FRED {spec['fred']}", lambda: fred.observations(spec["fred"], start, spec["decimals"])))
    for label, attempt in attempts:
        try:
            points = attempt()
            if len(points) < MIN_POINTS:
                raise ValueError(f"only {len(points)} points")
            return points, label
        except Exception as exc:
            log.warning("%s %s failed: %s", spec["id"], label, exc)
            errors.append(f"{label}: {type(exc).__name__}: {exc}"[:150])
    raise RuntimeError("; ".join(errors))


def update(series, start, today):
    """Refresh every series in place in the `series` dict. Returns {id: status}."""
    status = {}
    for spec in SERIES:
        try:
            points, label = fetch_series(spec, start)
        except Exception as exc:
            status[spec["id"]] = f"error (kept previous data): {exc}"[:300]
            continue
        series[spec["id"]] = {
            "name": spec["name"], "unit": spec["unit"], "chart": "line",
            "source": label, "updated": today.isoformat(), "points": points,
        }
        status[spec["id"]] = f"ok: {len(points)} points from {label}"
        log.info("%s: %d points from %s, last %s", spec["id"], len(points), label, points[-1])
    return status
