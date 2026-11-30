// Progress statistics and the backup reminder. Pure functions over a copy of
// your progress (Progress.snapshot()); nothing here reads or writes storage.
// Dates are "YYYY-MM-DD". Tested in tests/js/stats.test.js.
"use strict";

const Stats = (() => {
  const REMIND_AFTER_DAYS = 14;
  const WEEKS = 8;

  const addDays = (iso, n) => {
    const d = new Date(iso + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
  const mondayOf = (iso) => addDays(iso, -((new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7));

  // Days with at least one answer.
  const reviewDays = (data) => new Set(Object.entries(data.reviews).filter(([, r]) => r.done > 0).map(([d]) => d));

  // Consecutive review days ending today, or yesterday if today isn't done yet.
  function streak(data, today) {
    const days = reviewDays(data);
    let day = days.has(today) ? today : addDays(today, -1);
    let count = 0;
    while (days.has(day)) {
      count += 1;
      day = addDays(day, -1);
    }
    return count;
  }

  function bestStreak(data) {
    const sorted = [...reviewDays(data)].sort();
    let best = 0;
    let run = 0;
    sorted.forEach((day, i) => {
      run = i > 0 && daysBetween(sorted[i - 1], day) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
    });
    return best;
  }

  // The last WEEKS weeks (Monday to Sunday), oldest first: { start, done, right }.
  function weeks(data, today) {
    const thisWeek = mondayOf(today);
    return Array.from({ length: WEEKS }, (_, i) => {
      const start = addDays(thisWeek, -7 * (WEEKS - 1 - i));
      const end = addDays(start, 6);
      const inWeek = Object.entries(data.reviews).filter(([d]) => d >= start && d <= end).map(([, r]) => r);
      return { start, done: inWeek.reduce((s, r) => s + r.done, 0), right: inWeek.reduce((s, r) => s + r.right, 0) };
    });
  }

  // Each studied concept's level = its weakest question's box (so it never
  // overstates); mastered = every one of its questions is in box 5.
  function conceptLevels(cards, questionsByConcept) {
    const levels = {};
    for (const [concept, ids] of Object.entries(questionsByConcept)) {
      const boxes = ids.filter((id) => cards[id]).map((id) => cards[id].box);
      if (!boxes.length) continue;
      levels[concept] = { box: Math.min(...boxes), mastered: boxes.length === ids.length && boxes.every((b) => b === 5) };
    }
    return levels;
  }

  function summary(data, today, questionsByConcept) {
    const answers = Object.values(data.reviews).reduce((s, r) => s + r.done, 0);
    const right = Object.values(data.reviews).reduce((s, r) => s + r.right, 0);
    const boxes = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const card of Object.values(data.cards)) boxes[card.box] += 1;
    const levels = conceptLevels(data.cards, questionsByConcept);
    return {
      streak: streak(data, today),
      bestStreak: bestStreak(data),
      answers,
      accuracy: answers ? Math.round((right / answers) * 100) : null,
      weeks: weeks(data, today),
      boxes,
      levels,
      studied: Object.keys(levels).length,
      mastered: Object.values(levels).filter((l) => l.mastered).length,
    };
  }

  // The Today banner: null, or { days, never } when the last backup is more than
  // REMIND_AFTER_DAYS old. Never backed up: counted from your first review or
  // note, so there's no reminder before there is anything to lose.
  function backupReminder(data, today) {
    let since = data.lastBackup;
    const never = !since;
    if (never) {
      const starts = [...reviewDays(data), ...Object.values(data.notes).map((n) => n.written || n.date)].sort();
      since = starts[0];
    }
    if (!since) return null;
    const days = daysBetween(since, today);
    return days > REMIND_AFTER_DAYS ? { days, never } : null;
  }

  return { REMIND_AFTER_DAYS, streak, bestStreak, weeks, conceptLevels, summary, backupReminder };
})();

if (typeof module !== "undefined") module.exports = Stats;
