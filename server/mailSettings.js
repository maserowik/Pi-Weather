/**
 * Settings > EMAIL & UPDATES
 *
 * - The email address and the daily health email time are kept in
 *   mail-settings.json (git-ignored, readable by the server's user only). Not in
 *   settings.json: the main Settings page replaces that whole file on save.
 * - The Pi's automatic-update settings live in root-owned apt files. They are
 *   read directly (they are world-readable) and changed only through
 *   /usr/local/sbin/pi-weather-updates, which a sudoers rule lets this user run
 *   without a password. That script accepts only fixed words and a checked
 *   address. If it is not installed, the update settings are shown read-only.
 * - Sending needs /etc/msmtprc to be readable by this user (see the README).
 */
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const APP_DIR = path.join(__dirname, "..");
// the MAIL_* overrides are for tests only; unset on the Pi
const FILE = process.env.MAIL_SETTINGS_FILE || path.join(APP_DIR, "mail-settings.json");
const APT_CONF_DIR = process.env.MAIL_APT_CONF_DIR || "/etc/apt/apt.conf.d";
const MSMTPRC = process.env.MAIL_MSMTPRC || "/etc/msmtprc";
const SENDMAIL = process.env.MAIL_SENDMAIL_CMD || "/usr/sbin/sendmail";
const HELPER = process.env.MAIL_UPDATES_HELPER || "/usr/local/sbin/pi-weather-updates";
const HELPER_NO_SUDO = Boolean(process.env.MAIL_UPDATES_NO_SUDO);

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAIL_MODES = ["off", "on-change", "always"];
const DEFAULTS = { email: "", report: { enabled: false, time: "07:00" } };

function log(...args) {
  console.log("[mail]", ...args);
}

const MAX_ADDRESSES = 5;

function validEmail(e) {
  return typeof e === "string" && e.length <= 254 && EMAIL_RE.test(e);
}

/**
 * "a@x.com, b@y.net" -> ["a@x.com", "b@y.net"], or null if any part is not an
 * address, there are more than 5, or the list is empty. Each address is
 * checked on its own, so nothing but addresses and commas can get through.
 */
function parseList(text) {
  if (typeof text !== "string") return null;
  const parts = text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length || parts.length > MAX_ADDRESSES || !parts.every(validEmail)) return null;
  const seen = new Set();
  return parts.filter((p) => {
    const k = p.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Saved form: "a@x.com, b@y.net" */
function formatList(list) {
  return list.join(", ");
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return null;
  }
}

/** Saved address and report time, with defaults filled in */
function readSettings() {
  const s = readJson(FILE) || {};
  const r = s.report || {};
  return {
    email: parseList(s.email) ? formatList(parseList(s.email)) : "",
    report: {
      enabled: r.enabled === true,
      time: TIME_RE.test(r.time || "") ? r.time : DEFAULTS.report.time,
    },
    problems: s.problems === true,
    weekly: Number.isInteger(s.weekly) && s.weekly >= 0 && s.weekly <= 6 ? s.weekly : null,
  };
}

function writeSettings(s) {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
  fs.chmodSync(FILE, 0o600);
}

function readText(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    return null;
  }
}

/** The Pi's update settings, read from the apt files */
function readUpdateSettings() {
  const auto = readText(path.join(APT_CONF_DIR, "20auto-upgrades"));
  const local = readText(path.join(APT_CONF_DIR, "52unattended-upgrades-local")) || "";
  const val = (re, text) => {
    const m = text.match(re);
    return m ? m[1] : null;
  };
  const uu = auto === null ? null : val(/Unattended-Upgrade\s+"(\d+)"/, auto);
  const address = val(/Unattended-Upgrade::Mail\s+"([^"]*)"/, local);
  const report = val(/Unattended-Upgrade::MailReport\s+"([^"]*)"/, local);
  return {
    installed: auto !== null,
    auto: uu === "1",
    reboot: val(/Unattended-Upgrade::Automatic-Reboot\s+"([^"]*)"/, local) === "true",
    mail: address && MAIL_MODES.includes(report) ? report : "off",
    address: address || "",
  };
}

function canRead(file) {
  try {
    fs.accessSync(file, fs.constants.R_OK);
    return true;
  } catch (e) {
    return false;
  }
}

/** Can this user send email? (sendmail present and its settings readable) */
function emailStatus() {
  if (!fs.existsSync(SENDMAIL)) return { ready: false, reason: "msmtp is not installed" };
  if (!canRead(MSMTPRC)) {
    return { ready: false, reason: `${MSMTPRC} is not readable by the weather app (see the README)` };
  }
  return { ready: true, reason: null };
}

function runHelper(args) {
  const cmd = HELPER_NO_SUDO ? HELPER : "sudo";
  const full = HELPER_NO_SUDO ? args : ["-n", HELPER, ...args];
  return new Promise((resolve) => {
    execFile(cmd, full, { timeout: 15000 }, (err, stdout, stderr) => {
      if (!err) return resolve({ ok: true, error: null });
      const msg = String(stderr || err.message || "")
        .trim()
        .split("\n")
        .pop()
        .slice(0, 200);
      resolve({ ok: false, error: msg || "failed" });
    });
  });
}

/** Is the helper installed and allowed by sudo? */
async function helperStatus() {
  if (!fs.existsSync(HELPER)) return { ready: false, reason: "update helper not installed (see the README)" };
  const r = await runHelper(["check"]);
  return r.ok ? { ready: true, reason: null } : { ready: false, reason: `update helper not allowed: ${r.error}` };
}

async function state() {
  const s = readSettings();
  const [helper] = await Promise.all([helperStatus()]);
  // lazy: healthReport needs this module too
  const last = require("./healthReport").getStatus(); // eslint-disable-line global-require
  return {
    email: s.email,
    report: s.report,
    problems: s.problems,
    weekly: s.weekly,
    lastWeekly: require("./weeklyReport").getStatus(), // eslint-disable-line global-require
    updates: readUpdateSettings(),
    emailStatus: emailStatus(),
    helperStatus: helper,
    lastReport: last,
  };
}

/** GET /mail-settings */
async function getMailSettings(req, res) {
  res.set("Cache-Control", "no-store");
  try {
    res.status(200).json(await state());
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
}

/** PUT /mail-settings { email, report: {enabled, time}, updates: {auto, reboot, mail} } */
async function putMailSettings(req, res) {
  res.set("Cache-Control", "no-store");
  const b = req.body || {};
  const raw = typeof b.email === "string" ? b.email.trim() : "";
  const list = raw ? parseList(raw) : [];
  const r = b.report || {};
  const u = b.updates || {};
  if (list === null) {
    return res
      .status(400)
      .json({ message: `Use up to ${MAX_ADDRESSES} email addresses, separated by commas` });
  }
  const email = formatList(list);
  if (typeof r.enabled !== "boolean" || !TIME_RE.test(r.time || "")) {
    return res.status(400).json({ message: "Daily report needs on/off and a time (HH:MM)" });
  }
  if (typeof u.auto !== "boolean" || typeof u.reboot !== "boolean" || !MAIL_MODES.includes(u.mail)) {
    return res.status(400).json({ message: "Update settings are incomplete" });
  }
  // optional, so an older page that does not send them keeps what is saved
  const saved = readSettings();
  const problems = typeof b.problems === "boolean" ? b.problems : saved.problems;
  let weekly = saved.weekly;
  if (b.weekly !== undefined) {
    if (b.weekly !== null && !(Number.isInteger(b.weekly) && b.weekly >= 0 && b.weekly <= 6)) {
      return res.status(400).json({ message: "Weekly summary: off or a day of the week" });
    }
    weekly = b.weekly;
  }
  if (!email && (r.enabled || u.mail !== "off" || problems || weekly !== null)) {
    return res.status(400).json({ message: "Enter an email address first" });
  }

  writeSettings({ email, report: { enabled: r.enabled, time: r.time }, problems, weekly });

  const cur = readUpdateSettings();
  const wantAddress = u.mail === "off" ? "" : list.join(",");
  const changed =
    cur.auto !== u.auto ||
    cur.reboot !== u.reboot ||
    cur.mail !== u.mail ||
    (u.mail !== "off" && cur.address.replace(/\s+/g, "") !== wantAddress);
  let updatesSaved = true;
  let updatesError = null;
  if (changed && !fs.existsSync(HELPER)) {
    updatesSaved = false;
    updatesError = "update helper not installed (see the README)";
  } else if (changed) {
    const h = await runHelper([
      "set",
      u.auto ? "on" : "off",
      u.reboot ? "on" : "off",
      u.mail,
      wantAddress || "-",
    ]);
    updatesSaved = h.ok;
    updatesError = h.ok ? null : h.error;
  }
  log(
    `settings saved: daily report ${r.enabled ? `on at ${r.time}` : "off"}; ` +
      `problem emails ${problems ? "on" : "off"}; ` +
      `weekly summary ${weekly === null ? "off" : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekly]}; ` +
      (changed
        ? updatesSaved
          ? `updates ${u.auto ? "on" : "off"}, reboot ${u.reboot ? "on" : "off"}, update email ${u.mail}`
          : `update settings NOT changed (${updatesError})`
        : "update settings unchanged")
  );
  const out = await state();
  return res.status(200).json({ ...out, saved: true, updatesSaved, updatesError });
}

module.exports = {
  readSettings,
  readUpdateSettings,
  emailStatus,
  validEmail,
  parseList,
  formatList,
  getMailSettings,
  putMailSettings,
  SENDMAIL,
};
