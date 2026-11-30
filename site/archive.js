// Archive screen: every saved day (#archive), and one day's feed as it was
// (#archive/YYYY-MM-DD). Uses helpers from app.js (el, show, loadJson,
// loadIndex, renderDay, stillOn) and loadConcepts from learn.js.
"use strict";

const archivedDays = {};

function dayRow(day) {
  const tagged = Object.keys(day.tags).length;
  return el("li", {},
    el("a", { class: "row", href: `#archive/${day.date}` },
      el("span", { class: "title" }, shortDate(day.date)),
      el("span", { class: "detail" }, `${day.count} headlines${tagged ? ` · ${tagged} tagged` : ""}`),
      el("span", { class: "chevron", "aria-hidden": "true" }, "›"),
    ));
}

function renderDayList(index) {
  const months = new Map();
  for (const day of index.days) {
    const month = new Date(day.date + "T12:00:00Z").toLocaleDateString("en-GB",
      { month: "long", year: "numeric", timeZone: "UTC" });
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(day);
  }
  const n = index.days.length;
  show(
    el("a", { class: "back", href: "#more" }, "‹ More"),
    el("h1", {}, "Archive"),
    el("p", { class: "subtle" }, n ? `${n} day${n === 1 ? "" : "s"} saved, newest first` : "No days saved yet."),
    ...[...months].flatMap(([month, days]) => [
      el("h2", {}, month),
      el("ul", { class: "lessons days" }, ...days.map(dayRow)),
    ]),
  );
}

async function renderArchive(date) {
  if (!date) {
    const index = await loadIndex();
    if (!stillOn("archive", undefined)) return;
    if (!index) return renderError(new Error("index.json missing"), "Couldn't load the archive");
    return renderDayList(index);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return renderError(new Error(date), "No such day");
  try {
    archivedDays[date] = archivedDays[date] || await loadJson(`data/archive/${date}.json`);
  } catch (error) {
    return renderError(error, "Couldn't load that day");
  }
  await Promise.all([loadIndex(), loadLessonsIfAvailable()]);
  if (stillOn("archive", date)) renderDay(archivedDays[date], { archived: true });
}
