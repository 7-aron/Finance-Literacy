// Service worker: makes the app open offline with the last data it saw.
//
// - On install, saves the app shell and all current data (one cache per release).
// - The page and data/*.json: network first, so online you always get the latest;
//   if the network fails or is slow, the saved copy is used. Fresh copies are saved.
// - App files (versioned by ?v= or in the file name): saved copy first.
// - Other sites (the articles) are never touched.
//
// __VERSION__ is replaced with the commit id at publish time, so every release
// gets a fresh, complete cache and older ones are deleted.
"use strict";

const VERSION = "__VERSION__";
const CACHE = `finance-${VERSION}`;
const NETWORK_TIMEOUT_MS = 4000;

const PRECACHE = [
  "./",
  `style.css?v=${VERSION}`,
  `app.js?v=${VERSION}`,
  `learn.js?v=${VERSION}`,
  `archive.js?v=${VERSION}`,
  `scheduler.js?v=${VERSION}`,
  `progress.js?v=${VERSION}`,
  `backup.js?v=${VERSION}`,
  `review.js?v=${VERSION}`,
  `notes.js?v=${VERSION}`,
  `stats.js?v=${VERSION}`,
  `more.js?v=${VERSION}`,
  `markets.js?v=${VERSION}`,
  "vendor/chart-4.6.1.umd.min.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "icons/icon.svg",
  "data/latest.json",
  "data/markets.json",
  "data/concepts.json",
  "data/index.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // One by one, so a single missing file doesn't stop the rest being saved.
    await Promise.all(PRECACHE.map((url) =>
      cache.add(new Request(url, { cache: "reload" })).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith("finance-") && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));
}

// Network first; on failure or a slow network, the saved copy. Successful responses are saved.
// "no-cache" makes the browser check with the server instead of reusing its own HTTP
// cache (GitHub Pages allows 10 minutes), so online you really do get the latest.
async function networkFirst(request, cacheKey) {
  const cache = await caches.open(CACHE);
  const network = fetch(request.url, { cache: "no-cache", credentials: "same-origin" }).then((response) => {
    if (response.ok) cache.put(cacheKey, response.clone());
    return response;
  });
  try {
    return await Promise.race([network, timeout(NETWORK_TIMEOUT_MS)]);
  } catch {
    const saved = await cache.match(cacheKey);
    if (saved) {
      network.catch(() => null); // let a slow download finish and update the cache
      return saved;
    }
    return network; // nothing saved: wait for the network after all
  }
}

// Saved copy first; otherwise fetch and save.
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, "./")); // every page is the one app page
  } else if (url.pathname.includes("/data/")) {
    // Saved under the plain URL, so it matches whatever cache settings the page used.
    event.respondWith(networkFirst(request, url.origin + url.pathname));
  } else {
    event.respondWith(cacheFirst(request));
  }
});
