"""Daily data job: collect headlines and write site/data/latest.json + a dated archive copy.

Run:  python scripts/fetch.py
Exits non-zero (so the Action reports a failure) only if no headlines were collected;
in that case the previous latest.json is left untouched.
"""
import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

from sources import news

DATA = Path(__file__).resolve().parent.parent / "site" / "data"
log = logging.getLogger("fetch")


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)  # atomic: a crash never leaves a half-written file


def main():
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    now = datetime.now(timezone.utc)
    headlines, status = news.fetch_headlines(now)

    if not headlines:
        log.error("No headlines from any feed; keeping previous latest.json")
        return 1

    day = {
        "date": now.date().isoformat(),
        "generated_at": now.isoformat(timespec="seconds").replace("+00:00", "Z"),
        "headlines": headlines,
        "sources": status,
    }
    write_json(DATA / "latest.json", day)
    write_json(DATA / "archive" / f"{day['date']}.json", day)
    log.info("Wrote %d headlines for %s", len(headlines), day["date"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
