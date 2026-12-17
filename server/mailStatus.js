/**
 * Email status for the info screen and /status: is sending set up, and what
 * msmtp's own log says about the last send and today's sends. That log covers
 * every email from the Pi: daily reports, screenshots, tests and the 5 AM
 * update emails.
 *
 * - Read with journalctl as the weather user (in the adm group), at most once
 *   a minute; the info screen asks every 5 s.
 * - /system needs no PIN, so this never returns addresses: only how many
 *   recipients, and any address inside an error message is removed.
 */
const { execFile } = require("child_process");
const mailSettings = require("./mailSettings");

// the override is for tests only; unset on the Pi
const JOURNALCTL = process.env.HEALTH_JOURNALCTL_CMD || "journalctl";
const CACHE_MS = 60 * 1000;
const ADDRESS_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

let cache = { at: 0, value: null };
let pending = null;

function field(line, name) {
  const q = line.match(new RegExp(`\\b${name}='([^']*)'`));
  if (q) return q[1];
  const m = line.match(new RegExp(`\\b${name}=(\\S+)`));
  return m ? m[1] : null;
}

function parseTime(token) {
  // "2026-12-17T09:26:56-07:00" or "...-0700"
  const d = new Date(String(token).replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** One msmtp log line -> { at, ok, recipients, bytes, error } or null */
function parseLine(line) {
  if (!/\bexitcode=/.test(line)) return null;
  const at = parseTime(line.split(" ")[0]);
  if (!at) return null;
  const exit = field(line, "exitcode");
  const ok = exit === "EX_OK";
  const rcpt = field(line, "recipients");
  const size = field(line, "mailsize");
  let error = null;
  if (!ok) {
    error = (field(line, "errormsg") || field(line, "smtpmsg") || exit || "failed")
      .replace(ADDRESS_RE, "(address)")
      .slice(0, 120);
  }
  return {
    at: at.toISOString(),
    ok,
    recipients: rcpt ? rcpt.split(",").filter(Boolean).length : null,
    bytes: size ? parseInt(size, 10) : null,
    error,
  };
}

function readLog() {
  return new Promise((resolve) => {
    execFile(
      JOURNALCTL,
      ["-t", "msmtp", "-n", "300", "-o", "short-iso", "--no-pager", "-q"],
      { timeout: 10000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => resolve(err && !stdout ? null : String(stdout || ""))
    );
  });
}

async function build() {
  const es = mailSettings.emailStatus();
  const text = await readLog();
  const out = { ready: es.ready, reason: es.reason, last: null, today: null, logReadable: text !== null };
  if (text === null) return out;
  const sends = text.split("\n").map(parseLine).filter(Boolean);
  out.last = sends.length ? sends[sends.length - 1] : null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const today = sends.filter((s) => new Date(s.at) >= start);
  out.today = { ok: today.filter((s) => s.ok).length, failed: today.filter((s) => !s.ok).length };
  const fails = today.filter((s) => !s.ok);
  out.lastFailure = fails.length ? fails[fails.length - 1] : null;
  return out;
}

/** Cached for a minute; never throws */
async function get() {
  if (cache.value && Date.now() - cache.at < CACHE_MS) return cache.value;
  if (!pending) {
    pending = build()
      .catch(() => ({ ready: false, reason: "status not available", last: null, today: null, logReadable: false }))
      .then((v) => {
        cache = { at: Date.now(), value: v };
        pending = null;
        return v;
      });
  }
  return pending;
}

module.exports = { get, parseLine };
