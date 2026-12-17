/**
 * Weekly summary email, on the weekday chosen in Settings > EMAIL & UPDATES,
 * at the daily report's time. Built from the day records in
 * weather-history.json (see dayLog.js), so a reboot during the week loses
 * nothing; a day with no record (the Pi was off at midnight) is shown as such.
 *
 * - Sent once that day (weekly-report.json remembers it); within 3 hours of
 *   the time, like the daily report.
 * - Temperatures in °F with °C in brackets: the units setting lives in each
 *   browser, not on the Pi.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const mailSettings = require("./mailSettings");
const mailer = require("./mailer");
const dayLog = require("./dayLog");

const APP_DIR = path.join(__dirname, "..");
const STATUS_FILE = process.env.WEEKLY_STATUS_FILE || path.join(APP_DIR, "weekly-report.json");
const TICK_MS = 60 * 1000;
const SEND_WINDOW_MS = 3 * 60 * 60 * 1000;
const TEST_GAP_MS = 30 * 1000;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

let status = null;
let busy = false;
let lastTestAt = 0;

function log(...args) {
  console.log("[weekly]", ...args);
}

function loadStatus() {
  if (status) return status;
  try {
    status = JSON.parse(fs.readFileSync(STATUS_FILE, "utf8"));
  } catch (e) {
    status = {};
  }
  return status;
}

function saveStatus(patch) {
  status = { ...loadStatus(), ...patch };
  try {
    fs.writeFileSync(STATUS_FILE, JSON.stringify(status, null, 2), { mode: 0o600 });
  } catch (e) {
    log(`could not save: ${e.message}`);
  }
}

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const f = (c) => Math.round((c * 9) / 5 + 32);
const fmtTime = (d) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** The 7 dates before `now`, oldest first */
function weekDates(now) {
  const out = [];
  for (let i = 7; i >= 1; i -= 1) out.push(dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)));
  return out;
}

function label(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function build(now = new Date()) {
  const dates = weekDates(now);
  const byDate = new Map(dayLog.recent(14).map((r) => [r.date, r]));
  const recs = dates.map((d) => byDate.get(d) || null);
  const have = recs.filter(Boolean);
  const all = dayLog.recent(14);
  const firstDate = all.length ? all[0].date : null;
  const lines = [];
  lines.push(`Pi-Weather weekly summary - ${label(dates[0])} to ${label(dates[6])}`, "");

  // weather
  const lows = have.filter((r) => r.lowC !== null);
  const highs = have.filter((r) => r.highC !== null);
  lines.push("WEATHER (home)");
  if (lows.length && highs.length) {
    const lo = lows.reduce((a, r) => (r.lowC < a.lowC ? r : a));
    const hi = highs.reduce((a, r) => (r.highC > a.highC ? r : a));
    lines.push(`  Week          low ${f(lo.lowC)}°F (${Math.round(lo.lowC)}°C) on ${label(lo.date)}, high ${f(hi.highC)}°F (${Math.round(hi.highC)}°C) on ${label(hi.date)}`);
  }
  dates.forEach((d, i) => {
    const r = recs[i];
    if (!r) {
      const why = !firstDate || d < firstDate
        ? `not recorded yet (records start ${firstDate ? label(firstDate) : "after the first midnight"})`
        : "no record (the app was not running at midnight)";
      lines.push(`  ${label(d).padEnd(14)}${why}`);
      return;
    }
    const t = r.lowC !== null && r.highC !== null ? `${f(r.lowC)}-${f(r.highC)}°F` : "no temperatures";
    const aqi = r.aqiMax !== null ? `, AQI up to ${r.aqiMax}${r.aqiCategory ? ` ${r.aqiCategory}` : ""}` : "";
    const al = r.alerts && r.alerts.length ? `, ${r.alerts.join(", ")}` : "";
    lines.push(`  ${label(d).padEnd(14)}${t}${aqi}${al}`);
  });
  const alertDays = {};
  have.forEach((r) => (r.alerts || []).forEach((a) => {
    (alertDays[a] = alertDays[a] || []).push(label(r.date).split(",")[0]);
  }));
  lines.push(
    `  NWS alerts    ${Object.keys(alertDays).length ? Object.entries(alertDays).map(([a, ds]) => `${a} (${ds.join(", ")})`).join("; ") : "none"}`
  );
  lines.push("");

  // pi and app
  const sum = (fn) => have.reduce((a, r) => a + (fn(r) || 0), 0);
  const reboots = have.filter((r) => r.rebooted).map((r) => label(r.date).split(",")[0]);
  lines.push("PI AND APP");
  lines.push(`  Reboots       ${reboots.length ? reboots.join(", ") : "none"}`);
  lines.push(`  App starts    ${sum((r) => r.appStarts)} (each restart or update counts)`);
  lines.push(`  Problem mails ${sum((r) => r.problemEmails)}`);
  const ups = have.filter((r) => r.updates && r.updates.length);
  lines.push(`  Updates       ${ups.length ? ups.map((r) => `${label(r.date).split(",")[0]}: ${r.updates.join(" ")}`).join("; ") : "none installed"}`);
  lines.push("");

  // calls
  const withApi = have.filter((r) => r.api);
  lines.push("WEATHER CALLS (scheduled, per local day)");
  if (withApi.length) {
    const tot = (r) => r.api.current + r.api.hourly + r.api.daily;
    lines.push(`  Week          ${sum((r) => (r.api ? tot(r) : 0))} (average ${Math.round(sum((r) => (r.api ? tot(r) : 0)) / withApi.length)} a day; a full day is 316)`);
    lines.push(`  By day        ${withApi.map((r) => `${label(r.date).split(",")[0]} ${tot(r)}`).join(", ")}`);
  } else lines.push("  none recorded");
  lines.push("");

  // email
  const withMail = have.filter((r) => r.emails);
  lines.push("EMAIL");
  lines.push(
    withMail.length
      ? `  Week          ${sum((r) => (r.emails ? r.emails.ok : 0))} sent, ${sum((r) => (r.emails ? r.emails.failed : 0))} failed`
      : "  none recorded"
  );
  lines.push("");
  lines.push(`Days with a record: ${have.length} of 7. Sent by ${os.hostname()}. Change the day or turn it off: Settings > EMAIL & UPDATES.`);

  return { subject: `Pi-Weather weekly summary: ${label(dates[0])} to ${label(dates[6])}`, text: `${lines.join("\n")}\n` };
}

async function tick() {
  if (busy) return;
  const s = mailSettings.readSettings();
  if (s.weekly === null || !s.email) return;
  const now = new Date();
  if (now.getDay() !== s.weekly) return;
  const [h, m] = s.report.time.split(":").map(Number);
  const due = new Date(now);
  due.setHours(h, m, 0, 0);
  if (now < due || now - due > SEND_WINDOW_MS) return;
  const today = dayKey(now);
  if (loadStatus().lastSentDay === today || (status.retryAt && Date.now() < status.retryAt)) return;
  busy = true;
  try {
    const r = build(now);
    const res = await mailer.send(s.email, r.subject, r.text);
    if (res.ok) {
      saveStatus({ lastSentDay: today, lastSentAt: new Date().toISOString(), lastError: null, retryAt: 0 });
      log("weekly summary sent");
    } else {
      saveStatus({ lastError: res.error, retryAt: Date.now() + 10 * 60 * 1000 });
      log(`weekly summary failed: ${res.error}; trying again in 10 min`);
    }
  } finally {
    busy = false;
  }
}

/** POST /mail-settings/weekly-test - sends this week's summary now */
async function sendTest(req, res) {
  res.set("Cache-Control", "no-store");
  const to = (req.body && typeof req.body.email === "string" && req.body.email.trim()) || mailSettings.readSettings().email;
  if (!mailSettings.parseList(to)) return res.status(400).json({ ok: false, error: "Enter up to 5 email addresses, separated by commas" });
  if (Date.now() - lastTestAt < TEST_GAP_MS) return res.status(429).json({ ok: false, error: "Wait 30 seconds between test emails" });
  lastTestAt = Date.now();
  const r = build(new Date());
  const out = await mailer.send(to, `Test - ${r.subject}`, r.text);
  log(out.ok ? "test weekly summary sent" : `test weekly summary failed: ${out.error}`);
  return res.status(out.ok ? 200 : 502).json(out);
}

function getStatus() {
  const s = loadStatus();
  return { lastSentAt: s.lastSentAt || null, lastError: s.lastError || null };
}

function start() {
  loadStatus();
  setInterval(() => tick().catch((e) => log(`error: ${e.message}`)), TICK_MS);
}

module.exports = { start, sendTest, getStatus, build, DAYS, _test: { weekDates, tick } };
