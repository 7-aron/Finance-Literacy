// Backup screen (#backup): export, import and delete your progress.
// All reading and writing goes through Progress (progress.js). Session 15 moves
// this screen into the More tab (done: it is reached from More).
"use strict";

let backupMessage = null; // { kind: "ok" | "error", text, undo? } shown after an action
let pendingImport = null; // a checked backup waiting for "Replace"

function isInstalledApp() {
  return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
}

function fullDate(iso) {
  return iso ? new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Never";
}

function factsList(s) {
  const row = (label, value) => [el("dt", {}, label), el("dd", {}, value)];
  return el("dl", { class: "facts" },
    ...row("Quiz cards", `${s.cards}${s.mastered ? ` (${s.mastered} mastered)` : ""}`),
    ...row("Days reviewed", s.reviewDays ? `${s.reviewDays} (${s.reviewsDone} answers)` : "None yet"),
    ...row("Notes", String(s.notes)),
    ...row("Last backup", fullDate(s.lastBackup)),
  );
}

async function exportBackup() {
  const today = todayInLondon();
  const name = `finance-progress-${today}.json`;
  const json = Progress.backupJson(today);
  const file = new File([json], name, { type: "application/json" });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name }); // iPhone: "Save to Files"
    } else {
      const link = el("a", { href: URL.createObjectURL(file), download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
    Progress.markBackedUp(today);
    backupMessage = { kind: "ok", text: `Saved ${name}. Keep it somewhere safe, such as iCloud Drive or Google Drive.` };
  } catch (error) {
    if (error.name === "AbortError") return; // closed the share sheet: nothing saved
    backupMessage = { kind: "error", text: `Export failed: ${error.message}` };
  }
  renderBackup();
}

async function chooseImport(input) {
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    pendingImport = Progress.readBackup(await file.text());
    pendingImport.fileName = file.name;
    backupMessage = null;
  } catch (error) {
    pendingImport = null;
    backupMessage = { kind: "error", text: error.message };
  }
  renderBackup();
}

function importPreview() {
  const { summary, exportedAt, fileName } = pendingImport;
  const current = Progress.summary();
  const made = exportedAt ? new Date(exportedAt).toLocaleString("en-GB",
    { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "unknown date";
  const replace = el("button", { type: "button", class: "button primary" }, "Replace my progress");
  const cancel = el("button", { type: "button", class: "button" }, "Cancel");
  replace.addEventListener("click", () => {
    try {
      Progress.restore(pendingImport.data);
      backupMessage = { kind: "ok", text: "Progress restored from the backup.", undo: true };
    } catch (error) {
      backupMessage = { kind: "error", text: `Import failed, nothing changed: ${error.message}` };
    }
    pendingImport = null;
    renderBackup();
  });
  cancel.addEventListener("click", () => { pendingImport = null; renderBackup(); });
  return el("section", { class: "panel" },
    el("h3", {}, "Restore this backup?"),
    el("p", { class: "subtle" }, `${fileName}, made ${made}. It contains:`),
    factsList(summary),
    el("p", { class: "warn" },
      `It replaces what's on this phone now: ${current.cards} cards, ${current.reviewDays} days reviewed, ${current.notes} notes.`),
    el("div", { class: "actions" }, replace, cancel),
  );
}

function messageBox() {
  if (!backupMessage) return null;
  const box = el("p", { class: backupMessage.kind === "error" ? "note error" : "note" }, backupMessage.text);
  if (backupMessage.undo && Progress.canUndoImport()) {
    const undo = el("button", { type: "button", class: "button small" }, "Undo import");
    undo.addEventListener("click", () => {
      Progress.undoImport();
      backupMessage = { kind: "ok", text: "Import undone: your previous progress is back." };
      renderBackup();
    });
    box.append(" ", undo);
  }
  return box;
}

function renderBackup() {
  const problem = Progress.problem();
  const exportButton = el("button", { type: "button", class: "button primary" }, "Export backup");
  exportButton.addEventListener("click", exportBackup);
  const fileInput = el("input", { type: "file", accept: ".json,application/json", class: "visually-hidden", id: "import-file" });
  fileInput.addEventListener("change", () => chooseImport(fileInput));
  const importButton = el("label", { class: "button", for: "import-file" }, "Import a backup");
  const deleteButton = el("button", { type: "button", class: "button danger small" }, "Delete all progress on this phone");
  deleteButton.addEventListener("click", () => {
    if (!confirm("Delete all quiz progress, review history and notes on this phone? Backup files you've saved are not affected.")) return;
    Progress.clearAll();
    backupMessage = { kind: "ok", text: "All progress on this phone was deleted." };
    renderBackup();
  });
  const storageLine = el("p", { class: "subtle" }, isInstalledApp()
    ? "You're in the installed app. Its progress is separate from Safari's, so always back up and restore from here."
    : "You're in a browser tab. If you've installed the app, back up and restore from inside the installed app: it keeps its own separate progress.");

  show(
    el("a", { class: "back", href: "#more" }, "‹ More"),
    el("h1", {}, "Backup"),
    el("p", { class: "subtle" }, "Your quiz progress and notes live only on this phone. Export a backup regularly; import one to restore it here or on a new phone."),
    problem ? el("p", { class: "note error" }, problem) : null,
    messageBox(),
    pendingImport ? importPreview() : null,
    el("h2", {}, "On this phone"),
    el("section", { class: "panel" }, factsList(Progress.summary())),
    el("div", { class: "actions" }, exportButton, importButton, fileInput),
    storageLine,
    el("h2", {}, "Start again"),
    deleteButton,
  );
}
