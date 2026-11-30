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

async function loadLatest() {
  const response = await fetch("data/latest.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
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

function headlineItem(h) {
  return el("li", {},
    el("a", { href: h.link, target: "_blank", rel: "noopener" },
      el("span", { class: "title" }, h.title),
      el("span", { class: "meta" }, el("span", { class: "source" }, h.source), ` · ${timeAgo(h.time)}`),
    ),
  );
}

function renderToday(data) {
  const tiles = TILES.filter((id) => data.markets?.[id]).map((id) => tile(id, data.markets[id]));
  const closeDate = data.markets?.[TILES[0]]?.date;
  const stale = data.date !== todayInLondon();

  show(
    el("h1", {}, longDate(data.date)),
    el("p", { class: "subtle" }, closeDate ? `Market closes from ${shortDate(closeDate)}` : ""),
    stale ? el("p", { class: "note" }, `Showing the latest data, from ${shortDate(data.date)}. Today's update hasn't arrived yet.`) : null,
    tiles.length ? el("div", { class: "tiles" }, ...tiles) : null,
    el("h2", {}, `Headlines · ${data.headlines.length}`),
    el("ul", { class: "headlines" }, ...data.headlines.map(headlineItem)),
  );
}

// ---------- placeholder screens ----------

const PLACEHOLDERS = {
  archive: ["Archive", "Every past day's feed, browsable by date, is on the way. The data is already being saved."],
};

function renderPlaceholder(name) {
  const [title, text] = PLACEHOLDERS[name];
  show(el("div", { class: "empty" }, el("h1", {}, title), el("p", {}, text)));
}

function renderError(error, title = "Couldn't load today's data") {
  show(el("div", { class: "empty" },
    el("h1", {}, title),
    el("p", {}, "Check your connection, then reopen the app."),
    el("p", { class: "subtle" }, String(error.message || error)),
  ));
}

// ---------- routing ----------

const SCREENS = ["today", "markets", "learn", "archive"];

// The hash is "#screen" or "#screen/param", e.g. "#learn/ebitda".
async function route() {
  const [hashName, param] = location.hash.slice(1).split("/");
  const name = SCREENS.includes(hashName) ? hashName : "today";
  for (const link of document.querySelectorAll(".tabs a")) {
    if (link.dataset.tab === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  window.scrollTo(0, 0);

  try {
    if (name === "markets") return renderMarkets(); // markets.js
    if (name === "learn") return renderLearn(param); // learn.js
    if (name !== "today") return renderPlaceholder(name);
  } catch (error) {
    // Usually a stale cached file from before an update (e.g. a script not loaded yet).
    return renderUpdated(error);
  }
  try {
    latest = latest || await loadLatest();
    renderToday(latest);
  } catch (error) {
    renderError(error);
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
route();
