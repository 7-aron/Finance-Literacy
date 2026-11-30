"""Pins down how headlines are tagged with concepts, using the real lesson keywords.

These cases were written for the five Foundations lessons, so they only look at
those tags: lessons you write later may add other tags to the same headlines
(e.g. Currencies on "Iran's currency falls") without breaking these tests.
"""
import pytest

import tagger

PATTERNS = tagger.load_patterns()
FOUNDATIONS = ["financial-statements", "ebitda", "ev-vs-equity-value", "interest-rates", "bond-yields"]


def tags(title, summary=""):
    """Foundations tags for a headline, in track order (no cap, so new lessons can't crowd them out)."""
    found = tagger.tag(f"{title}\n{summary}", PATTERNS, limit=len(PATTERNS))
    return [t for t in found if t in FOUNDATIONS]


# Real headlines from the feeds on 2026-11-30. None is about a written
# Foundations lesson, so none should be tagged.
REAL_UNTAGGED = [
    ("Canada Economy Grew 2.2% in Third Quarter, Beating Expectations",
     "The Canadian economy grew at an annualized rate of 2.2% in the third quarter"),
    ("Shares in Bovis Homes owner plunge as housebuilder races to raise cash",
     "Embattled company plans to raise funds to reduce debt and fund operations"),
    ("Iran’s currency falls to record low", "Rial weakens past 3mn to the dollar"),
    ("Are you paying too much tax? Here's how to check",
     "Millions of people will receive their tax code digitally"),
    ("S&P 500 November Rout: Insider Buying Surges to Highest Since 2025", ""),
]

# Headline-style examples for each written lesson.
EXPECTED = [
    ("Bank of England holds Bank Rate at 4% as MPC splits 5-4", ["interest-rates"]),
    ("Markets price in two rate cuts next year", ["interest-rates"]),
    ("Gilt yields hit highest since 2008 as borrowing fears grow", ["bond-yields"]),
    ("Ten-year Treasury yield climbs after jobs data", ["bond-yields"]),
    ("10-year yield climbs after jobs data", ["bond-yields"]),
    ("Yield-hungry investors pile into stocks", []),                   # "yield" alone isn't a keyword
    ("Retailer's underlying EBITDA rises 8% on cost cuts", ["ebitda"]),
    ("£860m deal for Harbour Foods, including debt", ["ev-vs-equity-value"]),
    ("Tesco full-year results: balance sheet strengthens", ["financial-statements"]),
    ("Rising interest rates push up gilt yields", ["interest-rates", "bond-yields"]),
]


@pytest.mark.parametrize("title,summary", REAL_UNTAGGED)
def test_real_headlines_without_concepts_get_no_tags(title, summary):
    assert tags(title, summary) == []


@pytest.mark.parametrize("title,expected", EXPECTED)
def test_expected_tags(title, expected):
    assert tags(title) == expected


def test_case_insensitive():
    assert tags("BANK RATE UNCHANGED") == ["interest-rates"]
    assert tags("ebitda margins squeezed") == ["ebitda"]


def test_whole_words_only():
    assert tags("Former MPs found guilty") == []           # "gilt" inside "guilty"
    assert tags("Gilt-edged security") == []                # joined by a hyphen
    assert tags("Bank Ratepayers revolt") == []             # "Bank Rate" inside a longer word
    assert tags("Bank Rate's next move") == ["interest-rates"]  # possessive still counts


def test_phrases_match_across_line_breaks_and_extra_spaces():
    assert tags("Bank\nRate held") == ["interest-rates"]
    assert tags("interest   rates rise") == ["interest-rates"]


def test_summary_is_searched_and_tags_are_capped():
    assert tags("Markets wrap", "Gilt yields rose after the MPC held Bank Rate") == ["interest-rates", "bond-yields"]
    many = "balance sheet, EBITDA, enterprise value, Bank Rate and gilt yields"
    assert len(tagger.tag_headline({"title": many}, PATTERNS)) == tagger.MAX_TAGS  # the real cap


def test_keyword_regex_escapes_symbols():
    pattern = tagger.compile_keywords(["P/E", "M&A", "S&P 500"])
    assert pattern.search("P/E ratio falls")
    assert pattern.search("M&A boom")
    assert pattern.search("the S&P 500 fell")
    assert not pattern.search("PE ratio")
