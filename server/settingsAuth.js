/**
 * PIN protection for settings.
 *
 * - The 4-digit PIN is stored hashed (scrypt + random salt) in settings-auth.json,
 *   never in settings.json and never sent to a browser. Set it with: node server/setPin.js
 * - Unlocking gives a short-lived token; every settings change must carry it.
 * - 5 wrong PINs lock unlocking for 5 minutes.
 * - The Tomorrow.io and LocationIQ keys are masked in GET /settings; place-name
 *   lookups go through the Pi (/reverse-geo) so the LocationIQ key stays here.
 * - settings.json, settings-auth.json and weather-cache.json are kept readable
 *   by the server's own user only (mode 600).
 * - Until a PIN is set, settings behave as before (no PIN asked).
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const axios = require("axios");

const SETTINGS_FILE = path.join(__dirname, "../settings.json");
const AUTH_FILE = path.join(__dirname, "../settings-auth.json");
const CACHE_FILE = path.join(__dirname, "../weather-cache.json");

const MAX_TRIES = 5;
const LOCK_MS = parseInt(process.env.SETTINGS_LOCK_MS, 10) || 5 * 60 * 1000;
const TOKEN_MS = parseInt(process.env.SETTINGS_TOKEN_MS, 10) || 10 * 60 * 1000;
const MASK = "••••••••"; // shown instead of secret keys
const SECRET_KEYS = ["weatherApiKey", "reverseGeoApiKey", "airNowApiKey"];
const REVERSE_GEO_BASE =
  process.env.REVERSE_GEO_BASE || "https://us1.locationiq.com";

let failedTries = 0;
let lockedUntil = 0;
const tokens = new Map(); // token -> expiry time
const geoCache = new Map(); // "lat,lon" -> response data

function log(...args) {
  console.log("[settings]", ...args);
}

function makePrivate(file) {
  try {
    if (fs.existsSync(file)) fs.chmodSync(file, 0o600);
  } catch (e) {
    log(`could not set permissions on ${path.basename(file)}: ${e.message}`);
  }
}

function makeFilesPrivate() {
  [SETTINGS_FILE, AUTH_FILE, CACHE_FILE].forEach(makePrivate);
}

function readAuth() {
  try {
    return JSON.parse(fs.readFileSync(AUTH_FILE, "utf8"));
  } catch (e) {
    return null;
  }
}

function hasPin() {
  const a = readAuth();
  return Boolean(a && a.salt && a.hash);
}

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString("hex");
}

/** Used by setPin.js */
function writePin(pin) {
  const salt = crypto.randomBytes(16).toString("hex");
  const data = { salt, hash: hashPin(pin, salt), set: new Date().toISOString() };
  fs.writeFileSync(AUTH_FILE, JSON.stringify(data), { mode: 0o600 });
  makePrivate(AUTH_FILE);
}

function verifyPin(pin) {
  const a = readAuth();
  if (!a) return false;
  const given = Buffer.from(hashPin(pin, a.salt), "hex");
  const stored = Buffer.from(a.hash, "hex");
  return given.length === stored.length && crypto.timingSafeEqual(given, stored);
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
  } catch (e) {
    return null;
  }
}

function pruneTokens() {
  const now = Date.now();
  for (const [t, exp] of tokens) if (exp <= now) tokens.delete(t);
}

function tokenValid(req) {
  pruneTokens();
  const t = req.get("X-Settings-Token");
  return Boolean(t && tokens.has(t));
}

/** GET /settings/auth-status */
function authStatus(req, res) {
  const now = Date.now();
  return res.status(200).json({
    pinSet: hasPin(),
    locked: lockedUntil > now,
    lockedForSec: Math.max(0, Math.ceil((lockedUntil - now) / 1000)),
  });
}

/** POST /settings/unlock  { pin: "1234" } */
function unlock(req, res) {
  const now = Date.now();
  if (!hasPin()) {
    return res.status(200).json({ ok: true, pinSet: false, token: null });
  }
  if (lockedUntil > now) {
    return res
      .status(423)
      .json({ ok: false, locked: true, lockedForSec: Math.ceil((lockedUntil - now) / 1000) });
  }
  const pin = req.body && req.body.pin;
  if (typeof pin === "string" && /^\d{4}$/.test(pin) && verifyPin(pin)) {
    failedTries = 0;
    const token = crypto.randomBytes(24).toString("hex");
    pruneTokens();
    tokens.set(token, now + TOKEN_MS);
    return res.status(200).json({ ok: true, pinSet: true, token, validForSec: TOKEN_MS / 1000 });
  }
  failedTries += 1;
  if (failedTries >= MAX_TRIES) {
    failedTries = 0;
    lockedUntil = now + LOCK_MS;
    log(`${MAX_TRIES} wrong PINs: unlocking blocked for ${LOCK_MS / 1000} s`);
    return res
      .status(423)
      .json({ ok: false, locked: true, lockedForSec: Math.ceil(LOCK_MS / 1000) });
  }
  return res.status(401).json({ ok: false, triesLeft: MAX_TRIES - failedTries });
}

/** POST /settings/lock  — ends the token early (settings closed) */
function lock(req, res) {
  const t = req.get("X-Settings-Token");
  if (t) tokens.delete(t);
  return res.status(204).end();
}

/** Middleware for every settings write: needs a valid token once a PIN is set. */
function requireUnlock(req, res, next) {
  if (!hasPin() || tokenValid(req)) return next();
  return res.status(401).json("Settings are locked: enter the PIN first");
}

/** Middleware: a masked value sent back means "keep the stored key". */
function keepMaskedKeys(req, res, next) {
  const current = readSettings() || {};
  const body = req.body || {};
  if (req.method === "PATCH") {
    if (SECRET_KEYS.includes(body.key) && body.val === MASK) {
      body.val = current[body.key];
    }
  } else {
    SECRET_KEYS.forEach((k) => {
      if (body[k] === MASK) body[k] = current[k];
    });
  }
  // keep files private after the write finishes
  res.on("finish", () => makePrivate(SETTINGS_FILE));
  // the write routes echo the saved settings back: mask the keys in that reply
  const json = res.json.bind(res);
  res.json = (data) => {
    if (data && typeof data === "object" && !Array.isArray(data)) {
      const out = { ...data };
      SECRET_KEYS.forEach((k) => {
        if (out[k]) out[k] = MASK;
      });
      return json(out);
    }
    return json(data);
  };
  return next();
}

/** GET /settings — same as before, with the secret keys masked. */
function getSettingsMasked(req, res) {
  if (!fs.existsSync(SETTINGS_FILE)) {
    return res.status(404).json("settings.json not found!").end();
  }
  const data = readSettings();
  if (!data) return res.status(500).end();
  const out = { ...data };
  SECRET_KEYS.forEach((k) => {
    if (out[k]) out[k] = MASK;
  });
  return res.status(200).json(out).end();
}

/** GET /reverse-geo?lat=..&lon=..  — LocationIQ lookup done by the Pi. */
async function reverseGeo(req, res) {
  const lat = parseFloat(req.query.lat);
  const lon = parseFloat(req.query.lon);
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    return res.status(400).json({ message: "lat and lon are required" });
  }
  const s = readSettings() || {};
  if (!s.reverseGeoApiKey) {
    return res.status(404).json({ message: "Reverse geolocation API key missing!" });
  }
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  if (geoCache.has(key)) return res.status(200).json(geoCache.get(key));
  try {
    const r = await axios.get(
      `${REVERSE_GEO_BASE}/v1/reverse.php?key=${s.reverseGeoApiKey}&lat=${lat}&lon=${lon}&format=json`,
      { timeout: 15000 }
    );
    // pass on only the address: nothing else from LocationIQ reaches the browser
    const out = { address: (r.data && r.data.address) || {} };
    if (geoCache.size > 200) geoCache.clear();
    geoCache.set(key, out);
    return res.status(200).json(out);
  } catch (e) {
    const status = (e.response && e.response.status) || 502;
    // one line, never the key: the page tries again in a few minutes
    console.log(`[geo] place name lookup failed (${e.response ? `HTTP ${e.response.status}` : e.code || e.message})`);
    return res.status(status).json({ message: "Reverse geocode failed" });
  }
}

module.exports = {
  MASK,
  makeFilesPrivate,
  hasPin,
  writePin,
  authStatus,
  unlock,
  lock,
  requireUnlock,
  keepMaskedKeys,
  getSettingsMasked,
  reverseGeo,
};
