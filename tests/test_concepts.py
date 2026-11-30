"""Tests for build_concepts.py: the front matter parser, the checks, and the real lessons."""
import json
from pathlib import Path

import build_concepts as bc

GOOD = """---
id: lbo
title: Leveraged buyout (LBO)
track: deals
keywords: [leveraged buyout, LBO, take-private]
related: [private-equity, ebitda]   # a comment
status: draft
---
Definition.

## How it works
## Worked example
## In the news
"""
TRACK_OF = {"lbo": "deals", "private-equity": "deals", "ebitda": "foundations"}


def test_front_matter_parsed():
    meta, body = bc.split_front_matter(GOOD)
    assert meta["keywords"] == ["leveraged buyout", "LBO", "take-private"]
    assert meta["related"] == ["private-equity", "ebitda"]
    assert meta["status"] == "draft"
    assert body.startswith("Definition.")


def test_good_lesson_has_no_problems():
    meta, body = bc.split_front_matter(GOOD)
    assert bc.check(meta, body, Path("lbo.md"), TRACK_OF) == []


def test_problems_are_reported():
    bad = GOOD.replace("track: deals", "track: valuation").replace("ebitda]", "ebitda, nope]")
    bad = bad.replace("take-private]", "take-private, PE]").replace("## In the news\n", "")
    meta, body = bc.split_front_matter(bad)
    problems = " | ".join(bc.check(meta, body, Path("other.md"), TRACK_OF))
    for expected in ("match the file name", "tracks.json puts it in 'deals'", "nope", "In the news"):
        assert expected in problems
    assert "too loose" not in problems  # "PE" is an upper-case acronym: allowed


def test_missing_front_matter():
    try:
        bc.split_front_matter("# Just a heading\n")
    except ValueError:
        return
    raise AssertionError("expected ValueError")


def test_real_lessons_build_cleanly(tmp_path, monkeypatch):
    monkeypatch.setattr(bc, "OUT", tmp_path / "concepts.json")
    assert bc.main() == 0
    out = json.loads((tmp_path / "concepts.json").read_text())
    assert len(out["concepts"]) >= 5
    ids = [c["id"] for t in out["tracks"] for c in t["concepts"]]
    assert len(ids) >= 20 and len(set(ids)) == len(ids)  # the spec's 20, unique; adding concepts is fine
    for lesson in out["concepts"].values():
        assert "<h2>Worked example</h2>" in lesson["html"]
