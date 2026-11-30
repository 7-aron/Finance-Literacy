# Finance Learning App — rules for Claude Code

Personal PWA: daily finance headlines + market charts, each linked to a short lesson.
A GitHub Action runs `scripts/fetch.py` daily at 06:30 UTC, commits JSON to `site/data/`,
and GitHub Pages serves `site/`. The phone only loads static files.

## Stack (do not change)
- Python 3.12+ for data (`scripts/`). Dependencies only from `requirements.txt`.
- Plain HTML/CSS/JavaScript for the app (`site/`). No frameworks, no build step, no npm.
- Chart.js is the only JS library.
- No server, no database, no accounts, no Claude/LLM calls at runtime.

## Rules
- One source per module in `scripts/sources/`. A failing source is logged and skipped, never fatal.
- Store headlines and links only. Never store or display full article text.
- Never delete files in `site/data/archive/` — the archive is permanent.
- Keyword tags use specific phrases, matched as whole words, case-insensitive.
- Make targeted edits to specific functions; don't rewrite working files.
- Keep modules small and readable; standard library first.
- One build-order session = one goal. Stop when its "done when" is met.

## Layout
- `scripts/fetch.py` entry point · `scripts/tagger.py` · `scripts/build_concepts.py` (+ `questions.py`) · `scripts/build_index.py`
- `site/`: `index.html`, `app.js` (Today, routing, helpers), `markets.js`, `learn.js`, `archive.js`, `backup.js`, `review.js`, `notes.js`, `more.js` (More + Progress), `style.css`, `sw.js`
- `site/progress.js` is the ONLY code that reads or writes personal progress (localStorage); everything else calls `Progress.*`
- `site/scheduler.js`: quiz rules only (Leitner boxes, daily queue, news bonus), pure functions with no storage
- `site/stats.js`: progress statistics and the backup reminder, pure functions over `Progress.snapshot()`
- Generated at publish, not committed: `site/data/concepts.json`, `site/data/index.json`
- `scripts/sources/{news,markets,rates}.py`
- `concepts/*.md` lessons with front matter (id, title, track, keywords, related)
- `tests/` pytest · `site/` published app · `site/data/` generated JSON

## Commands
- `python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt`
- `python scripts/fetch.py` · `python -m pytest` · `node --test "tests/js/*.test.js"` (Node's built-in runner, no npm)
