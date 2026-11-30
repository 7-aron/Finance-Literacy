"""RSS headlines: fetch each feed, clean, de-duplicate and pick the day's list.

Stores headlines, links and the feed's own short teaser only, never article text.
A feed that fails is logged and skipped; it never stops the run.
"""
import calendar
import html
import logging
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import feedparser
import requests

log = logging.getLogger(__name__)

# (source name, feed URL). Verified from GitHub Actions on 2026-11-30.
FEEDS = [
    ("BBC", "https://feeds.bbci.co.uk/news/business/rss.xml"),
    ("City AM", "https://www.cityam.com/feed/"),
    ("FT", "https://www.ft.com/markets?format=rss"),
    ("FT", "https://www.ft.com/companies?format=rss"),
    ("Bloomberg", "https://feeds.bloomberg.com/markets/news.rss"),
    ("Bloomberg", "https://feeds.bloomberg.com/economics/news.rss"),
]

MAX_HEADLINES = 20
MIN_HEADLINES = 15
MAX_AGE = timedelta(hours=36)
SUMMARY_CHARS = 280
TIMEOUT = 20
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; finance-learning-app/1.0)"}
TRACKING_PARAMS = re.compile(r"^(utm_|at_|ocid$|cmpid$|__twitter|src$|xtor$)")


def clean_text(raw):
    """Strip HTML tags and entities, collapse whitespace."""
    text = re.sub(r"<[^>]+>", " ", raw or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def clean_link(url):
    """Drop tracking parameters and fragments so the same story has one URL."""
    parts = urlsplit((url or "").strip())
    query = [(k, v) for k, v in parse_qsl(parts.query) if not TRACKING_PARAMS.match(k)]
    return urlunsplit((parts.scheme, parts.netloc.lower(), parts.path, urlencode(query), ""))


def title_key(title):
    """Loose key for spotting the same headline in two feeds."""
    return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()


def entry_time(entry):
    """Published (or updated) time as an aware UTC datetime, or None."""
    for field in ("published_parsed", "updated_parsed"):
        parsed = entry.get(field)
        if parsed:
            return datetime.fromtimestamp(calendar.timegm(parsed), tz=timezone.utc)
    return None


def parse_feed(source, content):
    """Turn raw feed bytes into clean headline dicts."""
    items = []
    for entry in feedparser.parse(content).entries:
        title = clean_text(entry.get("title"))
        link = clean_link(entry.get("link"))
        when = entry_time(entry)
        if not title or not link.startswith("http") or when is None:
            continue
        summary = clean_text(entry.get("summary"))
        if len(summary) > SUMMARY_CHARS:
            summary = summary[:SUMMARY_CHARS].rsplit(" ", 1)[0] + "…"
        items.append({"title": title, "link": link, "source": source,
                      "time": when, "summary": summary})
    return items


def fetch_feed(source, url):
    response = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    response.raise_for_status()
    return parse_feed(source, response.content)


def dedupe(items):
    """Keep the first of any items sharing a link or a headline."""
    seen_links, seen_titles, unique = set(), set(), []
    for item in sorted(items, key=lambda i: i["time"], reverse=True):
        key = title_key(item["title"])
        if item["link"] in seen_links or key in seen_titles:
            continue
        seen_links.add(item["link"])
        seen_titles.add(key)
        unique.append(item)
    return unique


def select(items, now, limit=MAX_HEADLINES):
    """Newest-first round robin across sources, so no one feed dominates.

    Prefers stories from the last MAX_AGE; if that leaves too few, older ones top up.
    """
    recent = [i for i in items if now - i["time"] <= MAX_AGE]
    pool = recent if len(recent) >= MIN_HEADLINES else items
    queues = {}
    for item in sorted(pool, key=lambda i: i["time"], reverse=True):
        queues.setdefault(item["source"], []).append(item)
    picked = []
    while len(picked) < limit and any(queues.values()):
        for queue in queues.values():
            if queue and len(picked) < limit:
                picked.append(queue.pop(0))
    return sorted(picked, key=lambda i: i["time"], reverse=True)


def fetch_headlines(now=None):
    """Return (headlines, status) where status maps each feed URL to 'ok: N' or an error."""
    now = now or datetime.now(timezone.utc)
    collected, status = [], {}
    for source, url in FEEDS:
        try:
            items = fetch_feed(source, url)
            collected.extend(items)
            status[url] = f"ok: {len(items)}"
            log.info("%s %s: %d items", source, url, len(items))
        except Exception as exc:  # one broken feed must not stop the run
            status[url] = f"error: {type(exc).__name__}: {exc}"[:200]
            log.warning("%s %s failed: %s", source, url, exc)
    headlines = select(dedupe(collected), now)
    for item in headlines:
        item["time"] = item["time"].isoformat(timespec="seconds").replace("+00:00", "Z")
    return headlines, status
