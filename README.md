# Finance Learning App

A personal phone app that turns daily financial news into lasting knowledge:
headlines and market charts every morning, each linked to a short lesson on the
concept behind it.

- **£0 to run**: a GitHub Action fetches data daily; GitHub Pages serves static files.
- **Works on iPhone and Android**: install the Pages URL to your home screen (PWA).
- **Keeps every day**: each day's feed is archived in `site/data/archive/`. `markets.json` holds a year of daily closes per series.
- **Headlines and links only**: articles open at their source.

## Setup

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

## Install on your phone

Open https://7-aron.github.io/Finance-Literacy/ once while online, then:

- **iPhone (Safari):** Share → Add to Home Screen.
- **Android (Chrome):** menu (⋮) → Add to Home screen / Install app.

It opens full screen from its own icon. The first visit saves the app and the
latest data (`site/sw.js`), so it opens in airplane mode with the last headlines,
charts, lessons and any archive days you've opened. When online it always
fetches the newest data and app version first, falling back to the saved copy
if the network fails or takes more than 4 seconds. Articles need a connection.

## Your progress and backups

Quiz progress, review history and notes are stored only on your phone, in the
app's own storage (`site/progress.js`). Back up from **More → Backup**: Export saves `finance-progress-YYYY-MM-DD.json` (on an
iPhone, choose Save to Files → iCloud Drive). Import checks the file and shows
what it contains before replacing anything, and can be undone straight after.
Today shows a reminder when the last backup is more than 14 days old.

Quiz scheduling (`site/scheduler.js`) uses five boxes. A right answer moves a
question up one box, a wrong one back to box 1; it then comes back after
1, 3, 7, 14 or 30 days (box 1 to 5), counted from the day you answer. Each day's
review is everything due, oldest first, up to 10 (the rest wait). If today's
headlines mention a concept you've studied, one of its questions is added as a
bonus (at most 3, with the day's first review); a wrong bonus answer never moves
a question down.

The **Review** tab asks today's questions one at a time; Today shows
"Review: N due" when there are any. Choice options are shuffled each time; for
recall questions you think of your answer, reveal it, and mark yourself. Every
answer is saved straight away, so you can stop and carry on later.

**Notes:** tap "+ Note" under any headline (Today or Archive) to write why it
matters. A note is stored against the article's link, so it shows again on that
headline in Archive, in **More → Notes** (newest first,
searchable, filterable by concept) and under "Your notes" on the matching
lessons. Notes are included in backups.

**Tabs:** Today, Markets, Learn, Review and More. More holds Archive, Notes,
Progress (streak, reviews per week, questions by box, concepts mastered) and
Backup. On Learn, each concept you've studied shows its box: the box of its
weakest question, or "Mastered" when all of them are in box 5.

On an iPhone the installed app's storage is separate from Safari's: always
export and import from inside the installed app.

## Daily data

```bash
python scripts/fetch.py
```

Writes `site/data/latest.json`, `site/data/markets.json` and a dated copy in
`site/data/archive/`. `markets.json` holds a year of daily closes per series.

## Data sources

Verified from GitHub Actions on 2026-11-30 (first source check, 14/20 OK).

| Data | Source |
|---|---|
| Headlines (UK) | BBC Business, City AM (RSS) |
| Headlines (global) | FT Markets, FT Companies, Bloomberg Markets, Bloomberg Economics (RSS; articles open in your signed-in browser) |
| Headlines (reserve) | CNBC Finance, FT Home |
| FTSE 100, S&P 500, GBP/USD, Brent | yfinance (`^FTSE`, `^GSPC`, `GBPUSD=X`, `BZ=F`) |
| Bank Rate | Bank of England Database (`IUDBEDR`) |

Dropped: Guardian Business (403 from GitHub runners) and Stooq (CSV downloads
now return an HTML page). Market fallback: the FRED API (free key, saved as the `FRED_API_KEY` repo
secret) covers S&P 500 (`SP500`), GBP/USD (`DEXUSUK`) and Brent (`DCOILBRENTEU`) but not the FTSE 100. If every market source fails, the app
keeps showing the last good data.

## Daily job

`.github/workflows/daily.yml` runs at 06:30 UTC every day (06:30 UK time in
winter, 07:30 in summer). It runs `fetch.py`, commits the new data and publishes
`site/` to GitHub Pages. Changes to the app in `site/` are published on push.

- **Run it now:** Actions → Daily → Run workflow.
- **Test the alert:** the same, with "Test the failure alert" ticked.
- **When something fails:** whatever worked is still saved and published, the
  run is marked failed, and an issue labelled `daily-run-failed` is opened (or
  commented on), which emails you. It closes itself after the next good run.
- **If runs stop:** GitHub can pause scheduled workflows after 60 days without
  repo activity. Re-enable it under Actions → Daily.

## Writing lessons

Lessons are Markdown files in `concepts/`, one per concept, listed in order in
`concepts/tracks.json` (4 tracks, 20 concepts). Each file starts with:

```
---
id: lbo                      # must match the file name (lbo.md) and tracks.json
title: Leveraged buyouts (LBOs)
track: deals
keywords: [leveraged buyout, LBO, take-private, buyout firm]
related: [private-equity, leveraged-finance, ebitda]
status: draft                # delete once it's in your own words
---
```

Then a one-paragraph definition and three sections: `## How it works`,
`## Worked example` (real numbers; tables are fine) and `## In the news`.
Related concepts are added automatically from `related:`.

Each lesson ends with a `## Questions` section of 3 quiz questions (V2):

```
## Questions

- id: lbo-1                  # "<lesson id>-..."; never change it once used
  type: choice               # marked automatically
  q: In an LBO, what mainly pays down the acquisition debt?
  options: [The target's own cash flows, New equity from the PE firm, Bank fees]
  answer: 0                  # option number, counting from 0
  why: The debt sits on the target's balance sheet and is repaid from its cash flows.

- id: lbo-2
  type: recall               # you mark yourself; why is optional
  q: Name two ways a PE firm makes a return on an LBO.
  answer: Paying down debt, growing EBITDA, selling at a higher multiple.
```

Put an option in quotes if it contains a comma: `["£500", "£2,500"]`. Quiz
progress is stored against each question's `id`, so renaming one restarts it.
A badly formed question is left out and the build reports the file, line and
problem (and raises the `daily-run-failed` alert); the lesson itself still
publishes. Questions never appear in the lesson text.

Keywords tag headlines: use specific phrases ("Bank Rate", "interest rate"),
never loose single words ("rate"). Matching is whole-phrase and ignores case
(`scripts/tagger.py`, pinned down by `tests/test_tagger.py`). Each publish
re-tags the whole archive with the current keywords (`scripts/build_index.py`),
so a new lesson's "seen in the news" count includes past headlines straight away.

You can write or edit a lesson in GitHub's web editor, even on your phone:
pushing it rebuilds the lessons and publishes them within a minute or two.
To check locally: `python scripts/build_concepts.py`. A file with a problem is
left out, reported, and raises the usual `daily-run-failed` alert.

## Tests

`python -m pytest` and `node --test "tests/js/*.test.js"` (Node's built-in test
runner, no npm). Both run on GitHub on every push (**Actions → Tests**); a red
run means a lesson, question or code change broke something, and GitHub emails
whoever pushed it. The tests check rules rather than counts, so adding lessons
and questions keeps them green.

## Layout

```
scripts/   Python data pipeline (one module per source in scripts/sources/)
concepts/  one Markdown lesson per concept
tests/     pytest
site/      everything the phone loads (published by GitHub Pages)
```
