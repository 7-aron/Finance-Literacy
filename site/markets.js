// Markets screen: one chart per series with a shared 1M / 6M / 1Y switch.
// Uses helpers from app.js (el, show, number). Chart.js is loaded only when
// this screen is first opened. The x axis is linear (milliseconds) with our own
// date labels, so no date-adapter library is needed.
"use strict";

const CHART_JS = "vendor/chart-4.6.1.umd.min.js"; // version is in the file name
const DAY = 86400000;
const RANGES = { "1M": 30, "6M": 182, "1Y": 365 };

// What each chart shows. `lesson` is the concept page it will link to (session 7).
const CHARTS = [
  { id: "ftse100", decimals: 2, axisDecimals: 0, unit: "points", lesson: null,
    about: "The 100 largest companies listed in London. Most earn abroad, so a weaker pound tends to lift it." },
  { id: "sp500", decimals: 2, axisDecimals: 0, unit: "points", lesson: null,
    about: "500 large US companies, weighted by size: the main gauge of the US stock market." },
  { id: "gbpusd", decimals: 4, axisDecimals: 2, unit: "$ per £", prefix: "$", lesson: "currencies",
    about: "How many US dollars one pound buys. Moves with expectations for UK versus US interest rates." },
  { id: "brent", decimals: 2, axisDecimals: 0, unit: "$ per barrel", prefix: "$", lesson: "inflation",
    about: "The global benchmark oil price. Feeds through to petrol prices, energy bills and inflation." },
  { id: "bank_rate", decimals: 2, axisDecimals: 2, unit: "%", suffix: "%", lesson: "interest-rates",
    about: "The Bank of England's main interest rate, set by the MPC about eight times a year." },
];

let marketsData = null;
let charts = [];
let range = readRange();

function readRange() {
  try { return RANGES[localStorage.getItem("range")] ? localStorage.getItem("range") : "6M"; }
  catch { return "6M"; }
}

function saveRange(value) {
  try { localStorage.setItem("range", value); } catch { /* private mode: fine */ }
}

function loadChartJs() {
  if (window.Chart) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = el("script", { src: CHART_JS });
    script.onload = resolve;
    script.onerror = () => reject(new Error("Couldn't load the chart library"));
    document.head.append(script);
  });
}

async function loadMarkets() {
  const response = await fetch("data/markets.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

// ---------- data shaping ----------

const toTime = (isoDate) => Date.parse(isoDate + "T00:00:00Z");

// Points inside the range. For step series (Bank Rate) the rate in force at the
// start of the range is added as a first point, so the line starts at the left edge.
function pointsInRange(entry, days) {
  const all = entry.points.map(([d, v]) => ({ x: toTime(d), y: v }));
  const end = all[all.length - 1].x;
  const start = end - days * DAY;
  const inside = all.filter((p) => p.x >= start);
  if (entry.chart === "step") {
    const before = all.filter((p) => p.x < start).pop();
    if (before) inside.unshift({ x: start, y: before.y });
  }
  return { points: inside, start, end };
}

function formatValue(cfg, value) {
  return `${cfg.prefix ?? ""}${number(value, cfg.decimals)}${cfg.suffix ?? ""}`;
}

function rangeChange(cfg, points) {
  const first = points[0].y;
  const last = points[points.length - 1].y;
  if (cfg.id === "bank_rate") {
    const pp = last - first;
    if (pp === 0) return { delta: 0, text: "No change" };
    return { delta: pp, text: `${pp > 0 ? "+" : "−"}${number(Math.abs(pp), 2)} pp` };
  }
  const pct = Math.round(((last - first) / first) * 1000) / 10; // 1 dp, so a tiny move reads as flat
  return { delta: pct, text: `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${number(Math.abs(pct), 1)}%` };
}

// Tick positions on whole dates: weekly for 1M, monthly for 6M, every two months for 1Y.
function dateTicks(start, end, rangeName) {
  const ticks = [];
  if (rangeName === "1M") {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7)); // next Monday
    for (; d.getTime() <= end; d.setUTCDate(d.getUTCDate() + 7)) ticks.push(d.getTime());
  } else {
    const step = rangeName === "1Y" ? 2 : 1;
    const d = new Date(start);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    for (; d.getTime() <= end; d.setUTCMonth(d.getUTCMonth() + step)) ticks.push(d.getTime());
  }
  return ticks.map((value) => ({ value }));
}

function tickLabel(value, rangeName) {
  const options = { "1M": { day: "numeric", month: "short" }, "6M": { month: "short" },
    "1Y": { month: "short", year: "2-digit" } }[rangeName];
  return new Date(value).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
}

// ---------- rendering ----------

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function drawChart(canvas, cfg, entry, shaped) {
  const accent = cssVar("--accent");
  const muted = cssVar("--muted");
  const line = cssVar("--line");
  return new Chart(canvas, {
    type: "line",
    data: {
      datasets: [{
        data: shaped.points,
        borderColor: accent,
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHoverBackgroundColor: accent,
        // Chart.js "before" = hold the old value until the next point, then jump
        // (its "after" jumps at the start of each segment, which would misdate changes).
        stepped: entry.chart === "step" ? "before" : false,
        tension: 0,
      }],
    },
    options: {
      animation: false,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false,
          callbacks: {
            title: (items) => new Date(items[0].parsed.x).toLocaleDateString("en-GB",
              { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
            label: (item) => `${formatValue(cfg, item.parsed.y)}${cfg.suffix || cfg.prefix ? "" : " " + cfg.unit}`,
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          min: shaped.start,
          max: shaped.end,
          grid: { display: false },
          border: { color: line },
          afterBuildTicks: (scale) => { scale.ticks = dateTicks(shaped.start, shaped.end, range); },
          ticks: { color: muted, maxRotation: 0, autoSkip: true, callback: (v) => tickLabel(v, range) },
        },
        y: {
          position: "right",
          grace: "8%",
          grid: { color: line },
          border: { display: false },
          ticks: { color: muted, maxTicksLimit: 5, callback: (v) => formatValue({ ...cfg, decimals: cfg.axisDecimals }, v) },
        },
      },
    },
  });
}

function chartCard(cfg, entry) {
  const shaped = pointsInRange(entry, RANGES[range]);
  const last = shaped.points[shaped.points.length - 1];
  const change = rangeChange(cfg, shaped.points);
  const direction = change.delta > 0 ? "up" : change.delta < 0 ? "down" : "flat";
  const canvas = el("canvas", { role: "img", "aria-label": `${entry.name} over ${range}` });

  const card = el("section", { class: "chart-card" },
    el("div", { class: "chart-head" },
      el("div", {},
        el("h3", {}, entry.name),
        el("div", { class: "chart-unit" },
          `${cfg.unit} · ${entry.chart === "step" ? "as of" : "close"} ${shortDate(entry.points[entry.points.length - 1][0])}`),
      ),
      el("div", { class: "chart-figures" },
        el("div", { class: "chart-value" }, formatValue(cfg, last.y)),
        el("div", { class: `chart-change ${direction}` }, `${change.text} over ${range}`),
      ),
    ),
    el("div", { class: "chart-box" }, canvas),
    el("p", { class: "chart-about" }, cfg.about),
    // Link to the lesson once it is written (conceptsData comes from learn.js).
    cfg.lesson && conceptsData?.concepts[cfg.lesson]
      ? lessonLink(cfg.lesson, conceptsData.concepts[cfg.lesson].title) : null,
  );
  return { card, draw: () => drawChart(canvas, cfg, entry, shaped) };
}

function rangeSwitch() {
  const group = el("div", { class: "segmented", role: "group", "aria-label": "Chart range" });
  for (const name of Object.keys(RANGES)) {
    const button = el("button", { type: "button", "aria-pressed": String(name === range) }, name);
    button.addEventListener("click", () => {
      if (name === range) return;
      range = name;
      saveRange(name);
      drawMarkets();
    });
    group.append(button);
  }
  return group;
}

function drawMarkets() {
  charts.forEach((c) => c.destroy());
  const cards = CHARTS.filter((cfg) => marketsData.series[cfg.id]?.points?.length)
    .map((cfg) => chartCard(cfg, marketsData.series[cfg.id]));
  show(
    el("h1", {}, "Markets"),
    el("p", { class: "subtle" }, "Daily closing prices"),
    rangeSwitch(),
    ...cards.map((c) => c.card),
  );
  charts = cards.map((c) => c.draw());
}

async function renderMarkets() {
  show(el("h1", {}, "Markets"), el("p", { class: "subtle" }, "Loading charts…"));
  try {
    await loadChartJs();
    marketsData = marketsData || await loadMarkets();
    await loadConcepts().catch(() => null); // lesson links are optional
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    if (location.hash === "#markets") drawMarkets();
  } catch (error) {
    renderError(error, "Couldn't load the charts");
  }
}

// Redraw with the new colours when the phone switches light/dark.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (location.hash === "#markets" && marketsData && window.Chart) drawMarkets();
});
