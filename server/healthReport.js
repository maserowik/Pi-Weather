/**
 * Daily health email: one plain-text message a day about the Pi and the app,
 * at the time set in Settings > EMAIL & UPDATES.
 *
 * - Read-only: it gathers what the info screen shows plus a few log counts
 *   (journalctl as the weather user, which is in the adm group) and the result
 *   of the 5 AM automatic update run.
 * - Sent with sendmail (msmtp) using the Pi's /etc/msmtprc.
 * - The last send is saved in health-report.json (git-ignored), so a restart
 *   never sends a second one the same day. If the Pi was off at the set time,
 *   it is sent when it starts within 3 hours; later than that, that day is
 *   skipped. A failed send is tried again every 10 minutes within those 3 hours.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const mailSettings = require("./mailSettings");
const mailer = require("./mailer");
const screenshots = require("./screenshots");
const mailStatus = require("./mailStatus");
const systemInfo = require("./systemInfo");
const weatherCache = require("./weatherCache");
const earthquakes = require("./earthquakes");

const APP_DIR = path.join(__dirname, "..");
// the HEALTH_* overrides are for tests only; unset on the Pi
const STATUS_FILE = process.env.HEALTH_STATUS_FILE || path.join(APP_DIR, "health-report.json");
const UU_LOG = process.env.HEALTH_UU_LOG || "/var/log/unattended-upgrades/unattended-upgrades.log";
const REBOOT_FLAG = process.env.HEALTH_REBOOT_FLAG || "/var/run/reboot-required";
const JOURNALCTL = process.env.HEALTH_JOURNALCTL_CMD || "journalctl";
const SYSTEMCTL = process.env.HEALTH_SYSTEMCTL_CMD || "systemctl";
const TICK_MS = Number(process.env.HEALTH_TICK_MS) || 60 * 1000;
const SEND_WINDOW_MS = 3 * 60 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const TEST_GAP_MS = 30 * 1000;
const MB = 1024 * 1024;

// "needs attention" limits
const LIMITS = {
  tempC: 75, // the Pi slows itself at 80
  memAvailMB: 50,
  diskPct: 90,
  weatherStaleMin: 30,
  nwsFailed24h: 60, // of about 288 checks a day; 29 was the worst day in Dec 2026
  wifiDbm: -75,
  browserMB: 250,
};

let status = null; // { lastSentDay, lastSentAt, lastResult, lastError, lastErrorAt }
let retryAt = 0;
let busy = false;
let lastTestAt = 0;

function log(...args) {
  console.log("[report]", ...args);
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

function saveStatus() {
  try {
    const tmp = `${STATUS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(status, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, STATUS_FILE);
  } catch (e) {
    log(`could not save ${path.basename(STATUS_FILE)}: ${e.message}`);
  }
}

function getStatus() {
  const s = loadStatus();
  return {
    lastSentAt: s.lastSentAt || null,
    lastResult: s.lastResult || null,
    lastError: s.lastError || null,
    lastErrorAt: s.lastErrorAt || null,
  };
}

function run(cmd, args, timeout = 20000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 16 * MB }, (err, stdout) =>
      resolve(err && !stdout ? null : String(stdout || ""))
    );
  });
}

function journal(args) {
  return run(JOURNALCTL, [...args, "--no-pager", "-q"]);
}

function count(text, re) {
  if (text === null) return null;
  return text.split("\n").filter((l) => re.test(l)).length;
}

/** Biggest kiosk page process: RAM + swap in MB */
function browserMB() {
  let best = null;
  let dirs = [];
  try {
    dirs = fs.readdirSync("/proc").filter((d) => /^\d+$/.test(d));
  } catch (e) {
    return null;
  }
  dirs.forEach((pid) => {
    let text;
    try {
      text = fs.readFileSync(`/proc/${pid}/status`, "utf8");
    } catch (e) {
      return;
    }
    if (!/^Name:\s+WebKitWebProces/m.test(text)) return;
    const kb = (k) => {
      const m = text.match(new RegExp(`^${k}:\\s+(\\d+)`, "m"));
      return m ? parseInt(m[1], 10) : 0;
    };
    const mb = Math.round((kb("VmRSS") + kb("VmSwap")) / 1024);
    if (best === null || mb > best) best = mb;
  });
  return best;
}

/** The last automatic update run: times from systemd, result from its log */
async function lastUpdateRun() {
  const out = { started: null, finished: null, failed: false, result: null, error: null, packages: null };
  const j = await journal(["-u", "apt-daily-upgrade", "--since", "-24 hours", "-o", "short-iso"]);
  if (j) {
    j.split("\n").forEach((l) => {
      const t = l.split(" ")[0]; // "2026-12-17T05:05:51-0700" (or -07:00)
      if (/Starting apt-daily-upgrade/.test(l)) {
        out.started = t;
        out.finished = null;
        out.failed = false;
      } else if (/Finished apt-daily-upgrade/.test(l)) out.finished = t;
      else if (/apt-daily-upgrade\.service: Failed|Failed to start apt-daily-upgrade/.test(l)) out.failed = true;
    });
  }
  let tail = null;
  try {
    const fd = fs.openSync(UU_LOG, "r");
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, 64 * 1024);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    fs.closeSync(fd);
    tail = buf.toString("utf8");
  } catch (e) {
    out.result = "update log not readable";
    return out;
  }
  const lines = tail.split("\n");
  let startIdx = -1;
  lines.forEach((l, i) => {
    if (/Starting unattended upgrades script/.test(l)) startIdx = i;
  });
  if (startIdx < 0) {
    out.result = "no run in the log yet";
    return out;
  }
  const run1 = lines.slice(startIdx);
  const pk = run1.find((l) => /Packages that will be upgraded:/.test(l));
  if (pk) out.packages = pk.replace(/.*Packages that will be upgraded:\s*/, "").trim();
  const err = run1.find((l) => /\sERROR\s/.test(l));
  if (err) out.error = err.replace(/^\S+ \S+ ERROR /, "").slice(0, 160);
  if (run1.some((l) => /No packages found that can be upgraded unattended/.test(l))) out.result = "nothing to install";
  else if (run1.some((l) => /All upgrades installed/.test(l))) out.result = "updates installed";
  else if (out.error) out.result = "error";
  else out.result = "still running or no result line";
  return out;
}

/**
 * Scheduled weather calls by kind, from the app's own "tick done (current,
 * hourly)" lines: over the last 24 h, and since midnight UTC (5 PM Arizona),
 * which is the day Tomorrow.io counts and the app's day count uses. A
 * scheduled call refused by the budget is not counted (it was never made).
 */
function apiCallsFromLog(text, now = new Date()) {
  if (text === null) return null;
  const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const zero = () => ({ current: 0, hourly: 0, daily: 0 });
  const last24 = zero();
  const sinceDay = zero();
  let skipped24 = 0;
  text.split("\n").forEach((l) => {
    const t = Date.parse(l.split(" ")[0].replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
    const inDay = !Number.isNaN(t) && t >= dayStart;
    const m = l.match(/tick done \(([a-z, ]+)\)/);
    if (m) {
      m[1].split(",").map((k) => k.trim()).forEach((k) => {
        if (k in last24) {
          last24[k] += 1;
          if (inDay) sinceDay[k] += 1;
        }
      });
    }
    const s = l.match(/scheduled (current|hourly|daily) fetch skipped: (.*)/);
    if (s) {
      skipped24 += 1;
      if (/budget/i.test(s[2])) {
        last24[s[1]] = Math.max(0, last24[s[1]] - 1);
        if (inDay) sinceDay[s[1]] = Math.max(0, sinceDay[s[1]] - 1);
      }
    }
  });
  const sum = (o) => o.current + o.hourly + o.daily;
  return { last24, sinceDay, scheduled24: sum(last24), scheduledDay: sum(sinceDay), skipped24 };
}

async function gather() {
  const [sys, restarts, kern, app, upd] = await Promise.all([
    systemInfo.collect().catch(() => null),
    run(SYSTEMCTL, ["show", "pi-weather", "-p", "NRestarts", "--value"]),
    journal(["-k", "-b", "-o", "cat"]),
    journal(["-u", "pi-weather", "--since", "-24 hours", "-o", "short-iso"]),
    lastUpdateRun(),
  ]);
  return {
    now: new Date(),
    sys,
    restarts: restarts === null || restarts.trim() === "" ? null : parseInt(restarts, 10),
    oom: count(kern, /out of memory|oom-kill/i),
    wifiMsgs: count(kern, /mmc1: Controller never released/),
    nwsFailed: count(app, /NWS alerts fetch failed/),
    apiCalls: apiCallsFromLog(app),
    email: await mailStatus.get(),
    budgetReached: count(app, /budget reached/),
    browser: browserMB(),
    weatherAt: weatherCache.lastUpdate(),
    quakes: earthquakes.getStatus(),
    updateRun: upd,
    rebootNeeded: fs.existsSync(REBOOT_FLAG),
    updateSettings: mailSettings.readUpdateSettings(),
  };
}

// ---------- text ----------
const fmtTime = (d) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const fmtDay = (d) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const fmtShort = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const na = "not available";
const row = (label, value) => `  ${label.padEnd(14)}${value === null || value === undefined ? na : value}`;

function uptimeText(sec) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d ? `${d} d ${h} h` : `${h} h ${m} min`;
}

function wifiWord(dbm) {
  if (dbm === null || dbm === undefined) return "";
  if (dbm >= -60) return " (good)";
  if (dbm >= -70) return " (fair)";
  return " (weak)";
}

function isoTime(iso) {
  // "2026-12-17T05:05:51-0700" from journalctl short-iso
  const d = new Date(iso.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(d.getTime()) ? iso : d;
}

function build(g) {
  const s = g.sys || {};
  const problems = [];
  const lines = [];
  const mem = s.memory;
  const thr = s.throttled;
  const disk = s.disk;
  const wifi = (s.network && s.network.wifi) || {};
  const upd = (s.updates && s.updates.system) || null;
  const appv = (s.updates && s.updates.app) || null;
  const budget = s.weatherBudget || null;
  const aq = s.airQuality;

  // checks
  if (typeof s.tempC === "number" && s.tempC >= LIMITS.tempC) problems.push(`Temperature ${s.tempC} °C (the Pi slows down at 80)`);
  if (thr && thr.available && thr.flags.length) problems.push(`Power or heat: ${thr.flags.join(", ")}`);
  if (g.restarts) problems.push(`The weather app restarted ${g.restarts} time(s)`);
  if (g.oom) problems.push(`${g.oom} out-of-memory message(s) since boot`);
  if (mem && mem.memAvailable / MB < LIMITS.memAvailMB) problems.push(`Low memory: ${Math.round(mem.memAvailable / MB)} MB available`);
  if (disk && (disk.used / disk.total) * 100 >= LIMITS.diskPct) problems.push(`Disk ${Math.round((disk.used / disk.total) * 100)}% full`);
  const weatherAgeMin = g.weatherAt ? Math.round((g.now - g.weatherAt) / 60000) : null;
  if (weatherAgeMin === null || weatherAgeMin > LIMITS.weatherStaleMin) {
    problems.push(weatherAgeMin === null ? "No weather update yet" : `Weather not updated for ${weatherAgeMin} min`);
  }
  if (g.budgetReached) problems.push(`Weather call budget reached ${g.budgetReached} time(s) in 24 h`);
  if (g.nwsFailed !== null && g.nwsFailed >= LIMITS.nwsFailed24h) problems.push(`${g.nwsFailed} failed NWS alert checks in 24 h`);
  if (g.browser !== null && g.browser >= LIMITS.browserMB) problems.push(`Kiosk page using ${g.browser} MB`);
  if (typeof wifi.signal === "number" && wifi.signal < LIMITS.wifiDbm) problems.push(`Weak Wi-Fi: ${wifi.signal} dBm`);
  const ur = g.updateRun;
  if (ur.failed || ur.error) problems.push(`Automatic update run: ${ur.error || "failed"}`);
  if (g.rebootNeeded) problems.push("An update is waiting for a reboot");
  if (g.email && !g.email.ready) problems.push(`Email not ready: ${g.email.reason}`);
  if (g.email && g.email.today && g.email.today.failed) {
    problems.push(`${g.email.today.failed} email(s) failed today (last: ${g.email.lastFailure ? g.email.lastFailure.error : "?"})`);
  }
  if (upd && upd.security > 0 && !g.updateSettings.auto) problems.push(`${upd.security} security update(s) waiting (automatic updates are off)`);

  const subject = `Pi-Weather daily report: ${problems.length ? `${problems.length} item(s) need attention` : "All OK"}`;

  lines.push(`Pi-Weather daily report - ${fmtDay(g.now)}, ${fmtTime(g.now)}`, "");
  if (problems.length) {
    lines.push(`STATUS: ${problems.length} item(s) need attention`);
    problems.forEach((p) => lines.push(`  - ${p}`));
  } else {
    lines.push("STATUS: All OK");
  }
  lines.push("");

  // Pi
  lines.push("PI");
  if (typeof s.uptimeSec === "number") {
    const boot = new Date(g.now - s.uptimeSec * 1000);
    lines.push(row("Up", `${uptimeText(s.uptimeSec)} (since ${fmtShort(boot)}, ${fmtTime(boot)})`));
  } else lines.push(row("Up", null));
  lines.push(row("Temperature", typeof s.tempC === "number" ? `${s.tempC} °C (the Pi slows down at 80)` : null));
  lines.push(
    row(
      "Throttling",
      thr && thr.available
        ? thr.flags.length
          ? `${thr.flags.join(", ")} (${thr.raw})`
          : `none since boot (${thr.raw})`
        : "not available"
    )
  );
  lines.push(row("Load", s.load ? `${s.load.join(" ")} (1, 5, 15 min)` : null));
  lines.push(
    row(
      "Memory",
      mem
        ? `RAM ${Math.round((mem.memTotal - mem.memAvailable) / MB)} / ${Math.round(mem.memTotal / MB)} MB, ` +
            `swap ${Math.round((mem.swapTotal - mem.swapFree) / MB)} / ${Math.round(mem.swapTotal / MB)} MB`
        : null
    )
  );
  lines.push(row("Kiosk page", g.browser === null ? "not running" : `${g.browser} MB (RAM + swap)`));
  lines.push(
    row(
      "Crashes",
      `app restarts ${g.restarts === null ? "?" : g.restarts}, out-of-memory ${g.oom === null ? "?" : g.oom} since boot`
    )
  );
  lines.push("");

  // weather app
  lines.push("WEATHER APP");
  if (appv) {
    const gh = appv.latest ? `GitHub ${appv.latest}, ${appv.behind ? `${appv.behind} new change(s) to pull` : "up to date"}` : "GitHub not checked yet";
    lines.push(row("Version", `${appv.running} (${gh})`));
  } else lines.push(row("Version", null));
  lines.push(row("Last update", g.weatherAt ? `${fmtTime(new Date(g.weatherAt))} (${weatherAgeMin} min ago)` : "none yet"));
  const ac = g.apiCalls;
  lines.push(
    row(
      "API calls",
      budget
        ? `${budget.day} / ${budget.dayLimit} since 5 PM (Tomorrow.io's day), this hour ${budget.hour} / ${budget.hourLimit}`
        : null
    )
  );
  if (ac && budget) {
    const d = ac.sinceDay;
    const other = Math.max(0, budget.day - ac.scheduledDay);
    lines.push(
      row("By kind", `since 5 PM: current ${d.current}, hourly ${d.hourly}, daily ${d.daily}, other ${other} (start-ups or other places)`)
    );
  }
  if (ac) {
    const w = ac.last24;
    lines.push(
      row(
        "Last 24 h",
        `${ac.scheduled24} scheduled (current ${w.current}, hourly ${w.hourly}, daily ${w.daily}), ` +
          `${ac.skipped24} skipped, budget reached ${g.budgetReached === null ? "?" : g.budgetReached} time(s)`
      )
    );
  }
  lines.push(
    row(
      "NWS alerts",
      `${budget ? budget.alerts : "?"} active, ${g.nwsFailed === null ? "?" : g.nwsFailed} failed check(s) in 24 h`
    )
  );
  if (aq === null) lines.push(row("Air quality", "no AirNow key"));
  else if (aq && aq.reading) lines.push(row("Air quality", `AQI ${aq.reading.aqi} ${aq.reading.category} (${aq.reading.pollutant}, ${aq.reading.observed})`));
  else lines.push(row("Air quality", aq && aq.error ? `no reading (${aq.error})` : "checking"));
  const q = g.quakes;
  if (q && q.error && !q.count) lines.push(row("Earthquakes", `no list (${q.error})`));
  else if (q) {
    lines.push(
      row(
        "Earthquakes",
        `${q.count} in the past day${q.nearest ? `, nearest M${q.nearest.mag} ${q.nearest.distMi} mi ${q.nearest.dir}` : ""}`
      )
    );
  }
  lines.push("");

  // updates
  lines.push("UPDATES");
  lines.push(
    row("Waiting", upd ? (upd.waiting === undefined ? "being counted" : `${upd.waiting} (${upd.security} security)`) : "being counted")
  );
  let runText;
  if (ur.started) {
    const a = isoTime(ur.started);
    const b = ur.finished ? isoTime(ur.finished) : null;
    const when = a instanceof Date ? `${fmtShort(a)} ${fmtTime(a)}${b instanceof Date ? `-${fmtTime(b)}` : ""}` : ur.started;
    runText = `${when}: ${ur.result}${ur.packages ? ` (${ur.packages})` : ""}`;
  } else runText = `none in the last 24 h${ur.result ? `; log: ${ur.result}` : ""}`;
  lines.push(row("Last run", runText));
  lines.push(row("Reboot", g.rebootNeeded ? "needed" : "not needed"));
  const us = g.updateSettings;
  const mailWord = { off: "no email", "on-change": "email when installed", always: "email every run" }[us.mail];
  lines.push(
    row("Settings", us.installed ? `automatic ${us.auto ? "on" : "off"}, reboot ${us.reboot ? "on" : "off"}, ${mailWord}` : "automatic updates not installed")
  );
  lines.push("");

  // email (msmtp's own log; no addresses)
  const em = g.email;
  lines.push("EMAIL");
  if (!em) lines.push(row("Status", null));
  else {
    const td = em.today;
    lines.push(
      row(
        "Status",
        em.ready
          ? `active${td ? `, ${td.ok} sent today, ${td.failed} failed` : ""}`
          : `not ready: ${em.reason}`
      )
    );
    const l = em.last;
    lines.push(
      row(
        "Last send",
        l
          ? `${fmtShort(new Date(l.at))} ${fmtTime(new Date(l.at))}, ${l.ok ? "OK" : `FAILED: ${l.error}`}` +
              `${l.recipients ? `, ${l.recipients} recipient(s)` : ""}${l.bytes ? `, ${Math.round(l.bytes / 1024)} KB` : ""}`
          : "none yet"
      )
    );
    const f = em.lastFailure;
    // only when the last send was fine: otherwise the line above already says it
    if (f && (!l || l.at !== f.at)) lines.push(row("Last failure", `${fmtTime(new Date(f.at))}: ${f.error}`));
  }
  lines.push("");

  // network and disk
  lines.push("NETWORK AND DISK");
  lines.push(row("Wi-Fi", wifi.ssid || wifi.signal ? `${wifi.ssid || "?"}, ${wifi.signal} dBm${wifiWord(wifi.signal)}` : null));
  lines.push(row("Wi-Fi driver", g.wifiMsgs === null ? null : `${g.wifiMsgs} message(s) since boot (a few a day is normal)`));
  const ips = s.network && s.network.addresses ? s.network.addresses.map((a) => a.address).join(", ") : null;
  lines.push(row("IP", ips || null));
  lines.push(
    row(
      "Disk",
      disk ? `${(disk.used / 1024 ** 3).toFixed(1)} / ${(disk.total / 1024 ** 3).toFixed(1)} GB used (${Math.round((disk.used / disk.total) * 100)}%)` : null
    )
  );
  lines.push("");
  lines.push(`Sent by ${os.hostname()}. Change the time or turn it off: Settings > EMAIL & UPDATES.`);

  return { subject, text: `${lines.join("\n")}\n`, problems };
}

// ---------- sending (server/mailer.js) ----------
async function sendReport(to, testing) {
  const g = await gather();
  const r = build(g);
  const subject = testing ? `Test - ${r.subject}` : r.subject;
  const shot = await screenshots.forReport(g.now);
  const text = shot.line ? r.text.replace("\nSent by ", `\nSCREENSHOT\n  ${shot.line}\n\nSent by `) : r.text;
  const res = await mailer.send(to, subject, text, shot.attachment ? [shot.attachment] : []);
  return { ...res, summary: r.problems.length ? `${r.problems.length} item(s) need attention` : "All OK" };
}

function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function tick() {
  if (busy) return;
  const s = mailSettings.readSettings();
  if (!s.report.enabled || !s.email) return;
  const now = new Date();
  const [h, m] = s.report.time.split(":").map(Number);
  const due = new Date(now);
  due.setHours(h, m, 0, 0);
  if (now < due || now - due > SEND_WINDOW_MS) return;
  const st = loadStatus();
  const today = dayKey(now);
  if (st.lastSentDay === today || Date.now() < retryAt) return;
  busy = true;
  try {
    const r = await sendReport(s.email, false);
    if (r.ok) {
      status = { ...st, lastSentDay: today, lastSentAt: new Date().toISOString(), lastResult: r.summary, lastError: null };
      retryAt = 0;
      log(`daily health email sent (${r.summary})`);
    } else {
      retryAt = Date.now() + RETRY_MS;
      status = { ...st, lastError: r.error, lastErrorAt: new Date().toISOString() };
      log(`daily health email failed: ${r.error}; trying again at ${fmtTime(new Date(retryAt))}`);
    }
    saveStatus();
  } catch (e) {
    retryAt = Date.now() + RETRY_MS;
    log(`daily health email failed: ${e.message}`);
  } finally {
    busy = false;
  }
}

/** POST /mail-settings/test { email } - sends the report now */
async function sendTest(req, res) {
  res.set("Cache-Control", "no-store");
  const to = (req.body && typeof req.body.email === "string" && req.body.email.trim()) || mailSettings.readSettings().email;
  if (!mailSettings.parseList(to)) {
    return res.status(400).json({ ok: false, error: "Enter up to 5 email addresses, separated by commas" });
  }
  if (Date.now() - lastTestAt < TEST_GAP_MS) {
    return res.status(429).json({ ok: false, error: "Wait 30 seconds between test emails" });
  }
  lastTestAt = Date.now();
  try {
    const r = await sendReport(to, true);
    log(r.ok ? `test email sent (${r.summary})` : `test email failed: ${r.error}`);
    if (r.ok && loadStatus().lastError) {
      // sending works again: drop the old failure note
      status = { ...status, lastError: null, lastErrorAt: null };
      retryAt = 0;
      saveStatus();
    }
    return res.status(r.ok ? 200 : 502).json(r);
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
}

function start() {
  loadStatus();
  setInterval(tick, TICK_MS);
  setTimeout(tick, 30 * 1000); // after a restart: catch up if within the window
}

module.exports = { start, getStatus, sendTest, gather, build, lastUpdateRun, _test: { tick, dayKey, LIMITS, apiCallsFromLog } };
