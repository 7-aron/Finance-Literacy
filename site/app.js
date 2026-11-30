// Finance Learning app: plain JavaScript, no frameworks.
// Screens are chosen by the URL hash (#today, #markets, #learn, #archive).
// Feed text is always inserted with textContent, never as HTML.
"use strict";

const TILES = ["ftse100", "sp500", "gbpusd"];
const DECIMALS = { gbpusd: 4 };
const view = document.getElementById("view");
let latest = null;

// ---------- small helpers ----------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    if (child != null) node.append(child);
  }
  return node;
}

function number(value, decimals) {
  return value.toLocaleString("en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function longDate(isoDate) {
  return new Date(isoDate + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Europe/London",
  });
}

function shortDate(isoDate) {
  return new Date(isoDate + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London",
  });
}

function timeAgo(isoTime) {
  const minutes = Math.round((Date.now() - new Date(isoTime)) / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)}m ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)}h ago`;
  return new Date(isoTime).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
}

function todayInLondon() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" }); // YYYY-MM-DD
}

// Replace the screen's content, skipping optional parts that are null.
function show(...children) {
  view.replaceChildren(...children.filter((child) => child != null));
}

// ---------- data ----------

async function loadJson(path) {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const loadLatest = () => loadJson("data/latest.json");

// The archive index (dates, current tags, "seen in the news" counts) is built at
// publish time by scripts/build_index.py. It is optional: screens work without it.
let archiveIndex = null;
async function loadIndex() {
  try {
    archiveIndex = archiveIndex || await loadJson("data/index.json");
  } catch {
    archiveIndex = null;
  }
  return archiveIndex;
}

// Tags for one headline: re-computed from the current lessons when the index has
// that day, otherwise the tags saved with the headline. Only written lessons show.
function tagsFor(date, i, headline) {
  const day = archiveIndex?.days.find((d) => d.date === date);
  const ids = day ? (day.tags[String(i)] || []) : (headline.tags || []);
  const lessons = typeof conceptsData === "undefined" ? null : conceptsData; // learn.js may be missing
  return ids.filter((id) => lessons?.concepts[id]);
}

// Lesson titles for tags. Optional: Today still shows headlines if learn.js isn't loaded
// (e.g. a cached older index.html straight after an update).
function loadLessonsIfAvailable() {
  return typeof loadConcepts === "function" ? loadConcepts().catch(() => null) : null;
}

// ---------- Today ----------

function tile(id, snap) {
  const decimals = DECIMALS[id] ?? 2;
  const change = snap.change ?? 0;
  const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
  const arrow = { up: "▲", down: "▼", flat: "■" }[direction];
  const pct = snap.change_pct != null ? `${number(Math.abs(snap.change_pct), 2)}%` : "";
  return el("div", { class: "tile" },
    el("div", { class: "name" }, snap.name),
    el("div", { class: "value" }, number(snap.value, decimals)),
    el("div", { class: `change ${direction}`, "aria-label": `${direction} ${pct}` }, `${arrow} ${pct}`),
  );
}

function clockTime(isoTime) {
  return new Date(isoTime).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
}

// The tag chips sit outside the headline's link: tapping a tag opens the lesson,
// tapping the headline opens the article.
function headlineItem(h, tagIds, archived, date) {
  const when = archived ? clockTime(h.time) : timeAgo(h.time);
  return el("li", {},
    el("a", { class: "headline", href: h.link, target: "_blank", rel: "noopener" },
      el("span", { class: "title" }, h.title),
      el("span", { class: "meta" }, el("span", { class: "source" }, h.source), ` · ${when}`),
    ),
    tagIds.length
      ? el("div", { class: "tags" }, ...tagIds.map((id) =>
          el("a", { class: "chip small", href: `#learn/${id}` }, conceptsData.concepts[id].title)))
      : null,
    // notes.js: the Note button, or a marker when you've written one (optional on a stale page)
    typeof noteArea === "function" && typeof Progress !== "undefined" ? noteArea(h, tagIds, date) : null,
  );
}

// One day's feed: used by Today and by archived days.
function renderDay(data, { archived = false } = {}) {
  const tiles = TILES.filter((id) => data.markets?.[id]).map((id) => tile(id, data.markets[id]));
  const closeDate = data.markets?.[TILES[0]]?.date;
  const stale = !archived && data.date !== todayInLondon();
  const offline = !archived && !navigator.onLine;
  const items = data.headlines.map((h, i) => headlineItem(h, tagsFor(data.date, i, h), archived, data.date));
  const note = offline
    ? `You're offline: showing the data saved on ${shortDate(data.date)}. Articles need a connection.`
    : stale ? `Showing the latest data, from ${shortDate(data.date)}. Today's update hasn't arrived yet.` : null;

  show(
    archived ? el("a", { class: "back", href: "#archive" }, "‹ Archive") : null,
    el("h1", {}, longDate(data.date)),
    el("p", { class: "subtle" }, closeDate ? `Market closes from ${shortDate(closeDate)}` : ""),
    note ? el("p", { class: "note" }, note) : null,
    archived ? null : backupBanner(),
    archived ? null : reviewDueCard(),
    tiles.length ? el("div", { class: "tiles" }, ...tiles) : null,
    el("h2", {}, `Headlines · ${data.headlines.length}`),
    el("ul", { class: "headlines" }, ...items),
  );
}

// "Review: N due" at the top of Today; nothing when there's nothing to do.
// Optional: needs review.js and the lessons, which a stale cached page may lack.
function reviewDueCard() {
  let waiting;
  try {
    if (typeof reviewCount !== "function" || typeof conceptsData === "undefined" || !conceptsData) return null;
    waiting = reviewCount();
  } catch {
    return null;
  }
  const { count, bonus } = waiting;
  if (!count) return null;
  const due = count - bonus;
  const title = due ? `Review: ${due} due` : `Review: ${bonus} from today's news`;
  const detail = due && bonus ? `+ ${bonus} from today's news · one question at a time ›` : "A few minutes, one question at a time ›";
  return el("a", { class: "review-card", href: "#review" },
    el("span", { class: "title" }, title),
    el("span", { class: "detail" }, detail));
}

// A quiet banner when the last backup is more than 14 days old (stats.js decides).
function backupBanner() {
  if (typeof Stats === "undefined" || typeof Progress === "undefined") return null;
  const reminder = Stats.backupReminder(Progress.snapshot(), todayInLondon());
  if (!reminder) return null;
  const text = reminder.never
    ? `You haven't backed up your progress yet (${reminder.days} days of it).`
    : `Last backup ${reminder.days} days ago.`;
  return el("a", { class: "note backup-banner", href: "#backup" }, `${text} Back up now ›`);
}

// The due count on the Review tab.
function updateReviewBadge() {
  const badge = document.querySelector('.tabs [data-tab="review"] .badge');
  if (!badge) return;
  let count = 0;
  try {
    if (typeof reviewCount === "function" && typeof conceptsData !== "undefined" && conceptsData) count = reviewCount().count;
  } catch { /* leave it empty */ }
  badge.textContent = count ? String(count) : "";
  badge.hidden = !count;
}

// Notes need lesson titles for their tag chips.
async function renderNotesScreen(tag) {
  await loadLessonsIfAvailable();
  if (stillOn("notes", tag)) renderNotes(tag ? decodeURIComponent(tag) : null);
}

async function renderToday() {
  try {
    latest = latest || await loadLatest();
  } catch (error) {
    return renderError(error);
  }
  await Promise.all([loadIndex(), loadLessonsIfAvailable()]); // both optional
  if (stillOn("today", undefined)) renderDay(latest);
  updateReviewBadge();
}

// ---------- errors ----------

function renderError(error, title = "Couldn't load today's data") {
  show(el("div", { class: "empty" },
    el("h1", {}, title),
    el("p", {}, "Check your connection, then reopen the app."),
    el("p", { class: "subtle" }, String(error.message || error)),
  ));
}

// ---------- routing ----------

const SCREENS = ["today", "markets", "learn", "review", "more", "archive", "notes", "progress", "backup"];
// Screens reached from More keep the More tab highlighted.
const TAB_OF = { archive: "more", notes: "more", progress: "more", backup: "more" };

// The hash is "#screen" or "#screen/param", e.g. "#learn/ebitda".
function currentScreen() {
  const [hashName, param] = location.hash.slice(1).split("/");
  return { name: SCREENS.includes(hashName) ? hashName : "today", param };
}

// After loading data, a screen draws only if the user hasn't moved on meanwhile.
function stillOn(name, param) {
  const now = currentScreen();
  return now.name === name && now.param === param;
}

async function route() {
  const { name, param } = currentScreen();
  const tab = TAB_OF[name] || name;
  for (const link of document.querySelectorAll(".tabs a")) {
    if (link.dataset.tab === tab) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  window.scrollTo(0, 0);
  renderedDay = todayInLondon();

  const screens = {
    today: () => renderToday(),
    markets: () => renderMarkets(), // markets.js
    learn: () => renderLearn(param), // learn.js
    archive: () => renderArchive(param), // archive.js
    backup: () => renderBackup(), // backup.js
    review: () => renderReview(), // review.js
    notes: () => renderNotesScreen(param), // notes.js
    more: () => renderMore(), // more.js
    progress: () => renderProgress(), // more.js
  };
  try {
    await screens[name]();
    updateReviewBadge();
  } catch (error) {
    // Usually a stale cached file from before an update (e.g. a script not loaded yet).
    renderUpdated(error);
  }
}

function renderUpdated(error) {
  const button = el("button", { type: "button", class: "reload" }, "Reload");
  button.addEventListener("click", () => location.reload());
  show(el("div", { class: "empty" },
    el("h1", {}, "The app was just updated"),
    el("p", {}, "Reload to get the new version."),
    button,
    el("p", { class: "subtle" }, String(error.message || error)),
  ));
}

window.addEventListener("hashchange", route);

// A phone can keep the app suspended overnight. Coming back on a new day, drop
// the day-old data held in memory and redraw (fetching today's headlines).
let renderedDay = null;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !renderedDay || renderedDay === todayInLondon()) return;
  latest = null;
  archiveIndex = null;
  route();
});
route();

// Offline support (sw.js). Registration failing just means no offline mode.
if ("serviceWorker" in navigator) {
  // updateViaCache "none": always ask the server for sw.js, so a new release is found at once.
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => null);
}
