// Quiz scheduling rules (Leitner boxes). Pure functions: no storage, no DOM.
// progress.js stores the cards; this file only decides what happens to them.
//
// Box  Comes back after
//  1   1 day     new or just missed
//  2   3 days    starting to stick
//  3   7 days    familiar
//  4   14 days   solid
//  5   30 days   mastered; stays at 30 days while you keep getting it right
//
// Right: up one box (box 5 stays 5). Wrong: back to box 1. The next due date is
// counted from the day you answer, so an overdue card isn't punished.
// Dates are "YYYY-MM-DD" strings. Tested in tests/js/scheduler.test.js.
"use strict";

const Scheduler = (() => {
  const INTERVALS = { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30 };
  const DAILY_CAP = 10;
  const MAX_BONUS = 3;

  function addDays(isoDate, days) {
    const d = new Date(isoDate + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  // Rule 1: a question enters box 1 when its lesson is first opened.
  function newCard(today) {
    return { box: 1, due: addDays(today, INTERVALS[1]), seen: 0, wrong: 0 };
  }

  // The card after one answer. A bonus answer only moves a card up, never down.
  function answer(card, correct, today, { bonus = false } = {}) {
    const next = { ...card, seen: card.seen + 1, wrong: card.wrong + (correct ? 0 : 1) };
    if (correct) {
      next.box = Math.min(card.box + 1, 5);
      next.due = addDays(today, INTERVALS[next.box]);
    } else if (!bonus) {
      next.box = 1;
      next.due = addDays(today, INTERVALS[1]);
    } // wrong bonus answer: box and due date unchanged
    return next;
  }

  // Oldest due first; ties: lower box first (weaker), then id, so the order is stable.
  function byDue([idA, a], [idB, b]) {
    return a.due.localeCompare(b.due) || a.box - b.box || idA.localeCompare(idB);
  }

  // Rules 2 and 4: everything due (including overdue), oldest first, at most
  // DAILY_CAP a day. doneToday = due questions already answered today.
  function dailyQueue(cards, today, { doneToday = 0, cap = DAILY_CAP } = {}) {
    return Object.entries(cards)
      .filter(([, c]) => c.due <= today)
      .sort(byDue)
      .slice(0, Math.max(0, cap - doneToday))
      .map(([id]) => id);
  }

  // Rule 3: for each studied concept in today's headlines, one of its questions
  // even if not due (the one closest to being forgotten that isn't already in
  // the queue). Only if no bonus was answered today yet; at most MAX_BONUS.
  function newsBonus(cards, { taggedConcepts = [], questionsByConcept = {}, queue = [], bonusDoneToday = false,
    max = MAX_BONUS } = {}) {
    if (bonusDoneToday) return [];
    const taken = new Set(queue);
    const bonus = [];
    for (const concept of new Set(taggedConcepts)) {
      if (bonus.length >= max) break;
      const pick = (questionsByConcept[concept] || [])
        .filter((id) => cards[id] && !taken.has(id)) // studied = its card exists
        .map((id) => [id, cards[id]])
        .sort(byDue)[0];
      if (pick) {
        bonus.push(pick[0]);
        taken.add(pick[0]);
      }
    }
    return bonus;
  }

  // { concept id: [question ids] } from concepts.json's "concepts".
  function questionsByConcept(concepts) {
    return Object.fromEntries(Object.values(concepts).map((c) => [c.id, (c.questions || []).map((q) => q.id)]));
  }

  return { INTERVALS, DAILY_CAP, MAX_BONUS, addDays, newCard, answer, dailyQueue, newsBonus, questionsByConcept };
})();

if (typeof module !== "undefined") module.exports = Scheduler;
