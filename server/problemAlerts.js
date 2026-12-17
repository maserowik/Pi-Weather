/**
 * Problem emails: a quick check every 10 minutes, and an email when a problem
 * starts and another when it clears, so nothing waits for the next morning's
 * daily report. A problem that lasts is not repeated (the daily report still
 * lists it).
 *
 * - Lasting problems (start and clear): temperature 75 °C or more, throttling
 *   now, under 50 MB of memory available, disk 90% full, no weather update for
 *   30 minutes, the day's weather calls used up.
 * - One-off events: a new "since boot" throttling flag, the app restarted after
 *   a crash, an out-of-memory kill, an error in the automatic update run, an
 *   email that failed.
 * - Only cheap readings: the info screen's data, systemctl, the kernel log
 *   since boot and the last update run. Not the 24-hour app log.
 * - problem-status.json (private, git-ignored) remembers what was already
 *   told, so a restart does not repeat it. The first run only notes what is
 *   there already, except problems happening right then.
 * - Turned on in Settings > EMAIL & UPDATES (Problem emails).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const mailSettings = require("./mailSettings");
const mailer = require("./mailer");
const mailStatus = require("./mailStatus");
const systemInfo = require("./systemInfo");
const weatherCache = require("./weatherCache");
const dayLog = require("./dayLog");

const APP_DIR = path.join(__dirname, "..");
// the overrides are for tests only; unset on the Pi
const STATUS_FILE = process.env.PROBLEM_STATUS_FILE || path.join(APP_DIR, "problem-status.json");
const JOURNALCTL = process.env.HEALTH_JOURNALCTL_CMD || "journalctl";
const SYSTEMCTL = process.env.HEALTH_SYSTEMCTL_CMD || "systemctl";
const TICK_MS = Number(process.env.PROBLEM_TICK_MS) || 10 * 60 * 1000;
const FAIL_BACKOFF_MS = 60 * 60 * 1000;
const STARTUP_GRACE_S = 20 * 60; // the weather is not "stale" while the app is just starting
const MB = 1024 * 1024;

const LIMITS = { tempC: 75, memAvailMB: 50, diskPct: 90, weatherStaleMin: 30 };

let status = null; // { active: {key: {since, text}}, seen: {...}, lastError, lastErrorAt }
let busy = false;
let retryAt = 0;

function log(...args) {
  console.log("[problem]", ...args);
}

function loadStatus() {
  if (status) return status;
  try {
    status = JSON.parse(fs.readFileSync(STATUS_FILE, "utf8"));
  } catch (e) {
    status = null;
  }
  return status;
}

function saveStatus() {
  try {
    const tmp = `${STATUS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(status, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, STATUS_FILE);
  } catch (e) {
    log(`could not save ${path.basename(STATUS_FILE)}: ${e.message}`);
  }
}

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 15000, maxBuffer: 8 * MB }, (err, stdout) =>
      resolve(err && !stdout ? null : String(stdout || ""))
    );
  });
}

const fmtTime = (d) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** What is wrong right now, and the counters for one-off events */
async function readings() {
  const [sys, restarts, kern, mail, run1] = await Promise.all([
    systemInfo.collect().catch(() => null),
    run(SYSTEMCTL, ["show", "pi-weather", "-p", "NRestarts", "--value"]),
    run(JOURNALCTL, ["-k", "-b", "-o", "cat", "--no-pager", "-q"]),
    mailStatus.get().catch(() => null),
    require("./healthReport").lastUpdateRun().catch(() => null), // eslint-disable-line global-require
  ]);
  const s = sys || {};
  const lasting = {};
  if (typeof s.tempC === "number" && s.tempC >= LIMITS.tempC) {
    lasting.temp = `Temperature ${s.tempC} °C (the Pi slows down at 80)`;
  }
  const thr = s.throttled;
  const nowFlags = thr && thr.available ? thr.flags.filter((f) => / now$/.test(f)) : [];
  if (nowFlags.length) lasting.throttleNow = `Power or heat now: ${nowFlags.join(", ")}`;
  const mem = s.memory;
  if (mem && mem.memAvailable / MB < LIMITS.memAvailMB) {
    lasting.lowMem = `Low memory: ${Math.round(mem.memAvailable / MB)} MB available`;
  }
  const disk = s.disk;
  if (disk && (disk.used / disk.total) * 100 >= LIMITS.diskPct) {
    lasting.disk = `Disk ${Math.round((disk.used / disk.total) * 100)}% full`;
  }
  const at = weatherCache.lastUpdate();
  if (process.uptime() > STARTUP_GRACE_S) {
    const age = at ? Math.round((Date.now() - at) / 60000) : null;
    if (age === null || age > LIMITS.weatherStaleMin) {
      lasting.weatherStale = age === null ? "No weather update yet" : `Weather not updated for ${age} min`;
    }
  }
  const b = s.weatherBudget;
  if (b && b.day >= b.dayLimit) lasting.budget = `Weather calls used up for the day (${b.day} / ${b.dayLimit}, resets at 5 PM)`;

  const sinceBootBits = thr && thr.available ? (parseInt(thr.raw, 16) >> 16) & 0xf : 0;
  return {
    lasting,
    counters: {
      throttleBits: sinceBootBits,
      throttleText: thr && thr.available ? thr.flags.filter((f) => /since boot$/.test(f)) : [],
      restarts: restarts === null || restarts.trim() === "" ? null : parseInt(restarts, 10),
      oom: kern === null ? null : kern.split("\n").filter((l) => /out of memory|oom-kill/i.test(l)).length,
      bootAt: new Date(Date.now() - os.uptime() * 1000).toISOString().slice(0, 16),
      updateRun: run1 && run1.started ? `${run1.started}|${run1.error || ""}${run1.failed ? "|failed" : ""}` : null,
      updateError: run1 && (run1.error || (run1.failed ? "the update run failed" : null)),
      mailFailAt: mail && mail.lastFailure ? mail.lastFailure.at : null,
      mailFailText: mail && mail.lastFailure ? mail.lastFailure.error : null,
    },
  };
}

/** Compare with what was told before: what started, cleared, and new events */
function diff(prev, cur) {
  const started = [];
  const cleared = [];
  const events = [];
  Object.keys(cur.lasting).forEach((k) => {
    if (!prev.active[k]) started.push({ key: k, text: cur.lasting[k] });
  });
  Object.keys(prev.active).forEach((k) => {
    if (!cur.lasting[k]) cleared.push({ key: k, text: prev.active[k].text });
  });
  const c = cur.counters;
  const p = prev.seen;
  const newBoot = p.bootAt && c.bootAt !== p.bootAt;
  const newBits = c.throttleBits & ~(newBoot ? 0 : p.throttleBits || 0);
  if (newBits) events.push(`New since boot: ${c.throttleText.join(", ")}`);
  if (c.restarts !== null && c.restarts > (newBoot ? 0 : p.restarts || 0)) {
    events.push(`The weather app crashed and was restarted (${c.restarts} time(s) since it was started)`);
  }
  if (c.oom !== null && c.oom > (newBoot ? 0 : p.oom || 0)) {
    events.push(`Out-of-memory message in the kernel log (${c.oom} since boot)`);
  }
  if (c.updateRun && c.updateRun !== p.updateRun && c.updateError) events.push(`Automatic update run: ${c.updateError}`);
  if (c.mailFailAt && c.mailFailAt !== p.mailFailAt) events.push(`An email failed at ${fmtTime(new Date(c.mailFailAt))}: ${c.mailFailText}`);
  return { started, cleared, events };
}

function commit(cur) {
  const active = {};
  Object.keys(cur.lasting).forEach((k) => {
    active[k] = (status && status.active && status.active[k]) || { since: new Date().toISOString(), text: cur.lasting[k] };
  });
  const c = cur.counters;
  status = {
    ...(status || {}),
    active,
    seen: {
      throttleBits: c.throttleBits,
      restarts: c.restarts,
      oom: c.oom,
      bootAt: c.bootAt,
      updateRun: c.updateRun,
      mailFailAt: c.mailFailAt,
    },
  };
  saveStatus();
}

function message(d) {
  const lines = [];
  const n = d.started.length + d.events.length;
  let subject;
  if (n) {
    const first = (d.started[0] && d.started[0].text) || d.events[0];
    subject = `Pi-Weather problem: ${first}${n > 1 ? ` (+${n - 1} more)` : ""}`;
  } else {
    subject = `Pi-Weather OK again: ${d.cleared.map((c) => c.text).join("; ")}`;
  }
  const now = new Date();
  lines.push(`Pi-Weather, ${now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} ${fmtTime(now)}`, "");
  if (d.started.length || d.events.length) {
    lines.push("PROBLEM");
    d.started.forEach((s) => lines.push(`  - ${s.text}`));
    d.events.forEach((e) => lines.push(`  - ${e}`));
    lines.push("");
  }
  if (d.cleared.length) {
    lines.push("OK AGAIN");
    d.cleared.forEach((c) => lines.push(`  - ${c.text}`));
    lines.push("");
  }
  lines.push("Lasting problems get one email when they start and one when they clear; the daily report lists any still going.");
  lines.push(`Sent by ${os.hostname()}. Turn off: Settings > EMAIL & UPDATES > Problem emails.`);
  return { subject: subject.slice(0, 180), text: `${lines.join("\n")}\n` };
}

async function tick() {
  if (busy || Date.now() < retryAt) return;
  const s = mailSettings.readSettings();
  busy = true;
  try {
    const cur = await readings();
    const prev = loadStatus();
    if (!prev || !prev.seen) {
      // first run: note what is there, tell only what is wrong right now
      status = { active: {}, seen: {} };
      commit({ lasting: {}, counters: cur.counters });
      log("first check: noted the current counters");
    }
    const d = diff(status, cur);
    if (!d.started.length && !d.cleared.length && !d.events.length) return;
    if (!s.problems || !s.email) {
      commit(cur); // off: keep up to date, so turning it on does not send old news
      return;
    }
    const m = message(d);
    const r = await mailer.send(s.email, m.subject, m.text);
    if (r.ok) {
      commit(cur);
      dayLog.countProblemEmail();
      log(`email sent: ${m.subject}`);
    } else {
      retryAt = Date.now() + FAIL_BACKOFF_MS;
      status = { ...status, lastError: r.error, lastErrorAt: new Date().toISOString() };
      saveStatus();
      log(`email not sent (${r.error}); trying again at ${fmtTime(new Date(retryAt))}`);
    }
  } catch (e) {
    log(`check failed: ${e.message}`);
  } finally {
    busy = false;
  }
}

function start() {
  loadStatus();
  setTimeout(tick, 60 * 1000);
  setInterval(tick, TICK_MS);
}

module.exports = { start, _test: { tick, diff, message, readings, LIMITS } };
