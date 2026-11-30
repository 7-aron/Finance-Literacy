"""Build site/data/concepts.json from concepts/tracks.json and concepts/*.md.

Run:  python scripts/build_concepts.py
A lesson with a problem is reported and left out; the rest are still built.
Exits non-zero if any lesson had a problem, so the Action flags it.

Lesson file format (concepts/<id>.md):
    ---
    id: lbo
    title: Leveraged buyout (LBO)
    track: deals
    keywords: [leveraged buyout, LBO, take-private, buyout firm]
    related: [private-equity, leveraged-finance, ebitda]
    status: draft            # optional; delete once rewritten in your own words
    ---
    One-paragraph definition.
    ## How it works
    ## Worked example
    ## In the news
    ## Questions             # optional, last; format in scripts/questions.py

A badly formed question is reported and left out (its lesson is still built),
and the run exits non-zero so the Action flags it.
"""
import json
import logging
import sys
from pathlib import Path

import markdown

import questions as qparse

ROOT = Path(__file__).resolve().parent.parent
CONCEPTS = ROOT / "concepts"
OUT = ROOT / "site" / "data" / "concepts.json"
REQUIRED = ("id", "title", "track", "keywords", "related")
SECTIONS = ("## How it works", "## Worked example", "## In the news")
log = logging.getLogger("build_concepts")


def parse_value(raw):
    raw = raw.strip()
    if raw.startswith("[") and raw.endswith("]"):
        return [item.strip().strip("\"'") for item in raw[1:-1].split(",") if item.strip()]
    return raw.strip("\"'")


def split_front_matter(text):
    """Return (front matter dict, Markdown body). Raises ValueError if malformed."""
    lines = text.lstrip("﻿").splitlines()
    if not lines or lines[0].strip() != "---":
        raise ValueError("file must start with a --- front matter block")
    try:
        end = next(i for i, line in enumerate(lines[1:], 1) if line.strip() == "---")
    except StopIteration:
        raise ValueError("front matter has no closing ---") from None
    meta = {}
    for line in lines[1:end]:
        line = line.split(" #", 1)[0].rstrip()  # allow trailing comments
        if not line.strip():
            continue
        if ":" not in line:
            raise ValueError(f"front matter line without a colon: {line!r}")
        key, value = line.split(":", 1)
        meta[key.strip()] = parse_value(value)
    return meta, "\n".join(lines[end + 1:]).strip()


def check(meta, body, path, track_of):
    """Return a list of problems with one lesson (empty if fine)."""
    problems = [f"missing '{key}'" for key in REQUIRED if not meta.get(key)]
    if problems:
        return problems
    if meta["id"] != path.stem:
        problems.append(f"id '{meta['id']}' must match the file name '{path.stem}'")
    if meta["id"] not in track_of:
        problems.append(f"id '{meta['id']}' is not listed in tracks.json")
    elif track_of[meta["id"]] != meta["track"]:
        problems.append(f"track '{meta['track']}' but tracks.json puts it in '{track_of[meta['id']]}'")
    for key in ("keywords", "related"):
        if not isinstance(meta[key], list):
            problems.append(f"'{key}' must be a [list]")
    if isinstance(meta["keywords"], list):
        loose = [k for k in meta["keywords"] if len(k) < 3 and not k.isupper()]
        if loose:
            problems.append(f"keywords too loose (would tag unrelated headlines): {loose}")
    if isinstance(meta["related"], list):
        unknown = [r for r in meta["related"] if r not in track_of]
        if unknown:
            problems.append(f"related ids not in tracks.json: {unknown}")
    missing = [s[3:] for s in SECTIONS if s not in body]
    if missing:
        problems.append(f"missing sections: {missing}")
    return problems


def build():
    tracks = json.loads((CONCEPTS / "tracks.json").read_text(encoding="utf-8"))
    track_of = {c["id"]: t["id"] for t in tracks for c in t["concepts"]}
    lessons, failed = {}, []

    for path in sorted(CONCEPTS.glob("*.md")):
        try:
            text = path.read_text(encoding="utf-8")
            meta, body = split_front_matter(text)
            heading = next((i for i, line in enumerate(text.splitlines(), 1)
                            if line.strip() == qparse.HEADING), 1)
            body, quiz, quiz_problems = qparse.parse(body, meta.get("id") or path.stem, heading)
            problems = check(meta, body, path, track_of)
        except (OSError, ValueError) as exc:
            problems, quiz, quiz_problems = [str(exc)], [], []
        if problems:
            failed.append(path.name)
            for problem in problems:
                log.error("%s: %s", path.name, problem)
            continue
        if quiz_problems:
            failed.append(f"{path.name} (questions)")
            for problem in quiz_problems:
                log.error("%s: %s", path.name, problem)
        if len(quiz) != 3:
            log.warning("%s: has %d valid questions; each lesson should have 3", path.name, len(quiz))
        lessons[meta["id"]] = {
            "id": meta["id"],
            "title": meta["title"],
            "track": meta["track"],
            "keywords": meta["keywords"],
            "related": meta["related"],
            "draft": meta.get("status") == "draft",
            "html": markdown.markdown(body, extensions=["tables", "sane_lists"]),
            "questions": quiz,
        }

    out = {"tracks": [
        {"id": t["id"], "title": t["title"],
         "concepts": [{"id": c["id"], "title": lessons.get(c["id"], c)["title"], "written": c["id"] in lessons}
                      for c in t["concepts"]]}
        for t in tracks
    ], "concepts": lessons}
    return out, failed


def main():
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    out, failed = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    total = sum(len(c["questions"]) for c in out["concepts"].values())
    log.info("Built %d lessons and %d questions into %s", len(out["concepts"]), total, OUT)
    if failed:
        log.error("Problems (see above; broken lessons or questions were left out): %s", ", ".join(failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
