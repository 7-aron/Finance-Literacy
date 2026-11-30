"""Offline tests for markets, rates and fetch.py's handling of failing sources."""
import json
from datetime import date, datetime, timezone

import fetch
from sources import fred, markets, news, rates

START, TODAY = date(2025, 11, 23), date(2026, 11, 30)


def year(value=100.0):
    return [[f"2026-{m:02d}-{d:02d}", value] for m in range(1, 12) for d in range(1, 24)]


def test_bank_rate_compressed_to_change_points():
    csv_text = "DATE,IUDBEDR\n03 Nov 2026,4.25\n04 Nov 2026,4.25\n05 Nov 2026,4\n06 Nov 2026,4\n27 Nov 2026,4\n"
    assert rates.parse_csv(csv_text) == [
        ["2026-11-03", 4.25], ["2026-11-05", 4.0], ["2026-11-27", 4.0]]


def test_bank_rate_rejects_html_page():
    try:
        rates.parse_csv("<!DOCTYPE html><html>error</html>")
    except ValueError:
        return
    raise AssertionError("expected ValueError")


def test_falls_back_to_fred(monkeypatch):
    monkeypatch.setattr(markets, "from_yfinance", lambda *a: [])  # yfinance returns nothing
    monkeypatch.setattr(fred, "observations", lambda *a: year(5.0))
    series = {}
    status = markets.update(series, START, TODAY)
    assert series["sp500"]["source"] == "FRED SP500"
    assert status["sp500"].startswith("ok")
    assert "ftse100" not in series and status["ftse100"].startswith("error")  # FTSE has no fallback


def test_failed_series_keeps_previous_data(monkeypatch):
    def flaky(ticker, start, decimals):
        if ticker == "^FTSE":
            raise ConnectionError("down")
        return year()

    monkeypatch.setattr(markets, "from_yfinance", flaky)
    old = {"name": "FTSE 100", "updated": "2026-11-01", "points": [["2026-11-01", 9000.0]]}
    series = {"ftse100": old}
    markets.update(series, START, TODAY)
    assert series["ftse100"] is old
    assert series["gbpusd"]["updated"] == "2026-11-30"


def test_snapshot_change():
    snap = fetch.snapshot({"name": "X", "unit": "points", "points": [["d1", 200.0], ["d2", 210.0]]})
    assert snap["value"] == 210.0 and snap["change"] == 10.0 and snap["change_pct"] == 5.0


def test_fetch_still_writes_files_with_a_source_unplugged(monkeypatch, tmp_path):
    monkeypatch.setattr(fetch, "DATA", tmp_path)
    monkeypatch.setattr(markets, "from_yfinance",
                        lambda t, s, d: (_ for _ in ()).throw(ConnectionError("yahoo down")) if t == "^GSPC" else year())
    monkeypatch.setattr(fred, "observations", lambda *a: (_ for _ in ()).throw(RuntimeError("no key")))
    monkeypatch.setattr(rates, "fetch_bank_rate", lambda start: [["2026-01-01", 4.0]])
    stamp = datetime(2026, 11, 30, 6, 30, tzinfo=timezone.utc).isoformat()
    monkeypatch.setattr(news, "fetch_headlines", lambda now: (
        [{"title": "t", "link": "https://x", "source": "FT", "time": stamp, "summary": ""}], {}))

    assert fetch.main() == 1  # reported as a failure so the Action emails, but files still written
    saved = json.loads((tmp_path / "markets.json").read_text())["series"]
    assert set(saved) == {"ftse100", "gbpusd", "brent", "bank_rate"}  # sp500 skipped, rest written
    latest = json.loads((tmp_path / "latest.json").read_text())
    assert latest["status"]["markets"]["sp500"].startswith("error")
    assert latest["markets"]["ftse100"]["value"] == 100.0
    assert list((tmp_path / "archive").iterdir())
