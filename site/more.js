// More tab (#more) and the Progress screen (#progress).
// Stats come from stats.js over Progress.snapshot(); nothing here writes data.
// Uses helpers from app.js (el, show, shortDate, todayInLondon, loadIndex,
// archiveIndex) and loadConcepts/conceptsData from learn.js.
"use strict";

function questionMap() {
  return typeof conceptsData !== "undefined" && conceptsData ? Scheduler.questionsByConcept(conceptsData.concepts) : {};
}

function menuRow(href, title, detail, warn = false) {
  return el("li", {}, el("a", { class: "row", href },
    el("span", { class: "title" }, title),
    detail ? el("span", { class: warn ? "detail warn" : "detail" }, detail) : null,
    el("span", { class: "chevron", "aria-hidden": "true" }, "›")));
}

async function renderMore() {
  await Promise.all([loadIndex(), loadLessonsIfAvailable()]);
  if (!stillOn("more", undefined)) return;
  const today = todayInLondon();
  const data = Progress.snapshot();
  const s = Stats.summary(data, today, questionMap());
  const reminder = Stats.backupReminder(data, today);
  const days = archiveIndex?.days.length || 0;
  const notes = Object.keys(data.notes).length;
  const backupDetail = data.lastBackup ? `Last ${shortDate(data.lastBackup)}` : "Never backed up";
  show(
    el("h1", {}, "More"),
    el("ul", { class: "lessons menu" },
      menuRow("#archive", "Archive", days ? `${days} day${days === 1 ? "" : "s"}` : ""),
      menuRow("#notes", "Notes", `${notes} note${notes === 1 ? "" : "s"}`),
      menuRow("#progress", "Progress", s.streak ? `${s.streak}-day streak` : `${s.mastered} mastered`),
      menuRow("#backup", "Backup", backupDetail, Boolean(reminder))),
  );
}

// ---------- Progress ----------

function bars(rows, max) {
  return el("ul", { class: "bars" }, ...rows.map(({ label, value, note }) => el("li", {},
    el("span", { class: "bar-label" }, label),
    el("span", { class: "bar-track" }, el("span", { class: "bar", style: `width: ${max ? (value / max) * 100 : 0}%` })),
    el("span", { class: "bar-value" }, note ?? String(value)))));
}

function bigNumber(value, label, sub) {
  return el("div", { class: "stat" },
    el("span", { class: "stat-value" }, value),
    el("span", { class: "stat-label" }, label),
    sub ? el("span", { class: "stat-sub" }, sub) : null);
}

async function renderProgress() {
  await loadLessonsIfAvailable();
  if (!stillOn("progress", undefined)) return;
  const s = Stats.summary(Progress.snapshot(), todayInLondon(), questionMap());
  const back = el("a", { class: "back", href: "#more" }, "‹ More");
  if (!s.answers && !Object.values(s.boxes).some(Boolean)) {
    return show(back, el("h1", {}, "Progress"), el("div", { class: "empty" },
      el("p", {}, "Nothing yet. Open lessons to add their questions, then do your daily review.")));
  }
  const weekMax = Math.max(...s.weeks.map((w) => w.done));
  const boxMax = Math.max(...Object.values(s.boxes));
  const boxNames = { 1: "New / missed", 2: "Sticking", 3: "Familiar", 4: "Solid", 5: "Mastered" };
  const studied = Object.entries(s.levels)
    .map(([id, level]) => ({ id, level, title: conceptsData?.concepts[id]?.title || id }))
    .sort((a, b) => a.level.box - b.level.box || a.title.localeCompare(b.title));

  show(
    back,
    el("h1", {}, "Progress"),
    el("div", { class: "stats" },
      bigNumber(String(s.streak), s.streak === 1 ? "day streak" : "day streak", s.bestStreak ? `best ${s.bestStreak}` : null),
      bigNumber(`${s.mastered}/${s.studied}`, "concepts mastered", "all questions in box 5"),
      bigNumber(String(s.answers), "answers", s.accuracy != null ? `${s.accuracy}% right` : null)),
    el("h2", {}, "Reviews per week"),
    bars(s.weeks.map((w) => ({ label: shortDate(w.start).replace(/^\w+ /, ""), value: w.done })), weekMax),
    el("h2", {}, "Questions by box"),
    bars([1, 2, 3, 4, 5].map((b) => ({ label: `${b} · ${boxNames[b]}`, value: s.boxes[b] })), boxMax),
    studied.length ? el("h2", {}, "Concepts, weakest first") : null,
    studied.length ? el("ul", { class: "lessons" }, ...studied.map(({ id, level, title }) => el("li", {},
      el("a", { class: "row", href: `#learn/${id}` },
        el("span", { class: "title" }, title),
        boxBadge(level),
        el("span", { class: "chevron", "aria-hidden": "true" }, "›"))))) : null,
  );
}

// "Box 3" / "Mastered" badge, also used on the Learn list.
function boxBadge(level) {
  return el("span", { class: `tag box box-${level.box}`, title: "Your weakest question on this concept" },
    level.mastered ? "Mastered" : `Box ${level.box}`);
}
