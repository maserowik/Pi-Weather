/**
 * Kiosk screen on/off, set in Settings > SCREEN (it used to be two crontab
 * lines with fixed times).
 *
 * - Schedule: off at one time, on at another (half-hour steps, may cross
 *   midnight), or Always on.
 * - Checked once a minute, but it only acts at the switch times, with the same
 *   xset commands the crontab used: at night off, and off again 2 minutes
 *   after a touch; in the morning on and kept on. When the app starts inside
 *   the off hours (e.g. after a night reboot) it turns the screen off then.
 * - Turn off now / Turn on now: until the next switch time.
 * - Runs xset as this user (the same user as the screen); no sudo.
 * - Scheduled screenshots follow these hours (see screenshots.js).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");

const APP_DIR = path.join(__dirname, "..");
// the overrides are for tests only; unset on the Pi
const SETTINGS_FILE = process.env.SCREEN_SETTINGS_FILE || path.join(APP_DIR, "screen-settings.json");
const XSET = process.env.SCREEN_XSET_CMD || "/usr/bin/xset";
const XAUTHORITY = process.env.SHOT_XAUTHORITY || path.join(os.homedir(), ".Xauthority");
const TICK_MS = Number(process.env.SCREEN_TICK_MS) || 60 * 1000;

const TIME_RE = /^([01]\d|2[0-3]):(00|30)$/;
const DEFAULTS = { mode: "schedule", offTime: "23:00", onTime: "06:00" };
const MODES = ["schedule", "always"];

let lastWanted = null; // what the schedule wanted at the last check
let state = { screen: null, since: null, by: null, error: null };

function log(...args) {
  console.log("[screen-power]", ...args);
}

function readSettings() {
  let s = {};
  try {
    s = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
  } catch (e) {
    s = {};
  }
  return {
    mode: MODES.includes(s.mode) ? s.mode : DEFAULTS.mode,
    offTime: TIME_RE.test(s.offTime || "") ? s.offTime : DEFAULTS.offTime,
    onTime: TIME_RE.test(s.onTime || "") ? s.onTime : DEFAULTS.onTime,
  };
}

const minutes = (t) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const label = (t) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Is the screen meant to be off at this time? */
function isOffTime(d, s = readSettings()) {
  if (s.mode === "always") return false;
  const off = minutes(s.offTime);
  const on = minutes(s.onTime);
  if (off === on) return false;
  const t = d.getHours() * 60 + d.getMinutes();
  return off < on ? t >= off && t < on : t >= off || t < on;
}

/**
 * Whole hours a screenshot is due, every N hours from the on time while the
 * screen is on (Always on: from 6 AM, round the clock).
 */
function shotHours(every, s = readSettings()) {
  if (!every) return [];
  const start = s.mode === "always" ? 6 : Math.ceil(minutes(s.onTime) / 60) % 24;
  const out = [];
  for (let k = 0; k * every < 24; k += 1) {
    const h = (start + k * every) % 24;
    if (!isOffTime(new Date(2000, 0, 1, h, 0), s)) out.push(h);
    else if (s.mode !== "always" && k > 0) break; // reached the off hours
  }
  return out;
}

function xset(args) {
  return new Promise((resolve) => {
    execFile(XSET, args, { env: { DISPLAY: ":0", XAUTHORITY, PATH: "/usr/bin:/bin" }, timeout: 10000 }, (err, stdout, stderr) =>
      resolve(err ? { ok: false, error: String(stderr || err.message).trim().split("\n").pop().slice(0, 160) } : { ok: true, out: String(stdout || "") })
    );
  });
}

/** Turn the screen on or off, with the commands the crontab used */
async function apply(want, by) {
  const steps =
    want === "off"
      ? [["+dpms"], ["dpms", "0", "0", "120"], ["dpms", "force", "off"]]
      : [["dpms", "force", "on"], ["-dpms"]];
  for (const args of steps) {
    // eslint-disable-next-line no-await-in-loop
    const r = await xset(args);
    if (!r.ok) {
      state = { ...state, error: `xset ${args.join(" ")}: ${r.error}` };
      log(`could not turn the screen ${want}: ${r.error}`);
      return false;
    }
  }
  state = { screen: want, since: new Date().toISOString(), by, error: null };
  log(`screen ${want} (${by})`);
  return true;
}

async function tick() {
  const s = readSettings();
  const want = isOffTime(new Date(), s) ? "off" : "on";
  if (lastWanted === null) {
    lastWanted = want;
    // at start: only act if it should be off (the screen is on after a boot);
    // turning "on" is the normal state and would undo a touch-wake at night
    if (want === "off") await apply("off", "schedule, app started in the off hours");
    else state = { ...state, screen: state.screen || "on", by: state.by || "schedule" };
    return;
  }
  if (want !== lastWanted) {
    lastWanted = want;
    await apply(want, `schedule ${want === "off" ? label(s.offTime) : label(s.onTime)}`);
  }
}

function publicState() {
  const s = readSettings();
  return { ...s, now: state, shotHoursEvery: Object.fromEntries([1, 2, 3, 4, 6, 8, 12].map((n) => [n, shotHours(n, s)])) };
}

/** GET /screen-settings */
function getScreenSettings(req, res) {
  res.set("Cache-Control", "no-store");
  res.status(200).json(publicState());
}

/** PUT /screen-settings { mode, offTime, onTime } */
async function putScreenSettings(req, res) {
  res.set("Cache-Control", "no-store");
  const b = req.body || {};
  if (!MODES.includes(b.mode) || !TIME_RE.test(b.offTime || "") || !TIME_RE.test(b.onTime || "")) {
    return res.status(400).json({ message: "Choose Schedule or Always on, and two times on the half hour" });
  }
  if (b.mode === "schedule" && b.offTime === b.onTime) {
    return res.status(400).json({ message: "The off and on times must differ" });
  }
  const tmp = `${SETTINGS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ mode: b.mode, offTime: b.offTime, onTime: b.onTime }, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, SETTINGS_FILE);
  log(`settings saved: ${b.mode === "always" ? "always on" : `off ${label(b.offTime)}, on ${label(b.onTime)}`}`);
  // apply the new schedule now if it changes what the screen should be
  const want = isOffTime(new Date()) ? "off" : "on";
  // before the first check the screen is on (normal); only act on a real change
  const changed = lastWanted === null ? want === "off" : want !== lastWanted;
  lastWanted = want;
  if (changed) await apply(want, "new settings");
  return res.status(200).json({ ...publicState(), saved: true });
}

/** POST /screen-settings/now { screen: "on" | "off" } - until the next switch time */
async function screenNow(req, res) {
  res.set("Cache-Control", "no-store");
  const want = req.body && req.body.screen;
  if (want !== "on" && want !== "off") return res.status(400).json({ message: "on or off" });
  const ok = await apply(want, "turned from Settings");
  return res.status(ok ? 200 : 502).json({ ...publicState(), ok });
}

function start() {
  setTimeout(() => tick().catch((e) => log(`error: ${e.message}`)), 15 * 1000);
  setInterval(() => tick().catch((e) => log(`error: ${e.message}`)), TICK_MS);
}

module.exports = {
  start,
  isOffTime,
  shotHours,
  readSettings,
  getScreenSettings,
  putScreenSettings,
  screenNow,
  _test: { tick, minutes },
};
