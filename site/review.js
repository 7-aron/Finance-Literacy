// Review screen (#review): today's quiz, one question at a time, then a summary.
// Rules come from scheduler.js; every answer is saved at once through
// progress.js, so closing the app mid-review loses nothing. Uses helpers from
// app.js (el, show, todayInLondon, shortDate, tagsFor, latest, loadLatest,
// loadIndex) and loadConcepts/conceptsData from learn.js.
"use strict";

let reviewSession = null; // { date, items, index, results }

// ---------- what's due ----------

function questionIndex() {
  const index = {};
  for (const concept of Object.values(conceptsData?.concepts || {})) {
    for (const q of concept.questions || []) index[q.id] = { question: q, conceptId: concept.id, conceptTitle: concept.title };
  }
  return index;
}

// Today's review: due questions (oldest first, capped) then news bonuses.
// Cards whose question no longer exists in the lessons are skipped.
function reviewPlan(today) {
  const index = questionIndex();
  const cards = Object.fromEntries(Object.entries(Progress.cards()).filter(([id]) => index[id]));
  const day = Progress.reviewDay(today);
  const due = Scheduler.dailyQueue(cards, today, { doneToday: day.done - day.bonus });
  const tagged = latest ? latest.headlines.flatMap((h, i) => tagsFor(latest.date, i, h)) : [];
  const bonus = Scheduler.newsBonus(cards, {
    taggedConcepts: tagged,
    questionsByConcept: Scheduler.questionsByConcept(conceptsData.concepts),
    queue: due,
    bonusDoneToday: day.bonus > 0,
  });
  const item = (id, isBonus) => ({ id, bonus: isBonus, ...index[id], order: shuffledOrder(index[id].question) });
  return { cards, items: [...due.map((id) => item(id, false)), ...bonus.map((id) => item(id, true))] };
}

// Choice options in a fresh random order each time, so you learn the answer, not its position.
function shuffledOrder(question) {
  const order = (question.options || []).map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// The next date anything is due after today, and how many then.
function nextReview(cards, today) {
  const later = Object.values(cards).map((c) => c.due).filter((d) => d > today).sort();
  return later.length ? { date: later[0], count: later.filter((d) => d === later[0]).length } : null;
}

// ---------- answering ----------

function answerCurrent(correct, chosen = null) {
  const session = reviewSession;
  const item = session.items[session.index];
  const today = session.date;
  const before = Progress.cards()[item.id];
  const after = Scheduler.answer(before, correct, today, { bonus: item.bonus });
  try {
    Progress.recordAnswer(item.id, after, today, { correct, bonus: item.bonus });
  } catch (error) {
    return renderError(error, "Couldn't save your answer");
  }
  item.result = { correct, chosen, before: before.box, after: after.box, due: after.due };
  session.results.push(item);
  updateReviewBadge();
  renderReviewScreen();
}

function nextQuestion() {
  reviewSession.index += 1;
  window.scrollTo(0, 0);
  renderReviewScreen();
}

// ---------- screens ----------

function questionScreen(item) {
  const { question } = item;
  const total = reviewSession.items.length;
  const position = reviewSession.index + 1;
  const done = item.result;
  const parts = [];

  if (question.type === "choice") {
    const buttons = item.order.map((i) => {
      let state = "";
      if (done) {
        if (i === question.answer) state = " correct";
        else if (i === done.chosen) state = " wrong";
      }
      const button = el("button", { type: "button", class: `option${state}`, ...(done ? { disabled: "" } : {}) },
        question.options[i]);
      if (!done) button.addEventListener("click", () => answerCurrent(i === question.answer, i));
      return button;
    });
    parts.push(el("div", { class: "options" }, ...buttons));
  } else if (!item.revealed) {
    const reveal = el("button", { type: "button", class: "button primary wide" }, "Show answer");
    reveal.addEventListener("click", () => { item.revealed = true; renderReviewScreen(); });
    parts.push(el("p", { class: "subtle" }, "Think of your answer first."), reveal);
  } else {
    parts.push(el("div", { class: "panel answer" }, el("p", { class: "kicker" }, "Answer"), el("p", {}, question.answer)));
    if (!done) {
      const yes = el("button", { type: "button", class: "button primary" }, "I got it");
      const no = el("button", { type: "button", class: "button" }, "I didn't");
      yes.addEventListener("click", () => answerCurrent(true));
      no.addEventListener("click", () => answerCurrent(false));
      parts.push(el("p", { class: "subtle" }, "Be honest: did your answer cover this?"), el("div", { class: "actions" }, yes, no));
    }
  }

  if (done) {
    const verdict = done.correct ? "Right" : "Not quite";
    const move = done.after > done.before ? `up to box ${done.after}`
      : done.after < done.before ? "back to box 1" : `stays in box ${done.after}`;
    parts.push(el("p", { class: `verdict ${done.correct ? "up" : "down"}` }, `${verdict} · ${move}`));
    if (question.why) parts.push(el("p", { class: "why" }, question.why));
    const next = el("button", { type: "button", class: "button primary wide" },
      position === total ? "See summary" : "Next question");
    next.addEventListener("click", nextQuestion);
    parts.push(next);
  }

  show(
    el("div", { class: "review-top" },
      el("span", {}, `Question ${position} of ${total}`),
      item.bonus ? el("span", { class: "tag draft" }, "From today's news") : null),
    el("div", { class: "progress-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(total),
      "aria-valuenow": String(position - 1) },
      el("span", { style: `width: ${((position - 1) / total) * 100}%` })),
    el("p", { class: "kicker" }, item.conceptTitle),
    el("h1", { class: "question" }, question.q),
    ...parts,
  );
}

function summaryScreen() {
  const results = reviewSession.results;
  const day = Progress.reviewDay(reviewSession.date); // the whole day, even across reloads
  const up = results.filter((r) => r.result.after > r.result.before);
  const missed = results.filter((r) => !r.result.correct);
  const next = nextReview(Progress.cards(), reviewSession.date);
  const list = (items, label) => items.length ? [
    el("h2", {}, `${label} · ${items.length}`),
    el("ul", { class: "lessons" }, ...items.map((r) => el("li", {},
      el("span", { class: "row" },
        el("span", { class: "title" }, r.question.q),
        el("span", { class: "tag" }, `box ${r.result.after}`))))),
  ] : [];
  const done = el("a", { class: "button primary wide", href: "#today" }, "Done");
  show(
    el("h1", {}, "Review done"),
    el("p", { class: "score" }, `${day.right} of ${day.done} right today`),
    next ? el("p", { class: "subtle" }, `Next review: ${shortDate(next.date)} (${next.count} question${next.count === 1 ? "" : "s"})`) : null,
    ...list(up, "Moved up"),
    ...list(missed, "Missed"),
    done,
  );
}

function nothingDueScreen(plan) {
  const enrolled = Object.keys(plan.cards).length;
  if (!enrolled) {
    return show(el("h1", {}, "Review"), el("div", { class: "empty" },
      el("p", {}, "No questions yet. Each lesson adds its 3 questions the first time you open it."),
      el("a", { class: "button primary", href: "#learn" }, "Go to Learn")));
  }
  const day = Progress.reviewDay(todayInLondon());
  const next = nextReview(plan.cards, todayInLondon());
  show(
    el("h1", {}, "Review"),
    el("div", { class: "empty" },
      el("p", { class: "score" }, "All done for today"),
      day.done ? el("p", {}, `${day.right} of ${day.done} right today.`) : null,
      next ? el("p", { class: "subtle" }, `Next review: ${shortDate(next.date)} (${next.count} question${next.count === 1 ? "" : "s"}).`) : null,
      el("p", { class: "subtle" }, `${enrolled} questions in your quiz.`)),
  );
}

function renderReviewScreen() {
  const s = reviewSession;
  if (s && s.index < s.items.length) return questionScreen(s.items[s.index]);
  if (s && s.results.length) return summaryScreen();
  return nothingDueScreen(reviewPlan(todayInLondon()));
}

async function renderReview() {
  try {
    await loadConcepts();
  } catch (error) {
    return renderError(error, "Couldn't load the questions");
  }
  await loadIndex();
  try { latest = latest || await loadLatest(); } catch { /* bonus needs today's news; skip it offline */ }
  if (!stillOn("review", undefined)) return;
  const today = todayInLondon();
  // A new session when there is none, or a new day has started since.
  if (!reviewSession || reviewSession.date !== today || (reviewSession.index >= reviewSession.items.length && !reviewSession.results.length)) {
    const plan = reviewPlan(today);
    reviewSession = plan.items.length ? { date: today, items: plan.items, index: 0, results: [] } : null;
  }
  renderReviewScreen();
}

// Questions waiting today, for the Today card and the tab badge: { count, bonus }.
function reviewCount() {
  const s = reviewSession;
  const items = s && s.date === todayInLondon() && s.index < s.items.length
    ? s.items.slice(s.index).filter((i) => !i.result) : reviewPlan(todayInLondon()).items; // answered ones don't count
  return { count: items.length, bonus: items.filter((i) => i.bonus).length };
}
