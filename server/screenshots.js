/**
 * Scheduled kiosk screenshots, emailed as JPEG pictures.
 *
 * - Settings > SCREENSHOTS: how often (off, or every 1, 2, 3, 4, 6, 8 or 12
 *   hours) and whether the daily health email gets the latest one.
 * - Shots are taken on the hour by the time of day, and never while the screen
 *   sleeps (Settings > SCREEN). Every 3 hours: 6 AM, 9 AM, noon, 3 PM, 6 PM, 9 PM.
 * - Optional: one after a restart (off, Pi reboot, or Pi reboot and app
 *   restart), once the page has loaded. It is an extra: the hours stay the same.
 * - Taken with scrot as this user (the same user as the kiosk screen), at low
 *   CPU priority; about 110 KB each. Only the latest one is kept on the Pi.
 * - Sent to the email list from Settings > EMAIL & UPDATES.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const mailSettings = require("./mailSettings");
const mailer = require("./mailer");
const screenPower = require("./screenPower");

const APP_DIR = path.join(__dirname, "..");
// the SHOT_* overrides are for tests only; unset on the Pi
const SETTINGS_FILE = process.env.SHOT_SETTINGS_FILE || path.join(APP_DIR, "screenshot-settings.json");
const STATUS_FILE = process.env.SHOT_STATUS_FILE || path.join(APP_DIR, "screenshot-status.json");
const LATEST_FILE = process.env.SHOT_LATEST_FILE || path.join(APP_DIR, "screenshot-latest.jpg");
const SCROT = process.env.SHOT_SCROT_CMD || "/usr/bin/scrot";
const XAUTHORITY = process.env.SHOT_XAUTHORITY || path.join(os.homedir(), ".Xauthority");
const TICK_MS = Number(process.env.SHOT_TICK_MS) || 60 * 1000;

const EVERY_CHOICES = [0, 1, 2, 3, 4, 6, 8, 12]; // 0 = off
// screen hours: Settings > SCREEN (screenPower.js)
const SLOT_WINDOW_MIN = 15; // a missed hour is not sent later than this
const RETRY_MS = 5 * 60 * 1000;
const BLANK_BYTES = 20 * 1024; // a real screen is about 110 KB
const BLANK_TRIES = 3;
const BLANK_WAIT_MS = Number(process.env.SHOT_BLANK_WAIT_MS) || 10 * 1000;
const NOW_GAP_MS = 30 * 1000;

const AFTER_CHOICES = ["off", "reboot", "any"]; // any = Pi reboot or app restart
const BOOT_ID_FILE = process.env.SHOT_BOOT_ID_FILE || "/proc/sys/kernel/random/boot_id"; // new at every boot
const SETTLE_S = Number(process.env.SHOT_SETTLE_S) || 60; // for the page to finish drawing
const PAGE_WAIT_S = Number(process.env.SHOT_PAGE_WAIT_S) || 5 * 60; // no page by then: take it anyway
const GIVE_UP_S = 20 * 60;
const APP_GAP_MS = 30 * 60 * 1000; // app restarts: at most one email in this time
const NEAR_SLOT_MIN = 10; // this close before a due hour, one email covers both

let status = null; // { lastSlot, lastShotAt, lastBytes, lastSentAt, lastError, lastErrorAt }
let busy = false;
let ticking = false; // one check at a time, or a slow one would be sent twice
let retryAt = 0;
let lastNowAt = 0;
let restart = null; // "reboot" or "app" while its screenshot is still to come
let restartRetryS = 0;
let pageAtS = null; // when the kiosk page last loaded, in process.uptime() seconds

function log(...args) {
  console.log("[screen]", ...args);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return null;
  }
}

function writeJson(file, data) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function readSettings() {
  const s = readJson(SETTINGS_FILE) || {};
  return {
    every: EVERY_CHOICES.includes(s.every) ? s.every : 0,
    inReport: s.inReport === true,
    after: AFTER_CHOICES.includes(s.after) ? s.after : "reboot",
  };
}

function loadStatus() {
  if (!status) status = readJson(STATUS_FILE) || {};
  return status;
}

function saveStatus(patch) {
  status = { ...loadStatus(), ...patch };
  try {
    writeJson(STATUS_FILE, status);
  } catch (e) {
    log(`could not save ${path.basename(STATUS_FILE)}: ${e.message}`);
  }
}

/** Hours of the day a shot is due: every N hours while the screen is on */
function slotHours(every) {
  return screenPower.shotHours(every);
}

const pad = (n) => String(n).padStart(2, "0");
const slotKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}`;
const fmtTime = (d) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function inDayHours(d) {
  return !screenPower.isOffTime(d);
}

/** For the page: the hours for every choice, and the screen times */
function pageExtras() {
  const sp = screenPower.readSettings();
  const hoursByEvery = {};
  EVERY_CHOICES.forEach((n) => {
    hoursByEvery[n] = slotHours(n);
  });
  return { hoursByEvery, screen: sp };
}

/** Takes a screenshot into LATEST_FILE. Resolves { ok, bytes, at, blank, error } */
function capture() {
  return new Promise((resolve) => {
    if (busy) return resolve({ ok: false, error: "a screenshot is already being taken" });
    busy = true;
    const tmp = `${LATEST_FILE}.tmp.jpg`;
    const env = { DISPLAY: ":0", XAUTHORITY, PATH: "/usr/bin:/bin" };
    execFile("nice", ["-n", "10", SCROT, "-o", "-q", "80", tmp], { env, timeout: 20000 }, (err, stdout, stderr) => {
      busy = false;
      if (err) {
        const msg = String(stderr || err.message || "").trim().split("\n").pop().slice(0, 200);
        return resolve({ ok: false, error: `screenshot failed: ${msg || "scrot error"}` });
      }
      try {
        const bytes = fs.statSync(tmp).size;
        fs.renameSync(tmp, LATEST_FILE);
        fs.chmodSync(LATEST_FILE, 0o600);
        const at = new Date();
        saveStatus({ lastShotAt: at.toISOString(), lastBytes: bytes });
        return resolve({ ok: true, bytes, at, blank: bytes < BLANK_BYTES, error: null });
      } catch (e) {
        return resolve({ ok: false, error: `screenshot failed: ${e.message}` });
      }
    });
  });
}

/** A dark screen gives a black picture until about 3 s after it wakes: try again */
async function captureGood() {
  let c = await capture();
  for (let n = 1; n < BLANK_TRIES && c.ok && c.blank; n += 1) {
    log(`screenshot looks blank (${Math.round(c.bytes / 1024)} KB); trying again`);
    await new Promise((r) => setTimeout(r, BLANK_WAIT_MS)); // eslint-disable-line no-await-in-loop
    c = await capture(); // eslint-disable-line no-await-in-loop
  }
  return c;
}

/** The saved latest screenshot, or null */
function latest() {
  const st = loadStatus();
  try {
    const data = fs.readFileSync(LATEST_FILE);
    return { data, at: st.lastShotAt ? new Date(st.lastShotAt) : fs.statSync(LATEST_FILE).mtime };
  } catch (e) {
    return null;
  }
}

function attachmentFor(shot) {
  const d = shot.at;
  const name = `kiosk-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.jpg`;
  return { filename: name, contentType: "image/jpeg", data: shot.data };
}

/**
 * For the daily health email: a fresh shot in screen hours, otherwise the
 * newest saved one. Resolves { attachment, line } (attachment may be null).
 */
async function forReport(now) {
  if (!readSettings().inReport) return { attachment: null, line: null };
  if (inDayHours(now)) {
    const c = await captureGood();
    if (!c.ok) log(c.error);
  }
  const shot = latest();
  if (!shot) return { attachment: null, line: "not available (no screenshot taken yet)" };
  const age = Math.round((now - shot.at) / 60000);
  const blank = shot.data.length < BLANK_BYTES ? ", looks blank (screen off or page loading?)" : "";
  return {
    attachment: attachmentFor(shot),
    line: `attached, taken ${fmtTime(shot.at)}${age > 5 ? ` (${age} min ago)` : ""}${blank}`,
  };
}

/** Take one and email it. Resolves { ok, error, bytes } */
async function shootAndSend(reason, subject) {
  const to = mailSettings.readSettings().email;
  if (!to) return { ok: false, error: "no email address: set it on Settings > EMAIL & UPDATES" };
  const c = await captureGood();
  if (!c.ok) {
    saveStatus({ lastError: c.error, lastErrorAt: new Date().toISOString() });
    return { ok: false, error: c.error };
  }
  const shot = latest();
  const when = fmtTime(c.at);
  const text =
    `Pi-Weather kiosk screen at ${when} (${reason}).\n` +
    `Picture: ${Math.round(c.bytes / 1024)} KB` +
    `${c.blank ? " - looks blank: the screen was off or the page was loading" : ""}.\n\n` +
    `Sent by ${os.hostname()}. Change how often or turn it off: Settings > SCREENSHOTS.\n`;
  const r = await mailer.send(to, subject || `Pi-Weather screen ${when}`, text, [attachmentFor(shot)]);
  if (r.ok) saveStatus({ lastSentAt: new Date().toISOString(), lastError: null, lastErrorAt: null });
  else saveStatus({ lastError: r.error, lastErrorAt: new Date().toISOString() });
  return { ...r, bytes: c.bytes };
}

function bootId() {
  try {
    return fs.readFileSync(BOOT_ID_FILE, "utf8").trim() || null;
  } catch (e) {
    return null;
  }
}

/** At start: was it the Pi or only the app? The first run ever only notes the boot */
function noteStart() {
  const id = bootId();
  const known = loadStatus().bootId;
  if (id && known) restart = known === id ? "app" : "reboot";
  else if (id) saveStatus({ bootId: id });
}

/** The kiosk page reports each load (index.js) */
function kioskLoaded() {
  pageAtS = process.uptime();
}

/** The due hour that a shot at this time also covers, or null */
function coveredSlot(now, every) {
  const hours = slotHours(every);
  if (now.getMinutes() < SLOT_WINDOW_MIN && hours.includes(now.getHours())) return slotKey(now);
  const soon = new Date(now.getTime() + NEAR_SLOT_MIN * 60000);
  return soon.getHours() !== now.getHours() && hours.includes(soon.getHours()) ? slotKey(soon) : null;
}

/** Done with this restart. The boot is noted only now, so a crash before the email does not lose it */
function restartDone(why, patch) {
  if (why) log(`no screenshot after the ${restart === "app" ? "app restart" : "reboot"}: ${why}`);
  restart = null;
  saveStatus({ bootId: bootId(), ...patch });
}

/** The screenshot after a restart. Resolves true while the scheduled ones must wait for it */
async function restartTick() {
  if (!restart) return false;
  const s = readSettings();
  const now = new Date();
  const up = process.uptime(); // not the clock: it can jump after a boot
  const isApp = restart === "app";
  if (!s.every || s.after === "off" || (isApp && s.after !== "any")) {
    restartDone(null);
    return false;
  }
  const sinceLast = now - new Date(loadStatus().lastAppRestartAt || 0);
  if (isApp && sinceLast >= 0 && sinceLast < APP_GAP_MS) {
    restartDone("one was sent less than 30 minutes ago");
    return false;
  }
  // after a reboot the browser has to open the page; after an app restart it is still open
  const ready = isApp ? up >= SETTLE_S : up >= PAGE_WAIT_S || (pageAtS !== null && up - pageAtS >= SETTLE_S);
  if (!ready || up < restartRetryS || busy) return true;
  if (!inDayHours(now)) {
    restartDone("the screen is off at this time");
    return false;
  }
  const at = fmtTime(new Date(now - (isApp ? up : os.uptime()) * 1000));
  const r = await shootAndSend(
    isApp ? `the weather app restarted at ${at}` : `the Pi rebooted at ${at}`,
    isApp ? `Pi-Weather app restarted ${at}` : `Pi-Weather rebooted ${at}`
  );
  if (r.ok) {
    log(`screenshot after the ${isApp ? "app restart" : "reboot"} sent (${Math.round(r.bytes / 1024)} KB)`);
    const slot = coveredSlot(now, s.every);
    restartDone(null, { ...(slot ? { lastSlot: slot } : {}), ...(isApp ? { lastAppRestartAt: now.toISOString() } : {}) });
  } else if (up >= GIVE_UP_S) {
    restartDone(`${r.error}; gave up`);
  } else {
    restartRetryS = up + RETRY_MS / 1000;
    log(`screenshot after the ${isApp ? "app restart" : "reboot"} not sent: ${r.error}; trying again in 5 minutes`);
  }
  return true;
}

async function tick() {
  if (await restartTick()) return;
  const s = readSettings();
  if (!s.every) return;
  const now = new Date();
  if (!slotHours(s.every).includes(now.getHours()) || now.getMinutes() >= SLOT_WINDOW_MIN) return;
  const key = slotKey(now);
  const st = loadStatus();
  if (st.lastSlot === key || Date.now() < retryAt || busy) return;
  const r = await shootAndSend(`every ${s.every} h`);
  if (r.ok) {
    saveStatus({ lastSlot: key });
    retryAt = 0;
    log(`screenshot sent (${Math.round(r.bytes / 1024)} KB)`);
  } else {
    retryAt = Date.now() + RETRY_MS;
    log(`screenshot not sent: ${r.error}; trying again at ${fmtTime(new Date(retryAt))} if still within ${SLOT_WINDOW_MIN} min of the hour`);
  }
}

function emailState() {
  const m = mailSettings.readSettings();
  return { to: m.email, emailStatus: mailSettings.emailStatus() };
}

function publicStatus() {
  const st = loadStatus();
  return {
    lastShotAt: st.lastShotAt || null,
    lastBytes: st.lastBytes || null,
    lastSentAt: st.lastSentAt || null,
    lastError: st.lastError || null,
    lastErrorAt: st.lastErrorAt || null,
  };
}

/** GET /screenshot-settings */
function getShotSettings(req, res) {
  res.set("Cache-Control", "no-store");
  const s = readSettings();
  res.status(200).json({ ...s, slots: slotHours(s.every), choices: EVERY_CHOICES, ...pageExtras(), ...emailState(), status: publicStatus() });
}

/** PUT /screenshot-settings { every, inReport, after } */
function putShotSettings(req, res) {
  res.set("Cache-Control", "no-store");
  const b = req.body || {};
  const after = b.after === undefined ? readSettings().after : b.after;
  if (!EVERY_CHOICES.includes(b.every) || typeof b.inReport !== "boolean" || !AFTER_CHOICES.includes(after)) {
    return res.status(400).json({ message: "Choose how often and whether to add it to the daily report" });
  }
  if ((b.every || b.inReport) && !mailSettings.readSettings().email) {
    return res.status(400).json({ message: "Set an email address on EMAIL & UPDATES first" });
  }
  writeJson(SETTINGS_FILE, { every: b.every, inReport: b.inReport, after });
  const hours = slotHours(b.every);
  log(
    `settings saved: ${b.every ? `every ${b.every} h (${hours.map((h) => fmtTime(new Date(2000, 0, 1, h))).join(", ")})` : "off"}; ` +
      `daily report ${b.inReport ? "with" : "without"} screenshot; after a restart: ${after}`
  );
  const s = readSettings();
  return res.status(200).json({ ...s, slots: hours, choices: EVERY_CHOICES, ...pageExtras(), ...emailState(), status: publicStatus(), saved: true });
}

/** POST /screenshot-settings/now - take one and email it now */
async function sendNow(req, res) {
  res.set("Cache-Control", "no-store");
  if (Date.now() - lastNowAt < NOW_GAP_MS) {
    return res.status(429).json({ ok: false, error: "Wait 30 seconds between screenshots" });
  }
  lastNowAt = Date.now();
  const r = await shootAndSend("sent from Settings");
  log(r.ok ? `screenshot sent from Settings (${Math.round(r.bytes / 1024)} KB)` : `screenshot from Settings failed: ${r.error}`);
  return res.status(r.ok ? 200 : 502).json({ ...r, status: publicStatus() });
}

function start() {
  noteStart();
  setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      await tick();
    } catch (e) {
      log(`schedule error: ${e.message}`);
    }
    ticking = false;
  }, TICK_MS);
}

module.exports = {
  start,
  kioskLoaded,
  forReport,
  getShotSettings,
  putShotSettings,
  sendNow,
  _test: { slotHours, tick, readSettings, EVERY_CHOICES, coveredSlot },
};
