// Tests for site/progress.js. Run:  node --test "tests/js/*.test.js"
// Uses Node's built-in test runner: no npm packages.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Progress = require("../../site/progress.js");
const S = require("../../site/scheduler.js");

function fakeStorage(initial = {}) {
  const items = { ...initial };
  return {
    items,
    getItem: (k) => (k in items ? items[k] : null),
    setItem: (k, v) => { items[k] = String(v); },
    removeItem: (k) => { delete items[k]; },
  };
}

function withData() {
  const storage = fakeStorage();
  Progress._useStorage(storage);
  Progress.enrol(["lbo-1", "lbo-2", "ebitda-1"], S.newCard("2026-12-01"));
  // Simulate later sessions' writes via a valid saved object.
  const data = JSON.parse(storage.items["finance-progress"]);
  data.cards["lbo-1"] = { box: 3, due: "2026-12-14", seen: 4, wrong: 1 };
  data.reviews["2026-12-07"] = { done: 9, right: 7 };
  data.notes.a91f3c = { date: "2026-12-07", title: "KKR buys X", tags: ["lbo"], text: "Cash flows pay the debt." };
  storage.setItem("finance-progress", JSON.stringify(data));
  return storage;
}

test("new progress is empty and valid", () => {
  Progress._useStorage(fakeStorage());
  assert.deepEqual(Progress.summary(), {
    cards: 0, mastered: 0, reviewDays: 0, reviewsDone: 0,
    firstReview: null, lastReview: null, notes: 0, lastBackup: null,
  });
});

test("enrol adds box-1 cards due the next day, once", () => {
  Progress._useStorage(fakeStorage());
  assert.equal(Progress.enrol(["lbo-1", "lbo-2"], S.newCard("2026-12-31")), 2);
  assert.deepEqual(Progress.cards()["lbo-1"], { box: 1, due: "2027-01-01", seen: 0, wrong: 0 });
  assert.equal(Progress.enrol(["lbo-1", "lbo-3"], S.newCard("2027-01-05")), 1); // lbo-1 untouched
  assert.equal(Progress.cards()["lbo-1"].due, "2027-01-01");
});

test("export, clear, import gets everything back (the session 11 done-when)", () => {
  withData();
  const before = Progress.summary();
  const file = Progress.backupJson("2026-12-08", new Date("2026-12-08T09:00:00Z"));
  Progress.markBackedUp("2026-12-08");

  Progress.clearAll();
  assert.equal(Progress.summary().cards, 0);

  const backup = Progress.readBackup(file);
  assert.equal(backup.exportedAt, "2026-12-08T09:00:00.000Z");
  assert.deepEqual(backup.summary, { ...before, lastBackup: "2026-12-08" });
  Progress.restore(backup.data);
  assert.deepEqual(Progress.summary(), { ...before, lastBackup: "2026-12-08" });
  assert.deepEqual(Progress.cards()["lbo-1"], { box: 3, due: "2026-12-14", seen: 4, wrong: 1 });
});

test("undo import puts back what was there before", () => {
  withData();
  const empty = Progress.readBackup(JSON.stringify({ app: "finance-learning", schema: 1, cards: {}, reviews: {}, notes: {}, lastBackup: null }));
  Progress.restore(empty.data);
  assert.equal(Progress.summary().cards, 0);
  assert.ok(Progress.canUndoImport());
  Progress.undoImport();
  assert.equal(Progress.summary().cards, 3);
  assert.ok(!Progress.canUndoImport());
});

test("bad backup files are rejected before anything changes", () => {
  const storage = withData();
  const saved = storage.items["finance-progress"];
  const good = JSON.parse(Progress.backupJson("2026-12-08"));
  const cases = [
    ["not json at all", "isn't valid JSON"],
    [JSON.stringify({ schema: 1, cards: {}, reviews: {}, notes: {} }), "isn't a Finance Learning backup"],
    [JSON.stringify({ ...good, cards: { "lbo-1": { box: 9, due: "x", seen: 0, wrong: 0 } } }), "card 'lbo-1' needs box 1-5"],
    [JSON.stringify({ ...good, reviews: { "2026-12-07": { done: 2, right: 5 } } }), "right ≤ done"],
    [JSON.stringify({ ...good, notes: { a: { date: "2026-12-07", title: "t", text: "x", tags: "lbo" } } }), "note 'a'"],
    [JSON.stringify({ ...good, schema: 99 }), "newer version of the app"],
  ];
  for (const [text, message] of cases) {
    assert.throws(() => Progress.readBackup(text), (e) => e.message.includes(message), message);
  }
  assert.equal(storage.items["finance-progress"], saved); // nothing changed
});

test("old formats are upgraded on import", () => {
  const migrations = { 0: (d) => ({ ...d, notes: d.notes || {}, schema: 1 }) };
  const upgraded = Progress.upgrade({ schema: 0, cards: {}, reviews: {}, lastBackup: null }, migrations);
  assert.equal(upgraded.schema, 1);
  assert.deepEqual(upgraded.notes, {});
  assert.throws(() => Progress.upgrade({ schema: 0 }, {}), /no upgrade from format 0/);
});

test("unreadable saved data is kept aside and never overwritten", () => {
  const storage = fakeStorage({ "finance-progress": "{broken" });
  Progress._useStorage(storage);
  assert.match(Progress.problem(), /couldn't be read/);
  assert.equal(storage.items["finance-progress-unreadable"], "{broken");
  assert.throws(() => Progress.enrol(["lbo-1"], S.newCard("2026-12-01")), /left untouched/);
  assert.equal(storage.items["finance-progress"], "{broken");
});

test("data from a newer app version is not overwritten by an older one", () => {
  const newer = JSON.stringify({ schema: 2, cards: {}, reviews: {}, notes: {}, lastBackup: null, extra: 1 });
  const storage = fakeStorage({ "finance-progress": newer });
  Progress._useStorage(storage);
  assert.throws(() => Progress.enrol(["lbo-1"], S.newCard("2026-12-01")), /newer version/);
  assert.equal(storage.items["finance-progress"], newer);
});

test("recordAnswer stores the card and counts the day, bonus separately", () => {
  Progress._useStorage(fakeStorage());
  Progress.enrol(["lbo-1", "lbo-2"], S.newCard("2026-12-01"));
  const day = "2026-12-02";
  Progress.recordAnswer("lbo-1", S.answer(Progress.cards()["lbo-1"], true, day), day, { correct: true });
  Progress.recordAnswer("lbo-2", S.answer(Progress.cards()["lbo-2"], false, day), day, { correct: false });
  Progress.recordAnswer("lbo-1", S.answer(Progress.cards()["lbo-1"], true, day, { bonus: true }), day, { correct: true, bonus: true });
  assert.deepEqual(Progress.reviewDay(day), { done: 3, right: 2, bonus: 1 });
  assert.deepEqual(Progress.reviewDay("2026-12-03"), { done: 0, right: 0, bonus: 0 });
  assert.deepEqual(Progress.cards()["lbo-1"], { box: 3, due: "2026-12-09", seen: 2, wrong: 0 });
  assert.deepEqual(Progress.cards()["lbo-2"], { box: 1, due: "2026-12-03", seen: 1, wrong: 1 });
});

test("a backup whose review day has more bonus than done is rejected", () => {
  Progress._useStorage(fakeStorage());
  const bad = { app: "finance-learning", schema: 1, cards: {}, notes: {}, lastBackup: null,
    reviews: { "2026-12-02": { done: 1, right: 1, bonus: 2 } } };
  assert.throws(() => Progress.readBackup(JSON.stringify(bad)), /bonus ≤ done/);
});

test("note keys are short, stable and ignore tracking codes", () => {
  const key = Progress.noteKey("https://www.ft.com/content/834ac613");
  assert.match(key, /^[0-9a-f]{8}$/);
  assert.equal(Progress.noteKey("https://WWW.FT.com/content/834ac613?syn-25a6b1a6=1#x"), key);
  assert.equal(Progress.noteKey("https://www.ft.com/content/834ac613/"), key);
  assert.notEqual(Progress.noteKey("https://www.ft.com/content/834ac614"), key);
  assert.equal(Progress.noteKey("not a url"), Progress.noteKey("not a url"));
});

test("saving, editing and deleting a note", () => {
  Progress._useStorage(fakeStorage());
  const headline = { title: "KKR buys Harbour Foods", link: "https://x.com/a?utm=1", source: "FT" };
  const key = Progress.saveNote(headline, { text: "  Debt paid from cash flows.  ", tags: ["lbo"], date: "2026-12-07", today: "2026-12-07" });
  assert.deepEqual(Progress.notes()[key], {
    date: "2026-12-07", title: "KKR buys Harbour Foods", tags: ["lbo"], text: "Debt paid from cash flows.",
    link: "https://x.com/a?utm=1", source: "FT", written: "2026-12-07",
  });
  Progress.saveNote(headline, { text: "Edited.", tags: ["lbo"], date: "2026-12-07", today: "2026-12-09" });
  assert.equal(Object.keys(Progress.notes()).length, 1);
  assert.equal(Progress.notes()[key].written, "2026-12-09");
  assert.equal(Progress.summary().notes, 1);
  Progress.saveNote(headline, { text: "   ", tags: [], date: "2026-12-07", today: "2026-12-09" }); // empty = delete
  assert.deepEqual(Progress.notes(), {});
  Progress.saveNote(headline, { text: "Again.", tags: [], date: "2026-12-07", today: "2026-12-09" });
  Progress.deleteNote(key);
  assert.deepEqual(Progress.notes(), {});
});

test("days since backup", () => {
  Progress._useStorage(fakeStorage());
  assert.equal(Progress.daysSinceBackup("2026-12-20"), null);
  Progress.markBackedUp("2026-12-01");
  assert.equal(Progress.daysSinceBackup("2026-12-16"), 15);
});
