// Tests for site/stats.js with fixed dates. Run:  node --test "tests/js/*.test.js"
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Stats = require("../../site/stats.js");

const TODAY = "2026-12-16"; // a Wednesday
const data = (over = {}) => ({ schema: 1, cards: {}, reviews: {}, notes: {}, lastBackup: null, ...over });
const days = (...list) => Object.fromEntries(list.map((d) => [d, { done: 5, right: 4 }]));

// ---------- streak ----------

test("streak counts back from today", () => {
  assert.equal(Stats.streak(data({ reviews: days("2026-12-14", "2026-12-15", "2026-12-16") }), TODAY), 3);
});

test("streak is still alive before today's review", () => {
  assert.equal(Stats.streak(data({ reviews: days("2026-12-14", "2026-12-15") }), TODAY), 2);
});

test("a missed day ends the streak", () => {
  assert.equal(Stats.streak(data({ reviews: days("2026-12-12", "2026-12-13", "2026-12-15") }), TODAY), 1);
  assert.equal(Stats.streak(data({ reviews: days("2026-12-13", "2026-12-14") }), TODAY), 0);
  assert.equal(Stats.streak(data(), TODAY), 0);
});

test("a day with zero answers doesn't count", () => {
  assert.equal(Stats.streak(data({ reviews: { ...days("2026-12-15"), "2026-12-16": { done: 0, right: 0 } } }), TODAY), 1);
});

test("best streak", () => {
  const reviews = days("2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-10", "2026-12-15", "2026-12-16");
  assert.equal(Stats.bestStreak(data({ reviews })), 4);
  assert.equal(Stats.bestStreak(data()), 0);
});

// ---------- weeks ----------

test("reviews per week: 8 Monday-to-Sunday weeks, oldest first", () => {
  const reviews = { "2026-12-14": { done: 9, right: 7 }, "2026-12-13": { done: 4, right: 4 }, "2026-12-07": { done: 2, right: 1 },
    "2026-10-01": { done: 50, right: 50 } }; // too old: outside the 8 weeks
  const weeks = Stats.weeks(data({ reviews }), TODAY);
  assert.equal(weeks.length, 8);
  assert.deepEqual(weeks[7], { start: "2026-12-14", done: 9, right: 7 });   // this week (Mon 14 Dec)
  assert.deepEqual(weeks[6], { start: "2026-12-07", done: 6, right: 5 });   // Sun 13 Dec belongs to last week
  assert.equal(weeks[0].start, "2026-10-26");
  assert.equal(weeks.reduce((s, w) => s + w.done, 0), 15);
});

// ---------- concepts ----------

const QBC = { lbo: ["lbo-1", "lbo-2", "lbo-3"], ebitda: ["ebitda-1", "ebitda-2"], dcf: ["dcf-1"] };
const card = (box) => ({ box, due: TODAY, seen: 1, wrong: 0 });

test("a concept's level is its weakest question's box", () => {
  const cards = { "lbo-1": card(5), "lbo-2": card(2), "lbo-3": card(4), "ebitda-1": card(5), "ebitda-2": card(5) };
  assert.deepEqual(Stats.conceptLevels(cards, QBC), {
    lbo: { box: 2, mastered: false },
    ebitda: { box: 5, mastered: true },
  });
});

test("mastered needs every question in box 5", () => {
  const cards = { "lbo-1": card(5), "lbo-2": card(5) }; // lbo-3 never enrolled
  assert.deepEqual(Stats.conceptLevels(cards, QBC).lbo, { box: 5, mastered: false });
});

test("summary", () => {
  const s = Stats.summary(data({
    cards: { "ebitda-1": card(5), "ebitda-2": card(5), "lbo-1": card(1) },
    reviews: { "2026-12-15": { done: 10, right: 7 }, "2026-12-16": { done: 10, right: 9 } },
  }), TODAY, QBC);
  assert.equal(s.streak, 2);
  assert.equal(s.answers, 20);
  assert.equal(s.accuracy, 80);
  assert.deepEqual(s.boxes, { 1: 1, 2: 0, 3: 0, 4: 0, 5: 2 });
  assert.equal(s.studied, 2);
  assert.equal(s.mastered, 1);
  assert.equal(Stats.summary(data(), TODAY, QBC).accuracy, null);
});

// ---------- backup reminder (the session 15 done-when) ----------

test("reminder appears when the last backup is 15 days old, not 14", () => {
  assert.deepEqual(Stats.backupReminder(data({ lastBackup: "2026-12-01" }), TODAY), { days: 15, never: false });
  assert.equal(Stats.backupReminder(data({ lastBackup: "2026-12-02" }), TODAY), null);
  assert.equal(Stats.backupReminder(data({ lastBackup: TODAY }), TODAY), null);
});

test("never backed up: counted from the first review or note", () => {
  assert.equal(Stats.backupReminder(data(), TODAY), null); // nothing to lose yet
  assert.deepEqual(Stats.backupReminder(data({ reviews: days("2026-12-01") }), TODAY), { days: 15, never: true });
  assert.equal(Stats.backupReminder(data({ reviews: days("2026-12-02") }), TODAY), null);
  const notes = { a: { date: "2026-11-20", written: "2026-11-25", title: "t", tags: [], text: "x" } };
  assert.deepEqual(Stats.backupReminder(data({ notes }), TODAY), { days: 21, never: true });
});
