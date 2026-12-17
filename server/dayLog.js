/**
 * One small record per day, kept for 14 days, for the weekly summary.
 *
 * - Every 10 minutes it samples what the app already has, with no extra
 *   calls: home's temperature (low/high so far), the worst AQI, the NWS alerts
 *   in force, and whether the Pi started that day.
 * - Just after midnight it closes the day: one read of that day's log for the
 *   scheduled weather calls and app starts, msmtp's log for emails sent and
 *   failed, and the update log for packages installed.
 * - Saved in weather-history.json (private, git-ignored) after every sample,
 *   so a restart or reboot keeps the day so far. A day when the Pi was off at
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
  return state;
}

function save() {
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

function nextDay(date) {
  const [y, m, d] = date.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d + 1));
}

const lower = (a, b) => (a === null || a === undefined ? b : b === null || b === undefined ? a : Math.min(a, b));
const higher = (a, b) => (a === null || a === undefined ? b : b === null || b === undefined ? a : Math.max(a, b));

/** Close a day: read that day's logs once */
async function finalize(cur) {
  const since = `${cur.date} 00:00:00`;
  const until = `${nextDay(cur.date)} 00:00:00`;
  const [app, mail] = await Promise.all([
    run(JOURNALCTL, ["-u", "pi-weather", "--since", since, "--until", until, "-o", "cat", "--no-pager", "-q"]),
    run(JOURNALCTL, ["-t", "msmtp", "--since", since, "--until", until, "-o", "cat", "--no-pager", "-q"]),
  ]);
  let api = null;
  let appStarts = null;
  if (app !== null) {
    api = { current: 0, hourly: 0, daily: 0 };
    appStarts = 0;
    app.split("\n").forEach((l) => {
      const m = l.match(/tick done \(([a-z, ]+)\)/);
      if (m) m[1].split(",").map((k) => k.trim()).forEach((k) => { if (k in api) api[k] += 1; });
      const s = l.match(/scheduled (current|hourly|daily) fetch skipped: .*budget/i);
      if (s) api[s[1]] = Math.max(0, api[s[1]] - 1);
      if (/has started on port/.test(l)) appStarts += 1;
    });
  }
  let emails = null;
  if (mail !== null) {
    const sends = mail.split("\n").filter((l) => /\bexitcode=/.test(l));
    emails = { ok: sends.filter((l) => /exitcode=EX_OK\b/.test(l)).length, failed: sends.filter((l) => !/exitcode=EX_OK\b/.test(l)).length };
  }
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
    if (st.current.date !== today) {
      const done = await finalize(st.current);
      st.days = st.days.filter((d) => d.date !== done.date).concat(done).slice(-KEEP_DAYS);
      log(
        `day ${done.date} closed: ${done.lowC === null ? "no temperatures" : `low ${done.lowC} °C, high ${done.highC} °C`}, ` +
          `${done.api ? done.api.current + done.api.hourly + done.api.daily : "?"} scheduled calls, ` +
          `${done.emails ? `${done.emails.ok} emails sent, ${done.emails.failed} failed` : "emails ?"}`
      );
      st.current = fresh(today);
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
  setTimeout(() => sample(), 20 * 1000);
  setInterval(() => sample(), TICK_MS);
}

module.exports = { start, sample, recent, countProblemEmail, _test: { finalize, fresh, dayKey } };
