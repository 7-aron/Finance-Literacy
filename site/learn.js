// Learn screen: the four tracks (#learn) and single lessons (#learn/<id>).
// Uses helpers from app.js (el, show, renderError). Lesson HTML is built by
// scripts/build_concepts.py from Markdown files in this repo, so it is trusted;
// headline text from feeds is never inserted as HTML anywhere.
"use strict";

let conceptsData = null;

async function loadConcepts() {
  if (conceptsData) return conceptsData;
  const response = await fetch("data/concepts.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  conceptsData = await response.json();
  return conceptsData;
}

function lessonLink(id, title) {
  return el("a", { class: "lesson-link", href: `#learn/${id}` }, `Lesson: ${title}`);
}

// ---------- track list ----------

function trackSection(track, number) {
  const written = track.concepts.filter((c) => c.written).length;
  const items = track.concepts.map((c) => {
    if (!c.written) {
      return el("li", { class: "unwritten" },
        el("span", { class: "row" }, el("span", { class: "title" }, c.title), el("span", { class: "tag" }, "Coming")));
    }
    const lesson = conceptsData.concepts[c.id];
    return el("li", {},
      el("a", { class: "row", href: `#learn/${c.id}` },
        el("span", { class: "title" }, c.title),
        lesson.draft ? el("span", { class: "tag draft" }, "Draft") : null,
        el("span", { class: "chevron", "aria-hidden": "true" }, "›"),
      ));
  });
  return [
    el("h2", {}, `${number} · ${track.title}`, el("span", { class: "count" }, `${written}/${track.concepts.length}`)),
    el("ul", { class: "lessons" }, ...items),
  ];
}

function renderTracks() {
  const all = conceptsData.tracks.flatMap((t) => t.concepts);
  const written = all.filter((c) => c.written).length;
  show(
    el("h1", {}, "Learn"),
    el("p", { class: "subtle" }, `${written} of ${all.length} lessons written · each track builds on the one before`),
    ...conceptsData.tracks.flatMap((t, i) => trackSection(t, i + 1)),
  );
}

// ---------- single lesson ----------

function titleOf(id) {
  for (const track of conceptsData.tracks) {
    const found = track.concepts.find((c) => c.id === id);
    if (found) return { title: found.title, written: found.written, track: track.title };
  }
  return null;
}

function renderLesson(id) {
  const lesson = conceptsData.concepts[id];
  const info = titleOf(id);
  const back = el("a", { class: "back", href: "#learn" }, "‹ Learn");
  if (!lesson) {
    return show(back, el("div", { class: "empty" },
      el("h1", {}, info ? info.title : "Lesson not found"),
      el("p", {}, info ? "This lesson hasn't been written yet." : "There's no lesson with that name.")));
  }

  const body = el("div", { class: "lesson" });
  body.innerHTML = lesson.html; // trusted: built from this repo's Markdown
  for (const table of body.querySelectorAll("table")) {
    const wrap = el("div", { class: "table-wrap" });
    table.replaceWith(wrap);
    wrap.append(table);
  }

  const related = lesson.related.map((rid) => {
    const r = titleOf(rid);
    if (!r) return null;
    return r.written
      ? el("a", { class: "chip", href: `#learn/${rid}` }, r.title)
      : el("span", { class: "chip unwritten", title: "Not written yet" }, r.title);
  });

  show(
    back,
    el("p", { class: "kicker" }, info.track),
    el("h1", {}, lesson.title),
    lesson.draft
      ? el("p", { class: "note" }, "Draft. Rewrite it in your own words, then delete the “status: draft” line.")
      : null,
    body,
    related.length ? el("h2", {}, "Related") : null,
    related.length ? el("div", { class: "chips" }, ...related) : null,
  );
}

async function renderLearn(id) {
  try {
    await loadConcepts();
  } catch (error) {
    return renderError(error, "Couldn't load the lessons");
  }
  if (id) renderLesson(decodeURIComponent(id));
  else renderTracks();
}
