"""Tests for build_index.py: archive re-tagging, de-duplication and counts."""
import json

import build_index
import tagger

PATTERNS = {"interest-rates": tagger.compile_keywords(["Bank Rate"]),
            "bond-yields": tagger.compile_keywords(["gilt yields"])}


def h(title, link):
    return {"title": title, "link": link, "source": "FT", "summary": ""}


def write_day(folder, date, headlines):
    (folder / f"{date}.json").write_text(json.dumps({"date": date, "headlines": headlines}))


def test_index_counts_and_tags(tmp_path):
    write_day(tmp_path, "2026-12-01", [h("Bank Rate held", "https://a"), h("Nothing here", "https://b")])
    write_day(tmp_path, "2026-12-02", [h("Gilt yields jump as Bank Rate bets shift", "https://c"),
                                       h("Bank Rate held", "https://a")])  # same story, next day
    (tmp_path / "notes.json").write_text("{}")  # not a dated file: ignored

    index, failed = build_index.build(tmp_path, PATTERNS)
    assert failed == []
    assert [d["date"] for d in index["days"]] == ["2026-12-02", "2026-12-01"]
    assert index["days"][0]["tags"] == {"0": ["interest-rates", "bond-yields"], "1": ["interest-rates"]}
    assert index["days"][1]["tags"] == {"0": ["interest-rates"]}
    assert index["seen"]["interest-rates"]["count"] == 2  # https://a counted once
    assert index["seen"]["bond-yields"]["count"] == 1
    assert index["seen"]["interest-rates"]["recent"][0]["date"] == "2026-12-02"


def test_untagged_archive_files_from_before_tagging_still_count(tmp_path):
    # Archive files written before session 8 have no "tags" field at all.
    write_day(tmp_path, "2026-11-30", [h("Bank Rate cut", "https://x")])
    index, _ = build_index.build(tmp_path, PATTERNS)
    assert index["seen"]["interest-rates"]["count"] == 1


def test_broken_file_is_reported_not_fatal(tmp_path):
    write_day(tmp_path, "2026-12-01", [h("Bank Rate held", "https://a")])
    (tmp_path / "2026-12-02.json").write_text("{not json")
    index, failed = build_index.build(tmp_path, PATTERNS)
    assert failed == ["2026-12-02.json"]
    assert [d["date"] for d in index["days"]] == ["2026-12-01"]
