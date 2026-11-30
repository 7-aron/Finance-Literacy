// Your progress: quiz cards, review history, notes and the last backup date.
//
// This is the ONLY file that reads or writes it. Other screens call Progress.*
// functions, so changing how it is stored is a one-file job. It lives in this
// browser's localStorage under one key, as one versioned object:
//
//   { "schema": 1,
//     "cards":   { "lbo-1": { "box": 3, "due": "2026-12-14", "seen": 4, "wrong": 1 } },
//     "reviews": { "2026-12-07": { "done": 9, "right": 7, "bonus": 1 } },  (bonus optional)
//     "notes":   { "a91f3c0e": { "date": "2026-12-07", "title": "…", "tags": ["lbo"], "text": "…",
//                               "link": "https://…", "source": "FT", "written": "2026-12-07" } },
//       (notes are keyed by noteKey(link); date = the headline's day; link, source, written optional)
//     "lastBackup": "2026-12-01" }
//
// Nothing leaves the phone unless you export it. No DOM code here, so the
// logic is tested with Node (tests/js/progress.test.js).
"use strict";

const Progress = (() => {
  const KEY = "finance-progress";
  const SCHEMA = 1;
  const APP = "finance-learning";
  const DATE = /^\d{4}-\d{2}-\d{2}$/;

  // Upgrades from older schemas, run in order on load and on import.
  // When the format changes: bump SCHEMA and add e.g.
  //   1: (d) => { /* change d */ d.schema = 2; return d; },
  const MIGRATIONS = {};

  let storage = typeof localStorage !== "undefined" ? localStorage : null;
  let readOnlyReason = null; // set when saving would destroy data we don't understand

  const empty = () => ({ schema: SCHEMA, cards: {}, reviews: {}, notes: {}, lastBackup: null });
  const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const isCount = (v) => Number.isInteger(v) && v >= 0;

  // ---------- checking and upgrading ----------

  // Every problem with a progress object, as readable sentences (empty if valid).
  function validate(data) {
    if (!isObject(data)) return ["it isn't a progress object"];
    const problems = [];
    if (!Number.isInteger(data.schema)) problems.push("missing a schema number");
    for (const key of ["cards", "reviews", "notes"]) {
      if (!isObject(data[key])) problems.push(`'${key}' must be an object`);
    }
    if (data.lastBackup !== null && !DATE.test(data.lastBackup ?? "")) {
      problems.push("'lastBackup' must be a date or null");
    }
    for (const [id, c] of Object.entries(isObject(data.cards) ? data.cards : {})) {
      if (!isObject(c) || ![1, 2, 3, 4, 5].includes(c.box) || !DATE.test(c.due ?? "")
          || !isCount(c.seen) || !isCount(c.wrong)) {
        problems.push(`card '${id}' needs box 1-5, a due date, and seen/wrong counts`);
      }
    }
    for (const [day, r] of Object.entries(isObject(data.reviews) ? data.reviews : {})) {
      if (!DATE.test(day) || !isObject(r) || !isCount(r.done) || !isCount(r.right) || r.right > r.done
          || (r.bonus !== undefined && (!isCount(r.bonus) || r.bonus > r.done))) {
        problems.push(`review day '${day}' needs done and right counts (right ≤ done; bonus ≤ done)`);
      }
    }
    for (const [key, n] of Object.entries(isObject(data.notes) ? data.notes : {})) {
      if (!isObject(n) || !DATE.test(n.date ?? "") || typeof n.title !== "string" || typeof n.text !== "string"
          || !Array.isArray(n.tags) || !n.tags.every((t) => typeof t === "string")
          || (n.written !== undefined && !DATE.test(n.written)) || (n.link !== undefined && typeof n.link !== "string")) {
        problems.push(`note '${key}' needs a date, title, text and a list of tags`);
      }
    }
    return problems.slice(0, 10);
  }

  // Bring older data up to the current schema. Throws if it is from a newer app.
  function upgrade(data, migrations = MIGRATIONS) {
    let d = structuredClone(data);
    if (d.schema > SCHEMA) {
      throw new Error(`it was saved by a newer version of the app (format ${d.schema}; this one reads ${SCHEMA}). Reload the app first.`);
    }
    while (d.schema < SCHEMA) {
      const step = migrations[d.schema];
      if (!step) throw new Error(`no upgrade from format ${d.schema}`);
      d = step(d);
    }
    return d;
  }

  // ---------- storage ----------

  function load() {
    if (!storage) return empty();
    let raw = null;
    try {
      raw = storage.getItem(KEY);
    } catch {
      return empty(); // storage blocked (e.g. private mode)
    }
    if (!raw) return empty();
    try {
      const data = upgrade(JSON.parse(raw));
      const problems = validate(data);
      if (problems.length) throw new Error(problems.join("; "));
      return data;
    } catch (error) {
      // Never throw away what we can't read: keep it aside and refuse to overwrite it.
      readOnlyReason = `Saved progress couldn't be read (${error.message}). It has been left untouched.`;
      try { storage.setItem(`${KEY}-unreadable`, raw); } catch { /* best effort */ }
      return empty();
    }
  }

  function save(data) {
    if (readOnlyReason) throw new Error(readOnlyReason);
    const problems = validate(data);
    if (problems.length) throw new Error(`refusing to save invalid progress: ${problems.join("; ")}`);
    storage.setItem(KEY, JSON.stringify(data));
    askToPersist();
  }

  // Every change goes through here: load, change, check, save.
  function change(mutate) {
    const data = load();
    mutate(data);
    save(data);
    return data;
  }

  // Ask the browser not to clear our storage when space runs low. Best effort.
  let persistAsked = false;
  function askToPersist() {
    if (persistAsked || typeof navigator === "undefined" || !navigator.storage?.persist) return;
    persistAsked = true;
    navigator.storage.persist().catch(() => null);
  }

  // ---------- cards ----------

  // Rule 1: add a lesson's questions the first time you open it, each starting as
  // `newCard` (made by Scheduler.newCard). Cards you already have are left alone.
  // Returns how many were added.
  function enrol(questionIds, newCard) {
    let added = 0;
    const data = load();
    for (const id of questionIds) {
      if (!data.cards[id]) {
        data.cards[id] = { ...newCard };
        added += 1;
      }
    }
    if (added) save(data);
    return added;
  }

  // One answered question: store its new card (from Scheduler.answer) and count
  // it in today's review. Bonus answers are counted separately too, so the daily
  // cap and the once-a-day bonus can tell them apart.
  function recordAnswer(id, card, today, { correct, bonus = false }) {
    change((data) => {
      data.cards[id] = { ...card };
      const day = data.reviews[today] || { done: 0, right: 0 };
      day.done += 1;
      if (correct) day.right += 1;
      if (bonus) day.bonus = (day.bonus || 0) + 1;
      data.reviews[today] = day;
    });
  }

  // Today's review so far: { done, right, bonus }.
  function reviewDay(today) {
    const day = load().reviews[today] || {};
    return { done: day.done || 0, right: day.right || 0, bonus: day.bonus || 0 };
  }

  // ---------- notes ----------

  // A short, stable key for an article: a hash of its site and path. The query
  // and fragment are ignored, so tracking codes don't detach a note.
  function noteKey(link) {
    let text = String(link || "");
    try {
      const url = new URL(text);
      text = url.host.toLowerCase() + url.pathname.replace(/\/+$/, "");
    } catch { /* not a URL: hash it as it is */ }
    let hash = 0x811c9dc5; // FNV-1a, 32 bit
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
  }

  // Save (or, with empty text, delete) the note on one headline. Returns its key.
  function saveNote(headline, { text, tags, date, today }) {
    const key = noteKey(headline.link);
    const clean = String(text || "").trim();
    change((data) => {
      if (!clean) {
        delete data.notes[key];
        return;
      }
      data.notes[key] = {
        date, title: headline.title, tags: [...tags], text: clean,
        link: headline.link, source: headline.source || "", written: today,
      };
    });
    return key;
  }

  function deleteNote(key) {
    change((data) => { delete data.notes[key]; });
  }

  // { key: note } for every note.
  function notes() {
    return load().notes;
  }

  // ---------- summary, backup, restore ----------

  function summarise(data) {
    const cards = Object.values(data.cards);
    const reviewDays = Object.keys(data.reviews).sort();
    return {
      cards: cards.length,
      mastered: cards.filter((c) => c.box === 5).length,
      reviewDays: reviewDays.length,
      reviewsDone: Object.values(data.reviews).reduce((sum, r) => sum + r.done, 0),
      firstReview: reviewDays[0] || null,
      lastReview: reviewDays[reviewDays.length - 1] || null,
      notes: Object.keys(data.notes).length,
      lastBackup: data.lastBackup,
    };
  }

  function daysSinceBackup(today) {
    const last = load().lastBackup;
    if (!last) return null;
    return Math.round((Date.parse(today) - Date.parse(last)) / 86400000);
  }

  // The backup file's contents. The file records the backup date it was made on.
  function backupJson(today, now = new Date()) {
    const data = load();
    data.lastBackup = today;
    return JSON.stringify({ app: APP, exportedAt: now.toISOString(), ...data }, null, 2);
  }

  // Call after the file was actually saved or shared.
  function markBackedUp(today) {
    change((data) => { data.lastBackup = today; });
  }

  // Read a backup file's text. Returns { data, exportedAt, summary } or throws a
  // readable Error. Changes nothing.
  function readBackup(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("This isn't a backup file (it isn't valid JSON).");
    }
    if (!isObject(parsed) || parsed.app !== APP) {
      throw new Error("This file isn't a Finance Learning backup.");
    }
    const { app, exportedAt, ...rest } = parsed;
    let data;
    try {
      data = upgrade(rest);
    } catch (error) {
      throw new Error(`This backup can't be used: ${error.message}`);
    }
    const problems = validate(data);
    if (problems.length) throw new Error(`This backup is damaged: ${problems.join("; ")}.`);
    return { data, exportedAt: exportedAt || null, summary: summarise(data) };
  }

  // Replace everything with a checked backup. Keeps the old data for undoImport().
  function restore(data) {
    const problems = validate(data);
    if (problems.length) throw new Error(problems.join("; "));
    const previous = storage.getItem(KEY);
    if (previous) storage.setItem(`${KEY}-before-import`, previous);
    readOnlyReason = null; // a valid backup replaces unreadable data on purpose
    save(data);
  }

  function canUndoImport() {
    try { return Boolean(storage?.getItem(`${KEY}-before-import`)); } catch { return false; }
  }

  function undoImport() {
    const previous = storage.getItem(`${KEY}-before-import`);
    if (!previous) throw new Error("Nothing to undo.");
    storage.setItem(KEY, previous);
    storage.removeItem(`${KEY}-before-import`);
  }

  // Delete all progress on this device (backup files elsewhere are untouched).
  function clearAll() {
    storage.removeItem(KEY);
    storage.removeItem(`${KEY}-before-import`);
    readOnlyReason = null;
  }

  return {
    SCHEMA, validate, upgrade,
    enrol, cards: () => load().cards, recordAnswer, reviewDay,
    noteKey, saveNote, deleteNote, notes,
    snapshot: () => structuredClone(load()), // a read-only copy, for stats.js
    summary: () => summarise(load()), daysSinceBackup,
    backupJson, markBackedUp, readBackup, restore, canUndoImport, undoImport, clearAll,
    problem: () => (load(), readOnlyReason),
    _useStorage: (s) => { storage = s; readOnlyReason = null; }, // tests only
  };
})();

if (typeof module !== "undefined") module.exports = Progress;
