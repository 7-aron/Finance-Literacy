// Your progress: quiz cards, review history, notes and the last backup date.
//
// This is the ONLY file that reads or writes it. Other screens call Progress.*
// functions, so changing how it is stored is a one-file job. It lives in this
// browser's localStorage under one key, as one versioned object:
//
//   { "schema": 1,
//     "cards":   { "lbo-1": { "box": 3, "due": "2026-12-14", "seen": 4, "wrong": 1 } },
//     "reviews": { "2026-12-07": { "done": 9, "right": 7 } },
//     "notes":   { "a91f3c": { "date": "2026-12-07", "title": "…", "tags": ["lbo"], "text": "…" } },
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

  function addDays(isoDate, days) {
    const d = new Date(isoDate + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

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
      if (!DATE.test(day) || !isObject(r) || !isCount(r.done) || !isCount(r.right) || r.right > r.done) {
        problems.push(`review day '${day}' needs done and right counts (right ≤ done)`);
      }
    }
    for (const [key, n] of Object.entries(isObject(data.notes) ? data.notes : {})) {
      if (!isObject(n) || !DATE.test(n.date ?? "") || typeof n.title !== "string" || typeof n.text !== "string"
          || !Array.isArray(n.tags) || !n.tags.every((t) => typeof t === "string")) {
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

  // Rule 1: a lesson's questions enter box 1 the first time you open it (due the next day).
  // Cards you already have are left alone. Returns how many were added.
  function enrol(questionIds, today) {
    let added = 0;
    const data = load();
    for (const id of questionIds) {
      if (!data.cards[id]) {
        data.cards[id] = { box: 1, due: addDays(today, 1), seen: 0, wrong: 0 };
        added += 1;
      }
    }
    if (added) save(data);
    return added;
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
    SCHEMA, addDays, validate, upgrade,
    enrol, cards: () => load().cards,
    summary: () => summarise(load()), daysSinceBackup,
    backupJson, markBackedUp, readBackup, restore, canUndoImport, undoImport, clearAll,
    problem: () => (load(), readOnlyReason),
    _useStorage: (s) => { storage = s; readOnlyReason = null; }, // tests only
  };
})();

if (typeof module !== "undefined") module.exports = Progress;
