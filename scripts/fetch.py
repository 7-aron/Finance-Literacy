"""Daily data job.

Writes:
  site/data/markets.json            ~1 year of daily history per market series
  site/data/latest.json             today's headlines + a market snapshot
  site/data/archive/YYYY-MM-DD.json a permanent copy of latest.json

Run:  python scripts/fetch.py
Every source is independent: a failure is logged and skipped, and everything
that did work is still written. Exits non-zero (so the Action emails you) if
there were no headlines or any market series could not be refreshed; a single
news feed failing is only a warning. Failed parts keep their previous data.
"""
import json
import logging
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import tagger
from sources import markets, news, rates

DATA = Path(__file__).resolve().parent.parent / "site" / "data"
HISTORY_DAYS = 372  # a full year for the 1Y chart, with a few days' margin
log = logging.getLogger("fetch")


def stamp(dt):
    return dt.isoformat(timespec="seconds").replace("+00:00", "Z")


def read_json(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tmp.replace(path)  # atomic: a crash never leaves a half-written file


def update_bank_rate(series, start, today):
    try:
        points = rates.fetch_bank_rate(start)
    except Exception as exc:
        log.warning("bank_rate failed: %s", exc)
        return f"error (kept previous data): {type(exc).__name__}: {exc}"[:300]
    series["bank_rate"] = {
        "name": "Bank Rate", "unit": "%", "chart": "step",
        "source": "Bank of England IUDBEDR", "updated": today.isoformat(), "points": points,
    }
    log.info("bank_rate: %d change points, last %s", len(points), points[-1])
    return f"ok: {len(points)} change points"


def snapshot(entry):
    """Latest value and change on the previous point, for the Today tiles."""
    points = entry.get("points") or []
    if not points:
        return None
    day, value = points[-1]
    snap = {"name": entry["name"], "unit": entry["unit"], "date": day, "value": value}
    if len(points) > 1 and points[-2][1]:
        prev = points[-2][1]
        snap["change"] = round(value - prev, 4)
        snap["change_pct"] = round((value - prev) / prev * 100, 2)
    return snap


def add_tags(headlines):
    """Tag each headline with concept ids. Never fatal: untagged headlines still save."""
    try:
        patterns = tagger.load_patterns()
    except Exception as exc:
        log.warning("Tagging skipped: %s", exc)
        patterns = {}
    for headline in headlines:
        headline["tags"] = tagger.tag_headline(headline, patterns)
    log.info("Tagged %d of %d headlines", sum(bool(h["tags"]) for h in headlines), len(headlines))


def main():
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    now = datetime.now(timezone.utc)
    today = now.date()
    start = today - timedelta(days=HISTORY_DAYS)

    # Markets: start from what is stored, refresh what we can.
    stored = read_json(DATA / "markets.json", {})
    series = stored.get("series", {})
    market_status = markets.update(series, start, today)
    market_status["bank_rate"] = update_bank_rate(series, start, today)
    failed = [k for k, v in market_status.items() if not v.startswith("ok")]
    if series:
        write_json(DATA / "markets.json", {"updated_at": stamp(now), "series": series})

    # News.
    headlines, news_status = news.fetch_headlines(now)
    add_tags(headlines)
    if headlines:
        day = {
            "date": today.isoformat(),
            "generated_at": stamp(now),
            "markets": {k: s for k, v in series.items() if (s := snapshot(v))},
            "headlines": headlines,
            "status": {"news": news_status, "markets": market_status},
        }
        write_json(DATA / "latest.json", day)
        write_json(DATA / "archive" / f"{day['date']}.json", day)
        log.info("Wrote %d headlines for %s", len(headlines), day["date"])
    else:
        log.error("No headlines from any feed; kept previous latest.json")

    if failed:
        log.error("Market series not refreshed (previous data kept): %s", ", ".join(failed))
    return 0 if headlines and not failed else 1


if __name__ == "__main__":
    sys.exit(main())
