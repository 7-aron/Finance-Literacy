"""FRED (St. Louis Fed) observations: the fallback for S&P 500, GBP/USD and Brent.

Needs a free API key in the FRED_API_KEY environment variable
(a GitHub Actions secret). Without one, this source is skipped.
Note: FRED's Brent series is spot, not futures, and lags by a few days.
"""
import os

import requests

URL = "https://api.stlouisfed.org/fred/series/observations"


def observations(series_id, start, decimals):
    key = os.environ.get("FRED_API_KEY", "").strip()
    if not key:
        raise RuntimeError("FRED_API_KEY not set")
    response = requests.get(URL, timeout=30, params={
        "series_id": series_id, "api_key": key, "file_type": "json",
        "observation_start": start.isoformat(),
    })
    response.raise_for_status()
    return [[o["date"], round(float(o["value"]), decimals)]
            for o in response.json()["observations"] if o["value"] not in (".", "")]
