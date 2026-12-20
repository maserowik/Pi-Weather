/**
 * The day's counts for the weekly summary: they must survive a reboot, which
 * erases the Pi's log. journalctl is a small script that reads a text file.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const MODULE = path.join(__dirname, "../server/dayLog.js");
const weatherCache = require("../server/weatherCache");
const airQuality = require("../server/airQuality");

weatherCache.homeTrend = async () => null;
weatherCache.activeAlertNames = () => [];
airQuality.getStatus = () => null;

const NOW = Date.now();
const d0 = new Date(NOW);
const MIDNIGHT = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate()).getTime();
const TOMORROW = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 1).getTime();
const key = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
// a time earlier today, as a part of the day so far (works just after midnight too)
const earlier = (part) => MIDNIGHT + (NOW - 5000 - MIDNIGHT) * part;

function pi(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "daylog-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const logs = { "pi-weather": path.join(dir, "app.log"), msmtp: path.join(dir, "mail.log") };
  const file = path.join(dir, "weather-history.json");
  const cmd = path.join(dir, "journalctl");
  fs.writeFileSync(
    cmd,
    `#!/bin/sh\n# $1 -u|-t  $2 name  $3 --since  $4 @seconds\nf="${dir}/app.log"; [ "$2" = msmtp ] && f="${dir}/mail.log"\nawk -v s="\${4#@}" '$1 >= s' "$f"\n`,
    { mode: 0o755 }
  );
  const reboot = () => Object.values(logs).forEach((f) => fs.writeFileSync(f, ""));
  reboot();
  const write = (which, ms, text) => fs.appendFileSync(logs[which], `${(ms / 1000).toFixed(6)} Pi ${which}[1]: ${text}\n`);
  return {
    file,
    reboot,
    app: (ms, text) => write("pi-weather", ms, text),
    mail: (ms, ok = true) => write("msmtp", ms, `recipients=a@b exitcode=${ok ? "EX_OK" : "EX_DATAERR"}`),
    /** A new start of the app; it keeps only what was saved */
    start: () => {
      process.env.DAYLOG_FILE = file;
      process.env.HEALTH_JOURNALCTL_CMD = cmd;
      process.env.HEALTH_UU_LOG = path.join(dir, "none");
      delete require.cache[MODULE];
      const uptime = process.uptime;
      process.uptime = () => 0;
      const m = require(MODULE); // eslint-disable-line global-require
      process.uptime = uptime;
      m.tick = (calls, at = Date.now()) => m._test.count({ at, calls });
      m._test.count({ at: Date.now(), start: true });
      return m;
    },
  };
}
const closeDay = async (m) => {
  await m.sample(new Date(TOMORROW + 60000));
  return m.recent(1)[0];
};

test("a reboot mid-day keeps the counts from before it", async (t) => {
  const p = pi(t);
  let m = p.start();
  await m.sample();
  m.tick(["current", "hourly", "daily"]);
  m.tick(["current"]);
  p.mail(Date.now());
  p.mail(Date.now(), false);
  await m.sample();
  p.reboot();
  m = p.start();
  m.tick(["current"]);
  p.mail(Date.now() + 5);
  const day = await closeDay(m);
  assert.deepEqual(day.api, { current: 3, hourly: 1, daily: 1 });
  assert.equal(day.appStarts, 2);
  assert.deepEqual(day.emails, { ok: 2, failed: 1 });
});

test("an app restart neither loses nor doubles counts", async (t) => {
  const p = pi(t);
  let m = p.start();
  await m.sample();
  p.app(Date.now(), "[weather] tick done (current); x");
  m.tick(["current"]);
  p.mail(Date.now());
  await new Promise((r) => setTimeout(r, 5));
  await m.sample(); // saved
  await new Promise((r) => setTimeout(r, 5));
  p.app(Date.now(), "[weather] tick done (current, hourly); x"); // not saved
  m.tick(["current", "hourly"]);
  await new Promise((r) => setTimeout(r, 5));
  m = p.start();
  m.tick(["current"]);
  await m.sample();
  await m.sample();
  const day = await closeDay(m);
  assert.deepEqual(day.api, { current: 3, hourly: 1, daily: 0 });
  assert.equal(day.appStarts, 2);
  assert.deepEqual(day.emails, { ok: 1, failed: 0 });
});

test("the first start after the update counts the day so far from the log", async (t) => {
  const p = pi(t);
  const old = { date: "2026-01-01", api: { current: 69, hourly: 5, daily: 1 }, appStarts: 1, emails: { ok: 0, failed: 0 } };
  fs.writeFileSync(p.file, JSON.stringify({ current: { date: key(NOW), lowC: 3, highC: 9, aqiMax: 40, alerts: [], boots: [], problemEmails: 1 }, days: [old] }));
  p.app(MIDNIGHT - 1000, "[weather] tick done (current); x"); // yesterday
  p.app(earlier(0.1), "pi-weather-station v3.31.2 has started on port 8080");
  p.app(earlier(0.2), "[weather] tick done (current, hourly, daily); x");
  p.app(earlier(0.3), "[weather] scheduled current fetch skipped: Weather call budget reached; using saved data");
  p.app(earlier(0.31), "[weather] tick done (current); x");
  p.mail(MIDNIGHT - 1000);
  p.mail(earlier(0.5));
  const m = p.start();
  p.app(Date.now() + 1, "pi-weather-station v3.31.3 has started on port 8080"); // its own line
  const day = await closeDay(m);
  assert.deepEqual(day.api, { current: 1, hourly: 1, daily: 1 });
  assert.equal(day.appStarts, 2);
  assert.deepEqual(day.emails, { ok: 1, failed: 0 });
  assert.equal(day.lowC, 3);
  assert.equal(day.problemEmails, 1);
  assert.deepEqual(m.recent(2)[0], old, "older days stay as they are");
});

test("calls and emails just after midnight go to the new day", async (t) => {
  const p = pi(t);
  const m = p.start();
  m.tick(["current"]);
  await m.sample();
  m.tick(["current", "hourly"], TOMORROW + 3000);
  p.mail(TOMORROW + 4000);
  const day = await closeDay(m);
  assert.equal(day.date, key(NOW));
  assert.deepEqual(day.api, { current: 1, hourly: 0, daily: 0 });
  assert.deepEqual(day.emails, { ok: 0, failed: 0 });
  const saved = JSON.parse(fs.readFileSync(p.file, "utf8"));
  assert.deepEqual(Object.keys(saved.tallies), [key(TOMORROW)]);
  assert.deepEqual(saved.tallies[key(TOMORROW)], { api: { current: 1, hourly: 1, daily: 0 }, appStarts: 0, emails: { ok: 1, failed: 0 } });
});
