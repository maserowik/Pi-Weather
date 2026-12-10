/**
 * Pending-update check for the info screen. Read-only: it never installs
 * or pulls anything.
 *
 * - Pi system: counts packages in `apt list --upgradable`. The count takes
 *   about 10-20 s on a Pi Zero 2 W with fresh memory, but minutes in the
 *   afternoon, so it runs at the lowest CPU priority, only when the package
 *   lists or the installed packages have changed, and normally only from
 *   3:30 to 6 AM (right after the 3:02 AM browser restart). The one exception
 *   is the very first count. After a failure it waits for that window rather
 *   than retrying every 10 minutes. The last result is saved, so a server
 *   restart does not trigger a new count.
 * - Weather app: `git fetch` every 6 hours, then counts commits on GitHub
 *   that this copy does not have yet.
 *
 * If a check fails, the last answer is kept and the error is reported.
 */
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const APP_DIR = path.join(__dirname, "..");
const RUNNING_VERSION = require("../package.json").version;
// the UPDATE_* overrides are for tests only; unset on the Pi
const APT_CMD = process.env.UPDATE_APT_CMD || "apt";
const APT_LISTS_DIR = process.env.UPDATE_APT_LISTS_DIR || "/var/lib/apt/lists";
const DPKG_STATUS = process.env.UPDATE_DPKG_STATUS || "/var/lib/dpkg/status";
// touched by the daily apt job each time it refreshes the lists
const APT_UPDATE_STAMP =
  process.env.UPDATE_APT_STAMP || "/var/lib/apt/periodic/update-stamp";
// last count, kept across server restarts (git-ignored)
const STATUS_FILE =
  process.env.UPDATE_STATUS_FILE || path.join(APP_DIR, "update-status.json");
const APT_TIMEOUT_MS = Number(process.env.UPDATE_APT_TIMEOUT_MS) || 3 * 60 * 1000;
// count window: from 3:30 AM (memory is fresh after the 3:02 browser restart) to 6 AM
const WINDOW_START = { h: 3, m: 30 };
const WINDOW_END_H = 6;

const FIRST_CHECK_MS = 2 * 60 * 1000; // leave the Pi alone while it boots
const TICK_MS = 10 * 60 * 1000; // cheap checks: file dates, local git
const FETCH_EVERY_MS = 6 * 60 * 60 * 1000; // GitHub

const state = {
  system: null, // { waiting, security, listsDate, checkedAt, error }
  app: {
    running: RUNNING_VERSION,
    latest: null,
    behind: null,
    fetchedAt: null,
    error: null,
  },
};
let aptStamp = null;
let lastFetch = 0;
let busy = false;

function run(cmd, args, opts) {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      {
        timeout: 60000,
        maxBuffer: 4 * 1024 * 1024,
        env: {
          ...process.env,
          LANG: "C",
          LC_ALL: "C",
          GIT_TERMINAL_PROMPT: "0",
          GIT_SSH_COMMAND: "ssh -o BatchMode=yes -o ConnectTimeout=20",
        },
        ...opts,
      },
      (err, stdout, stderr) =>
        err ? reject(new Error(errorText(err, stderr, opts))) : resolve(String(stdout))
    );
  });
}

/**
 * A short, true reason for a failed command. apt always prints a "no stable
 * CLI interface" notice on stderr; that line is never the reason.
 */
function errorText(err, stderr, opts) {
  if (err.killed) {
    const mins = Math.round(((opts && opts.timeout) || 60000) / 60000);
    return `took over ${mins} min (Pi busy)`;
  }
  const line = String(stderr || "")
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !/apt does not have a stable CLI interface/i.test(l));
  return line || String(err.message).trim().split("\n")[0];
}

/** Local time inside the 3:30-6 AM count window. */
function inWindow(d) {
  const mins = d.getHours() * 60 + d.getMinutes();
  return mins >= WINDOW_START.h * 60 + WINDOW_START.m && d.getHours() < WINDOW_END_H;
}

/** The next 3:30 AM after d (today's, if it is still before then). */
function nextWindow(d) {
  const n = new Date(d);
  n.setHours(WINDOW_START.h, WINDOW_START.m, 0, 0);
  if (n <= d) n.setDate(n.getDate() + 1);
  return n;
}

/** After a failure: the next tick if it is still inside the window, else the next window. */
function retryTime(now) {
  const soon = new Date(now.getTime() + TICK_MS);
  return inWindow(now) && inWindow(soon) ? soon : nextWindow(now);
}

function loadStatus() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATUS_FILE, "utf8"));
    if (saved && saved.system) state.system = saved.system;
    if (saved && saved.aptStamp) aptStamp = saved.aptStamp;
  } catch (e) {
    /* first run: nothing saved yet */
  }
}

function saveStatus() {
  try {
    const tmp = STATUS_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify({ aptStamp, system: state.system }));
    fs.renameSync(tmp, STATUS_FILE);
  } catch (e) {
    /* best effort; the info screen still works from memory */
  }
}

/**
 * key: newest change of the apt lists or the installed packages (a change
 * means re-count). checkedDate: when the lists were last refreshed, by the
 * daily job (update-stamp) or by hand (list file dates), whichever is newer.
 */
function readAptStamp() {
  let listsDate = 0;
  try {
    for (const name of fs.readdirSync(APT_LISTS_DIR)) {
      const st = fs.statSync(path.join(APT_LISTS_DIR, name));
      if (st.isFile() && st.mtimeMs > listsDate) listsDate = st.mtimeMs;
    }
  } catch (e) {
    return null;
  }
  let newest = listsDate;
  try {
    newest = Math.max(newest, fs.statSync(DPKG_STATUS).mtimeMs);
  } catch (e) {
    /* keep lists date only */
  }
  let checkedDate = listsDate;
  try {
    checkedDate = Math.max(checkedDate, fs.statSync(APT_UPDATE_STAMP).mtimeMs);
  } catch (e) {
    /* no daily job stamp yet */
  }
  return { key: String(newest), checkedDate };
}

function isoOrNull(ms) {
  return ms ? new Date(ms).toISOString() : null;
}

/** e.g. "pkg/trixie-security 1.2 arm64 [upgradable from: 1.1]" */
function parseUpgradable(text) {
  const lines = text
    .split("\n")
    .filter((l) => l.includes("[upgradable from:"));
  const security = lines.filter((l) => /^[^ ]+\/[^ ]*-security/.test(l));
  return { waiting: lines.length, security: security.length };
}

async function checkSystem(now = new Date()) {
  const stamp = readAptStamp();
  if (!stamp) {
    state.system = { ...(state.system || {}), error: "apt not found" };
    return;
  }
  if (stamp.key === aptStamp) {
    // nothing to re-count, but a refresh with no new lists still moves the date
    state.system = { ...state.system, listsDate: isoOrNull(stamp.checkedDate), nextCount: null };
    return;
  }
  // something changed: count now only in the 3:30-6 AM window, or if there has
  // never been a count and never a failure; otherwise wait for the window
  const s = state.system || {};
  const hasCount = s.waiting !== undefined;
  if (!inWindow(now) && (hasCount || s.failedAt)) {
    state.system = { ...s, nextCount: nextWindow(now).toISOString() };
    return;
  }
  try {
    const out = await run(
      "nice",
      ["-n", "19", APT_CMD, "list", "--upgradable"],
      { timeout: APT_TIMEOUT_MS }
    );
    state.system = {
      ...parseUpgradable(out),
      listsDate: isoOrNull(stamp.checkedDate),
      checkedAt: new Date().toISOString(),
      error: null,
      failedAt: null,
      nextCount: null,
    };
    aptStamp = stamp.key;
  } catch (e) {
    state.system = {
      ...s,
      error: e.message,
      failedAt: now.toISOString(),
      nextCount: retryTime(now).toISOString(),
    };
  }
  saveStatus();
}

async function checkApp() {
  const git = (args, opts) => run("git", ["-C", APP_DIR, ...args], opts);
  try {
    if (Date.now() - lastFetch >= FETCH_EVERY_MS) {
      lastFetch = Date.now();
      await git(["fetch", "--quiet", "origin"]);
      state.app.fetchedAt = new Date().toISOString();
    }
    const behind = parseInt(
      await git(["rev-list", "--count", "HEAD..@{u}"]),
      10
    );
    let latest = null;
    try {
      latest = JSON.parse(await git(["show", "@{u}:package.json"])).version;
    } catch (e) {
      /* version unknown; the commit count still works */
    }
    state.app = { ...state.app, behind, latest, error: null };
  } catch (e) {
    state.app = { ...state.app, error: e.message };
  }
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    await checkApp();
    await checkSystem();
  } finally {
    busy = false;
  }
}

function start() {
  loadStatus();
  setTimeout(() => {
    tick();
    setInterval(tick, TICK_MS);
  }, FIRST_CHECK_MS);
}

function getStatus() {
  return state;
}

module.exports = {
  start,
  getStatus,
  parseUpgradable,
  // for tests
  _test: { checkSystem, loadStatus, inWindow, nextWindow, errorText, state },
};
