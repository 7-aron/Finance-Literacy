// Tests for site/scheduler.js with fixed dates. Run:  node --test "tests/js/*.test.js"
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../../site/scheduler.js");

const TODAY = "2026-12-07";
const card = (box, due, seen = 0, wrong = 0) => ({ box, due, seen, wrong });

// ---------- new cards ----------

test("a new card starts in box 1, due the next day", () => {
  assert.deepEqual(S.newCard("2026-12-31"), card(1, "2027-01-01"));
});

// ---------- right ----------

test("right moves up one box, with that box's interval from today", () => {
  const expected = { 1: [2, "2026-12-10"], 2: [3, "2026-12-14"], 3: [4, "2026-12-21"], 4: [5, "2027-01-06"] };
  for (const [box, [nextBox, due]] of Object.entries(expected)) {
    assert.deepEqual(S.answer(card(Number(box), TODAY, 2, 1), true, TODAY), card(nextBox, due, 3, 1), `box ${box}`);
  }
});

test("right in box 5 stays in box 5, back in 30 days", () => {
  assert.deepEqual(S.answer(card(5, TODAY, 9, 2), true, TODAY), card(5, "2027-01-06", 10, 2));
});

test("a full climb from new to mastered", () => {
  let c = S.newCard("2026-12-01");                       // due 12-02
  const days = ["2026-12-02", "2026-12-05", "2026-12-12", "2026-12-26"];
  for (const day of days) {
    assert.equal(c.due, day);
    c = S.answer(c, true, day);
  }
  assert.deepEqual(c, card(5, "2027-01-25", 4, 0));     // 26 Dec + 30 days
});

// ---------- wrong ----------

test("wrong drops back to box 1, due tomorrow, and counts the miss", () => {
  for (const box of [1, 2, 3, 4, 5]) {
    assert.deepEqual(S.answer(card(box, TODAY, 5, 1), false, TODAY), card(1, "2026-12-08", 6, 2), `box ${box}`);
  }
});

// ---------- overdue ----------

test("overdue cards are due, oldest first", () => {
  const cards = {
    "a-1": card(3, "2026-12-07"),
    "b-1": card(2, "2026-11-20"),   // 17 days overdue
    "c-1": card(1, "2026-12-01"),
    "d-1": card(4, "2026-12-08"),   // tomorrow: not due
  };
  assert.deepEqual(S.dailyQueue(cards, TODAY), ["b-1", "c-1", "a-1"]);
});

test("an overdue card isn't punished: right answers count from today", () => {
  assert.deepEqual(S.answer(card(3, "2026-11-01"), true, TODAY), card(4, "2026-12-21", 1, 0));
});

test("same due date: weaker box first, then id, so the order never jumps around", () => {
  const cards = { "z-1": card(1, TODAY), "a-2": card(3, TODAY), "a-1": card(3, TODAY) };
  assert.deepEqual(S.dailyQueue(cards, TODAY), ["z-1", "a-1", "a-2"]);
});

// ---------- the daily cap ----------

test("at most 10 a day; the rest wait, oldest first", () => {
  const cards = {};
  for (let i = 0; i < 15; i++) cards[`q-${String(i).padStart(2, "0")}`] = card(1, S.addDays("2026-11-20", i));
  const queue = S.dailyQueue(cards, TODAY);
  assert.equal(queue.length, 10);
  assert.deepEqual(queue.slice(0, 2), ["q-00", "q-01"]);
  assert.ok(!queue.includes("q-14"));
});

test("the cap counts answers already given today", () => {
  const cards = {};
  for (let i = 0; i < 15; i++) cards[`q-${i}`] = card(1, TODAY);
  assert.equal(S.dailyQueue(cards, TODAY, { doneToday: 6 }).length, 4);
  assert.equal(S.dailyQueue(cards, TODAY, { doneToday: 12 }).length, 0);
});

test("nothing due means an empty queue", () => {
  assert.deepEqual(S.dailyQueue({ "a-1": card(2, "2026-12-09") }, TODAY), []);
  assert.deepEqual(S.dailyQueue({}, TODAY), []);
});

// ---------- news bonus ----------

const QBC = {
  lbo: ["lbo-1", "lbo-2", "lbo-3"],
  ebitda: ["ebitda-1", "ebitda-2", "ebitda-3"],
  dcf: ["dcf-1", "dcf-2", "dcf-3"],            // never opened: not studied
};

test("a studied concept in the news adds one of its questions, even if not due", () => {
  const cards = { "lbo-1": card(3, "2026-12-20"), "lbo-2": card(2, "2026-12-09"), "lbo-3": card(4, "2026-12-30") };
  assert.deepEqual(S.dailyQueue(cards, TODAY), []);
  assert.deepEqual(S.newsBonus(cards, { taggedConcepts: ["lbo"], questionsByConcept: QBC }), ["lbo-2"]); // soonest due
});

test("no bonus for concepts you haven't studied or that aren't in the news", () => {
  const cards = { "lbo-1": card(3, "2026-12-20") };
  assert.deepEqual(S.newsBonus(cards, { taggedConcepts: ["dcf"], questionsByConcept: QBC }), []);
  assert.deepEqual(S.newsBonus(cards, { taggedConcepts: [], questionsByConcept: QBC }), []);
});

test("the bonus skips questions already in today's queue", () => {
  const cards = { "lbo-1": card(1, TODAY), "lbo-2": card(3, "2026-12-20") };
  const queue = S.dailyQueue(cards, TODAY);
  assert.deepEqual(queue, ["lbo-1"]);
  assert.deepEqual(S.newsBonus(cards, { taggedConcepts: ["lbo"], questionsByConcept: QBC, queue }), ["lbo-2"]);
  assert.deepEqual(S.newsBonus({ "lbo-1": card(1, TODAY) }, { taggedConcepts: ["lbo"], questionsByConcept: QBC, queue }), []);
});

test("one bonus per tagged concept, at most 3, once a day", () => {
  const cards = {};
  for (const id of ["lbo-1", "ebitda-1", "a-1", "b-1", "c-1"]) cards[id] = card(2, "2026-12-20");
  const qbc = { ...QBC, a: ["a-1"], b: ["b-1"], c: ["c-1"] };
  const tagged = ["lbo", "lbo", "ebitda", "a", "b", "c"];
  assert.deepEqual(S.newsBonus(cards, { taggedConcepts: tagged, questionsByConcept: qbc }), ["lbo-1", "ebitda-1", "a-1"]);
  assert.deepEqual(S.newsBonus(cards, { taggedConcepts: tagged, questionsByConcept: qbc, bonusDoneToday: true }), []);
});

test("a right bonus answer moves the card up", () => {
  assert.deepEqual(S.answer(card(2, "2026-12-09"), true, TODAY, { bonus: true }), card(3, "2026-12-14", 1, 0));
});

test("a wrong bonus answer never moves the card down", () => {
  assert.deepEqual(S.answer(card(4, "2026-12-20", 3, 0), false, TODAY, { bonus: true }), card(4, "2026-12-20", 4, 1));
});

test("questionsByConcept reads concepts.json", () => {
  const concepts = { lbo: { id: "lbo", questions: [{ id: "lbo-1" }, { id: "lbo-2" }] }, x: { id: "x" } };
  assert.deepEqual(S.questionsByConcept(concepts), { lbo: ["lbo-1", "lbo-2"], x: [] });
});
