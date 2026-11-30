// Notes: your own "why it matters" on any headline.
// - noteArea(): the Note button / marker / editor under a headline (Today, Archive)
// - #notes and #notes/<concept>: every note, newest first, searchable, filterable
// - yourNotesSection(): "Your notes" on a lesson page
// Notes are read and written only through Progress (progress.js). Your text is
// always inserted as text, never as HTML. filterNotes is tested in Node.
"use strict";

const NOTE_PROMPTS = [
  "Who wins or loses from this, and why?",
  "Which concept explains this?",
  "What should you watch for next?",
];
const NOTE_MAX = 1000;
let closeOpenEditor = null; // only one editor open at a time

// Notes as a list, newest first, optionally filtered by text and by concept tag.
function filterNotes(notesByKey, { query = "", tag = null } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return Object.entries(notesByKey)
    .map(([key, note]) => ({ key, ...note }))
    .filter((n) => !tag || n.tags.includes(tag))
    .filter((n) => {
      const haystack = `${n.title} ${n.text} ${n.source || ""}`.toLowerCase();
      return words.every((w) => haystack.includes(w));
    })
    .sort((a, b) => (b.written || b.date).localeCompare(a.written || a.date)
      || b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

function conceptTitle(id) {
  return (typeof conceptsData !== "undefined" && conceptsData?.concepts[id]?.title) || id;
}

// ---------- under a headline ----------

function noteArea(headline, tagIds, date) {
  const wrap = el("div", { class: "note-area" });
  const key = Progress.noteKey(headline.link);
  const prompt = NOTE_PROMPTS[parseInt(key, 16) % NOTE_PROMPTS.length];

  function closed() {
    const note = Progress.notes()[key];
    if (!note) {
      const add = el("button", { type: "button", class: "note-button" }, "+ Note");
      add.addEventListener("click", open);
      return wrap.replaceChildren(add);
    }
    const marker = el("button", { type: "button", class: "note-marker", "aria-label": "Your note: tap to edit" },
      el("span", { class: "note-label" }, "✎ Your note"),
      el("span", { class: "note-preview" }, note.text));
    marker.addEventListener("click", open);
    wrap.replaceChildren(marker);
  }

  function open() {
    if (closeOpenEditor) closeOpenEditor();
    const existing = Progress.notes()[key];
    const box = el("textarea", { rows: "4", maxlength: String(NOTE_MAX), placeholder: prompt, "aria-label": "Your note" });
    box.value = existing ? existing.text : "";
    const save = el("button", { type: "button", class: "button primary small" }, "Save");
    const cancel = el("button", { type: "button", class: "button small" }, "Cancel");
    const remove = existing ? el("button", { type: "button", class: "button danger small" }, "Delete") : null;
    const problem = el("p", { class: "warn", hidden: "" });
    save.addEventListener("click", () => {
      try {
        Progress.saveNote(headline, { text: box.value, tags: tagIds, date, today: todayInLondon() });
        finish();
      } catch (error) {
        problem.textContent = `Couldn't save: ${error.message}`;
        problem.hidden = false;
      }
    });
    cancel.addEventListener("click", finish);
    remove?.addEventListener("click", () => {
      if (!confirm("Delete this note?")) return;
      Progress.deleteNote(key);
      finish();
    });
    wrap.replaceChildren(box, problem, el("div", { class: "actions" }, save, cancel, remove));
    closeOpenEditor = finish;
    box.focus();
  }

  function finish() {
    if (closeOpenEditor === finish) closeOpenEditor = null;
    closed();
  }

  closed();
  return wrap;
}

// ---------- one note in a list ----------

function noteCard(n) {
  return el("li", {},
    el("a", { class: "headline", href: n.link || "#notes", target: "_blank", rel: "noopener" },
      el("span", { class: "title" }, n.title),
      el("span", { class: "meta" }, n.source ? el("span", { class: "source" }, n.source) : null,
        `${n.source ? " · " : ""}${shortDate(n.date)}`)),
    el("p", { class: "note-text" }, n.text),
    el("div", { class: "tags" },
      ...n.tags.map((t) => el("a", { class: "chip small", href: `#notes/${t}` }, conceptTitle(t))),
      el("a", { class: "chip small plain", href: `#archive/${n.date}` }, "Open that day ›")),
  );
}

// ---------- #notes ----------

let notesQuery = "";

function renderNotes(tag) {
  const all = Progress.notes();
  const tagsInUse = [...new Set(Object.values(all).flatMap((n) => n.tags))].sort((a, b) =>
    conceptTitle(a).localeCompare(conceptTitle(b)));
  const list = el("ul", { class: "headlines notes-list" });
  const count = el("p", { class: "subtle" });
  const noMatch = el("p", { class: "subtle" }, "No notes match.");

  function drawList() {
    const shown = filterNotes(all, { query: notesQuery, tag });
    const total = Object.keys(all).length;
    count.textContent = total
      ? `${shown.length} of ${total} note${total === 1 ? "" : "s"}${tag ? ` on ${conceptTitle(tag)}` : ""}`
      : "";
    list.replaceChildren(...shown.map(noteCard));
    list.hidden = !shown.length;
    noMatch.hidden = Boolean(shown.length);
  }

  const search = el("input", { type: "search", class: "search", placeholder: "Search your notes", "aria-label": "Search your notes" });
  search.value = notesQuery;
  search.addEventListener("input", () => { notesQuery = search.value; drawList(); });
  const chip = (id, label) => el("a", { class: "chip small", href: id ? `#notes/${id}` : "#notes",
    ...((tag || null) === id ? { "aria-current": "true" } : {}) }, label);

  if (!Object.keys(all).length) {
    return show(el("a", { class: "back", href: "#learn" }, "‹ Learn"), el("h1", {}, "Notes"),
      el("div", { class: "empty" }, el("p", {},
        "No notes yet. Tap “+ Note” under any headline on Today or in Archive to write why it matters.")));
  }
  drawList();
  show(
    el("a", { class: "back", href: "#learn" }, "‹ Learn"),
    el("h1", {}, "Notes"),
    count,
    search,
    tagsInUse.length ? el("div", { class: "chips filter" }, chip(null, "All"), ...tagsInUse.map((t) => chip(t, conceptTitle(t)))) : null,
    list,
    noMatch,
  );
}

// ---------- on a lesson page ----------

function yourNotesSection(conceptId) {
  const mine = filterNotes(Progress.notes(), { tag: conceptId });
  if (!mine.length) return [];
  return [
    el("h2", {}, `Your notes · ${mine.length}`),
    el("ul", { class: "headlines notes-list" }, ...mine.slice(0, 5).map(noteCard)),
    mine.length > 5 ? el("a", { class: "lesson-link", href: `#notes/${conceptId}` }, `All ${mine.length} notes on this`) : null,
  ];
}

if (typeof module !== "undefined") module.exports = { filterNotes };
