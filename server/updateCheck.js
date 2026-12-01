/**
 * Pending-update check for the info screen. Read-only: it never installs
 * or pulls anything.
 *
 * - Pi system: counts packages in `apt list --upgradable`. The count takes
 *   about 20 s on a Pi Zero 2 W, so it runs at the lowest CPU priority and
 *   only when the package lists or the installed packages have changed.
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
const APT_LISTS_DIR = "/var/lib/apt/lists";
const DPKG_STATUS = "/var/lib/dpkg/status";
// touched by the daily apt job each time it refreshes the lists
const APT_UPDATE_STAMP = "/var/lib/apt/periodic/update-stamp";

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
        err
          ? reject(new Error(String(stderr || err.message).trim().split("\n")[0]))
          : resolve(String(stdout))
    );
  });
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

async function checkSystem() {
  const stamp = readAptStamp();
  if (!stamp) {
    state.system = { ...(state.system || {}), error: "apt not found" };
    return;
  }
  if (stamp.key === aptStamp) {
    // nothing to re-count, but a refresh with no new lists still moves the date
    state.system = { ...state.system, listsDate: isoOrNull(stamp.checkedDate) };
    return;
  }
  try {
    const out = await run(
      "nice",
      ["-n", "19", "apt", "list", "--upgradable"],
      { timeout: 180000 }
    );
    state.system = {
      ...parseUpgradable(out),
      listsDate: isoOrNull(stamp.checkedDate),
      checkedAt: new Date().toISOString(),
      error: null,
    };
    aptStamp = stamp.key;
  } catch (e) {
    state.system = { ...(state.system || {}), error: e.message };
  }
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
  setTimeout(() => {
    tick();
    setInterval(tick, TICK_MS);
  }, FIRST_CHECK_MS);
}

function getStatus() {
  return state;
}

module.exports = { start, getStatus, parseUpgradable };
