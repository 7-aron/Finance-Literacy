"""Build site/data/index.json from the archive, using the current lesson keywords.

Run:  python scripts/build_index.py   (after build_concepts.py; output not committed)

  days  every archived date, newest first, with its headline count and the
        tags each headline gets today (by position), so past days pick up
        lessons written since
  seen  per concept: how many distinct headlines mentioned it, and the most
        recent few, for "seen in the news" on the Learn screen

Archive files are only read, never changed.
"""
import json
import logging
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import tagger

DATA = Path(__file__).resolve().parent.parent / "site" / "data"
RECENT = 8
DATE_FILE = re.compile(r"^\d{4}-\d{2}-\d{2}\.json$")
log = logging.getLogger("build_index")


def build(archive_dir, patterns):
    days, seen, counted, failed = [], {cid: {"count": 0, "recent": []} for cid in patterns}, set(), []
    for path in sorted(archive_dir.glob("*.json"), reverse=True):  # newest first
        if not DATE_FILE.match(path.name):
            continue
        try:
            day = json.loads(path.read_text(encoding="utf-8"))
            headlines = day["headlines"]
        except (OSError, ValueError, KeyError) as exc:
            log.error("%s: %s", path.name, exc)
            failed.append(path.name)
            continue
        date = path.stem
        day_tags = {}
        for i, headline in enumerate(headlines):
            ids = tagger.tag_headline(headline, patterns)
            if not ids:
                continue
            day_tags[str(i)] = ids
            key = headline.get("link") or headline.get("title")
            for cid in ids:
                if (cid, key) in counted:  # same story archived on two days counts once
                    continue
                counted.add((cid, key))
                seen[cid]["count"] += 1
                if len(seen[cid]["recent"]) < RECENT:
                    seen[cid]["recent"].append({k: headline.get(k) for k in ("title", "link", "source")} | {"date": date})
        days.append({"date": date, "count": len(headlines), "tags": day_tags})
    return {"days": days, "seen": seen}, failed


def main():
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    patterns = tagger.load_patterns()
    index, failed = build(DATA / "archive", patterns)
    index["generated_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    (DATA / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n",
                                     encoding="utf-8")
    tagged = sum(len(d["tags"]) for d in index["days"])
    log.info("Indexed %d days, %d tagged headlines; seen: %s", len(index["days"]), tagged,
             {cid: s["count"] for cid, s in index["seen"].items()})
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
