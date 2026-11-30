"""Headline -> concept ids, by matching each lesson's keywords.

Rules (from the spec): whole words or phrases only, case-insensitive. A keyword
matches only when it is not joined to other letters, digits or hyphens on
either side, so "gilt" never matches "guilty" and "rate" can't match "rates".
Lessons are only taggable once written (keywords live in concepts/*.md).
"""
import json
import logging
import re
from pathlib import Path

from build_concepts import CONCEPTS, split_front_matter

MAX_TAGS = 3
log = logging.getLogger(__name__)


def compile_keywords(keywords):
    """One case-insensitive pattern matching any of the keywords as a whole phrase."""
    alternatives = sorted({k.strip() for k in keywords if k.strip()}, key=len, reverse=True)
    body = "|".join(re.escape(k).replace(r"\ ", r"\s+") for k in alternatives)
    return re.compile(rf"(?<![\w-])(?:{body})(?![\w-])", re.IGNORECASE)


def load_patterns(concepts_dir=CONCEPTS):
    """{concept id: compiled pattern} for every written lesson, in track order."""
    tracks = json.loads((concepts_dir / "tracks.json").read_text(encoding="utf-8"))
    order = [c["id"] for t in tracks for c in t["concepts"]]
    patterns = {}
    for path in Path(concepts_dir).glob("*.md"):
        try:
            meta, _ = split_front_matter(path.read_text(encoding="utf-8"))
            if isinstance(meta.get("keywords"), list) and meta.get("id") in order:
                patterns[meta["id"]] = compile_keywords(meta["keywords"])
        except (OSError, ValueError) as exc:
            log.warning("skipping %s: %s", path.name, exc)
    return {cid: patterns[cid] for cid in order if cid in patterns}


def tag(text, patterns, limit=MAX_TAGS):
    """Concept ids whose keywords appear in text, in track order, at most `limit`."""
    return [cid for cid, pattern in patterns.items() if pattern.search(text or "")][:limit]


def tag_headline(headline, patterns):
    return tag(f"{headline.get('title', '')}\n{headline.get('summary', '')}", patterns)
