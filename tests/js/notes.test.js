// Tests for the Notes list's search and filter (site/notes.js). Run:  node --test "tests/js/*.test.js"
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { filterNotes } = require("../../site/notes.js");

const NOTES = {
  a: { date: "2026-12-01", written: "2026-12-01", title: "KKR agrees buyout of Harbour Foods", tags: ["lbo", "private-equity"], text: "Debt repaid from cash flows.", source: "FT" },
  b: { date: "2026-12-03", written: "2026-12-03", title: "Bank of England holds rates", tags: ["interest-rates"], text: "Split vote: watch services inflation.", source: "BBC" },
  c: { date: "2026-12-02", written: "2026-12-05", title: "Gilt yields jump", tags: ["bond-yields", "interest-rates"], text: "Markets now expect fewer cuts.", source: "Bloomberg" },
};
const keys = (list) => list.map((n) => n.key);

test("newest written first", () => {
  assert.deepEqual(keys(filterNotes(NOTES)), ["c", "b", "a"]);
});

test("filter by concept tag (the LBO filter shows every LBO story)", () => {
  assert.deepEqual(keys(filterNotes(NOTES, { tag: "lbo" })), ["a"]);
  assert.deepEqual(keys(filterNotes(NOTES, { tag: "interest-rates" })), ["c", "b"]);
  assert.deepEqual(keys(filterNotes(NOTES, { tag: "dcf" })), []);
});

test("search matches title, note text and source, any case, all words", () => {
  assert.deepEqual(keys(filterNotes(NOTES, { query: "INFLATION" })), ["b"]);
  assert.deepEqual(keys(filterNotes(NOTES, { query: "gilt" })), ["c"]);
  assert.deepEqual(keys(filterNotes(NOTES, { query: "bloomberg" })), ["c"]);
  assert.deepEqual(keys(filterNotes(NOTES, { query: "cash debt" })), ["a"]);
  assert.deepEqual(keys(filterNotes(NOTES, { query: "cash gilt" })), []);
  assert.deepEqual(keys(filterNotes(NOTES, { query: "   " })), ["c", "b", "a"]);
});

test("search and tag together", () => {
  assert.deepEqual(keys(filterNotes(NOTES, { query: "cuts", tag: "interest-rates" })), ["c"]);
});
