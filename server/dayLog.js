/**
 * One small record per day, kept for 14 days, for the weekly summary.
 *
 * - Every 10 minutes it samples what the app already has, with no extra
 *   calls: home's temperature (low/high so far), the worst AQI, the NWS alerts
 *   in force, and whether the Pi started that day.
 * - Scheduled weather calls and app starts are counted as they happen, and
 *   each sample adds the new emails from msmtp's log. The Pi's log is kept in
 *   memory, so counting a whole day from it at midnight missed everything
 *   before a reboot.
 * - Just after midnight it closes the day, with the packages installed from
 *   the update log.
 * - Saved in weather-history.json (private, git-ignored) after every sample,
 *   so a reboot loses 10 minutes of counts at most. A day when the Pi was off at
 *   midnight is closed when the app next starts.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const weatherCache = require("./weatherCache");
const airQuality = require("./airQuality");

const APP_DIR = path.join(__dirname, "..");
// the overrides are for tests only; unset on the Pi
const FILE = process.env.DAYLOG_FILE || path.join(APP_DIR, "weather-history.json");
const JOURNALCTL = process.env.HEALTH_JOURNALCTL_CMD || "journalctl";
const UU_LOG = process.env.HEALTH_UU_LOG || "/var/log/unattended-upgrades/unattended-upgrades.log";
const TICK_MS = Number(process.env.DAYLOG_TICK_MS) || 10 * 60 * 1000;
const KEEP_DAYS = 14;

let state = null; // { current: {...}, days: [...] }
let busy = false;
let recovered = false;
const early = []; // counted before recover() ran
const PROCESS_START = Date.now() - process.uptime() * 1000;

function log(...args) {
  console.log("[days]", ...args);
}

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function fresh(date) {
  return { date, lowC: null, highC: null, aqiMax: null, aqiCategory: null, alerts: [], boots: [], problemEmails: 0 };
}

function load() {
  if (state) return state;
  try {
    state = JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch (e) {
    state = {};
  }
  if (!Array.isArray(state.days)) state.days = [];
  if (!state.current || !state.current.date) state.current = fresh(dayKey(new Date()));
  const [y, m, d] = state.current.date.split("-").map(Number);
  const midnight = new Date(y, m - 1, d).getTime();
  if (!state.tallies) state.tallies = {}; // date -> counts; none before 3.31.3
  if (!state.countedTo) state.countedTo = midnight; // ms: app log counted up to here
  if (!state.mailTo) state.mailTo = midnight / 1000; // s: last email counted
  return state;
}

function save() {
  if (recovered) state.countedTo = Date.now();
  try {
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  } catch (e) {
    log(`could not save ${path.basename(FILE)}: ${e.message}`);
  }
}

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 30000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) =>
      resolve(err && !stdout ? null : String(stdout || ""))
    );
  });
}

const lower = (a, b) => (a === null || a === undefined ? b : b === null || b === undefined ? a : Math.min(a, b));
const higher = (a, b) => (a === null || a === undefined ? b : b === null || b === undefined ? a : Math.max(a, b));

/** The counts for one day, made when first needed */
function tally(date) {
  const st = load();
  if (!st.tallies[date]) st.tallies[date] = { api: { current: 0, hourly: 0, daily: 0 }, appStarts: 0, emails: null };
  return st.tallies[date];
}

/** Count scheduled weather calls (kinds) or an app start, on the day it happened */
function count(event) {
  if (!recovered) {
    early.push(event); // not saved yet, so recover() never counts it twice
    return;
  }
  const t = tally(dayKey(new Date(event.at)));
  if (event.start) t.appStarts += 1;
  (event.calls || []).forEach((k) => { if (k in t.api) t.api[k] += 1; });
}

/** Log lines after a time (seconds), as { at, text }; null if not readable */
async function readLog(which, after) {
  const out = await run(JOURNALCTL, [...which, "--since", `@${Math.floor(after)}`, "-o", "short-unix", "--no-pager", "-q"]);
  if (out === null) return null;
  return out
    .split("\n")
    .map((l) => ({ at: parseFloat(l), text: l }))
    .filter((l) => l.at > after);
}

/**
 * Once per start: count what the app did between its last save and this start.
 * After an app restart the log still has it. After a reboot it is gone, which
 * is at most the last 10 minutes. The first start of 3.31.3 has no save yet and
 * counts the whole day so far.
 */
async function recover() {
  if (recovered) return;
  const st = load();
  const lines = await readLog(["-u", "pi-weather"], st.countedTo / 1000);
  recovered = true;
  (lines || []).forEach((l) => {
    const at = l.at * 1000;
    if (at >= PROCESS_START) return; // this run counts its own
    const m = l.text.match(/tick done \(([a-z, ]+)\)/);
    if (m) count({ at, calls: m[1].split(",").map((k) => k.trim()) });
    const s = l.text.match(/scheduled (current|hourly|daily) fetch skipped: .*budget/i);
    if (s) tally(dayKey(new Date(at))).api[s[1]] -= 1;
    if (/has started on port/.test(l.text)) count({ at, start: true });
  });
  early.splice(0).forEach(count);
}

/** Add the emails sent or failed since the last look, from msmtp's log */
async function countEmails(today) {
  const st = load();
  const lines = await readLog(["-t", "msmtp"], st.mailTo);
  if (lines === null) return;
  [st.current.date, today].forEach((d) => {
    const t = tally(d);
    if (!t.emails) t.emails = { ok: 0, failed: 0 };
  });
  lines.forEach((l) => {
    if (!/\bexitcode=/.test(l.text)) return;
    const t = tally(dayKey(new Date(l.at * 1000)));
    if (!t.emails) t.emails = { ok: 0, failed: 0 };
    t.emails[/exitcode=EX_OK\b/.test(l.text) ? "ok" : "failed"] += 1;
    st.mailTo = Math.max(st.mailTo, l.at);
  });
}

/** Close a day: its counts, and the packages from the update log */
function finalize(cur) {
  const { api, appStarts, emails } = tally(cur.date);
  let updates = null;
  try {
    updates = fs
      .readFileSync(UU_LOG, "utf8")
      .split("\n")
      .filter((l) => l.startsWith(cur.date) && /Packages that will be upgraded:/.test(l))
      .map((l) => l.replace(/.*Packages that will be upgraded:\s*/, "").trim())
      .filter(Boolean);
  } catch (e) {
    updates = null;
  }
  return {
    date: cur.date,
    lowC: cur.lowC,
    highC: cur.highC,
    aqiMax: cur.aqiMax,
    aqiCategory: cur.aqiCategory,
    alerts: cur.alerts,
    rebooted: cur.boots.length > 0,
    appStarts,
    api,
    emails,
    updates,
    problemEmails: cur.problemEmails,
  };
}

async function sample(now = new Date()) {
  if (busy) return;
  busy = true;
  try {
    const st = load();
    const today = dayKey(now);
    await recover();
    await countEmails(today);
    if (st.current.date !== today) {
      const done = finalize(st.current);
      st.days = st.days.filter((d) => d.date !== done.date).concat(done).slice(-KEEP_DAYS);
      log(
        `day ${done.date} closed: ${done.lowC === null ? "no temperatures" : `low ${done.lowC} °C, high ${done.highC} °C`}, ` +
          `${done.api ? done.api.current + done.api.hourly + done.api.daily : "?"} scheduled calls, ` +
          `${done.emails ? `${done.emails.ok} emails sent, ${done.emails.failed} failed` : "emails ?"}`
      );
      st.current = fresh(today);
      Object.keys(st.tallies).forEach((d) => { if (d !== today) delete st.tallies[d]; });
    }
    const cur = st.current;
    const trend = await weatherCache.homeTrend().catch(() => null);
    if (trend) {
      cur.lowC = lower(lower(cur.lowC, trend.todayLowC), trend.latestC);
      cur.highC = higher(higher(cur.highC, trend.todayHighC), trend.latestC);
    }
    const aq = airQuality.getStatus();
    const r = aq && aq.reading;
    if (r && typeof r.aqi === "number" && (cur.aqiMax === null || r.aqi > cur.aqiMax)) {
      cur.aqiMax = r.aqi;
      cur.aqiCategory = r.category || null;
    }
    weatherCache.activeAlertNames().forEach((a) => {
      if (a.event && !cur.alerts.includes(a.event)) cur.alerts.push(a.event);
    });
    const bootAt = new Date(now.getTime() - os.uptime() * 1000);
    if (dayKey(bootAt) === today) {
      const b = bootAt.toISOString().slice(0, 16);
      if (!cur.boots.includes(b)) cur.boots.push(b);
    }
    save();
  } catch (e) {
    log(`sample failed: ${e.message}`);
  } finally {
    busy = false;
  }
}

/** Count one problem email for today */
function countProblemEmail() {
  const st = load();
  st.current.problemEmails += 1;
  save();
}

/** The closed days before today, newest last (up to n) */
function recent(n = 7) {
  return load().days.slice(-n);
}

function start() {
  load();
  count({ at: Date.now(), start: true });
  weatherCache.setCallListener((calls) => count({ at: Date.now(), calls }));
  setTimeout(() => sample(), 20 * 1000);
  setInterval(() => sample(), TICK_MS);
}

module.exports = { start, sample, recent, countProblemEmail, _test: { count, load } };
