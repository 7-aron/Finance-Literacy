"""Offline tests for sources/news.py using a small inline RSS sample."""
from datetime import datetime, timedelta, timezone

from sources import news

NOW = datetime(2026, 11, 30, 7, 0, tzinfo=timezone.utc)

RSS = b"""<?xml version="1.0"?>
<rss version="2.0"><channel><title>Test</title>
<item><title>Bank of England holds &amp; signals cuts</title>
  <link>https://example.com/a?utm_source=rss&amp;id=7#top</link>
  <description>&lt;p&gt;Rates   stay at 4%.&lt;/p&gt;</description>
  <pubDate>Mon, 30 Nov 2026 06:00:00 GMT</pubDate></item>
<item><title>No date story</title><link>https://example.com/b</link></item>
<item><title></title><link>https://example.com/c</link>
  <pubDate>Mon, 30 Nov 2026 06:00:00 GMT</pubDate></item>
</channel></rss>"""


def item(source, title, hours_ago, link=None):
    return {"title": title, "link": link or f"https://x.com/{source}/{title}",
            "source": source, "time": NOW - timedelta(hours=hours_ago), "summary": ""}


def test_parse_feed_cleans_and_skips_bad_entries():
    items = news.parse_feed("BBC", RSS)
    assert len(items) == 1
    first = items[0]
    assert first["title"] == "Bank of England holds & signals cuts"
    assert first["link"] == "https://example.com/a?id=7"
    assert first["summary"] == "Rates stay at 4%."
    assert first["time"] == datetime(2026, 11, 30, 6, 0, tzinfo=timezone.utc)


def test_dedupe_by_link_and_title():
    items = [
        item("FT", "Shares rise", 1, link="https://ft.com/1"),
        item("FT", "Shares rise", 2, link="https://ft.com/2"),       # same headline
        item("FT", "Different", 3, link="https://ft.com/1"),         # same link
        item("BBC", "Shares rise!", 4, link="https://bbc.co.uk/9"),  # same headline, punctuation
        item("BBC", "Other", 5),
    ]
    titles = [i["title"] for i in news.dedupe(items)]
    assert titles == ["Shares rise", "Other"]


def test_select_balances_sources_and_caps():
    items = [item("FT", f"ft{n}", n * 0.1) for n in range(30)]
    items += [item("BBC", f"bbc{n}", n * 0.1 + 0.05) for n in range(3)]
    picked = news.select(items, NOW)
    assert len(picked) == news.MAX_HEADLINES
    assert sum(i["source"] == "BBC" for i in picked) == 3
    assert [i["time"] for i in picked] == sorted((i["time"] for i in picked), reverse=True)


def test_select_tops_up_with_older_stories_when_quiet():
    items = [item("FT", f"new{n}", 1) for n in range(5)]
    items += [item("FT", f"old{n}", 72 + n) for n in range(20)]
    assert len(news.select(items, NOW)) == news.MAX_HEADLINES


def test_failed_feed_is_skipped(monkeypatch):
    def fake_fetch(source, url):
        if source == "BBC":
            raise ConnectionError("down")
        return [item(source, f"{source} story {url}", 1)]

    monkeypatch.setattr(news, "fetch_feed", fake_fetch)
    headlines, status = news.fetch_headlines(NOW)
    assert headlines and all(h["source"] != "BBC" for h in headlines)
    assert headlines[0]["time"].endswith("Z")
    assert any(v.startswith("error") for v in status.values())
