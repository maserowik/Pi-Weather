/**
 * Earthquakes from the U.S. Geological Survey (USGS), magnitude 2.5 and up in
 * the past day, worldwide.
 *
 * - Free, no key: https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php
 *   The feed is updated every minute; this asks every 10 minutes. The file is
 *   about 35 KB (measured Dec 11, 2026: 47 quakes worldwide).
 * - The Pi keeps only what the page needs: the 30 quakes nearest home, each
 *   with magnitude, place, time, position, and distance/direction from home.
 *   So the browser gets a few KB, not the whole list.
 * - If a request fails, the last list is kept (and logged once).
 */
const fs = require("fs");
const path = require("path");
const axios = require("axios");

const SETTINGS_FILE = path.join(__dirname, "../settings.json");
const USGS_BASE = process.env.USGS_API_BASE || "https://earthquake.usgs.gov";
const FEED = "/earthquakes/feed/v1.0/summary/2.5_day.geojson";
const FIRST_CHECK_MS = 60 * 1000; // after start, once the Pi has settled
const CHECK_MS = 10 * 60 * 1000;
const KEEP = 30; // nearest to home
const DAY_MS = 24 * 60 * 60 * 1000;
const EARTH_MI = 3958.8;
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

let quakes = []; // [{ id, mag, place, time, lat, lon, distMi, dir }]
let checkedAt = null;
let lastError = null;

function log(...args) {
  console.log("[quakes]", ...args);
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
  } catch (e) {
    return {};
  }
}

const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in miles */
function distanceMi(lat1, lon1, lat2, lon2) {
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * EARTH_MI * Math.asin(Math.sqrt(a));
}

/** 8-point compass direction from point 1 toward point 2 */
function direction(lat1, lon1, lat2, lon2) {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x =
    Math.cos(rad(lat1)) * Math.sin(rad(lat2)) -
    Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return COMPASS[Math.round(bearing / 45) % 8];
}

/**
 * GeoJSON features -> the nearest quakes to home, nearest first
 *
 * @param {Object} geojson USGS feed
 * @param {Number} homeLat
 * @param {Number} homeLon
 * @param {Number} now ms
 * @returns {Array} quakes
 */
function summarize(geojson, homeLat, homeLon, now = Date.now()) {
  const features = (geojson && Array.isArray(geojson.features) && geojson.features) || [];
  return features
    .map((f) => {
      const p = f.properties || {};
      const c = (f.geometry && f.geometry.coordinates) || [];
      const lon = Number(c[0]);
      const lat = Number(c[1]);
      const mag = typeof p.mag === "number" ? p.mag : NaN; // Number(null) would be 0
      if (![lat, lon, mag, Number(p.time)].every(Number.isFinite)) return null;
      return {
        id: String(f.id || `${p.time}`),
        mag: Math.round(mag * 10) / 10,
        place: String(p.place || ""),
        time: Number(p.time),
        lat: Math.round(lat * 1000) / 1000,
        lon: Math.round(lon * 1000) / 1000,
        distMi: Math.round(distanceMi(homeLat, homeLon, lat, lon)),
        dir: direction(homeLat, homeLon, lat, lon),
      };
    })
    .filter((q) => q && now - q.time <= DAY_MS)
    .sort((a, b) => a.distMi - b.distMi)
    .slice(0, KEEP);
}

async function check() {
  const s = readSettings();
  const lat = parseFloat(s.startingLat);
  const lon = parseFloat(s.startingLon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    lastError = "no home location in Settings";
    return;
  }
  try {
    const res = await axios.get(`${USGS_BASE}${FEED}`, {
      timeout: 20000,
      headers: { "User-Agent": "pi-weather-station" },
    });
    quakes = summarize(res.data, lat, lon);
    checkedAt = new Date().toISOString();
    if (lastError) log("feed working again");
    lastError = null;
  } catch (e) {
    const status = e.response ? `HTTP ${e.response.status}` : e.code || e.message;
    const msg = `request failed (${status})`;
    if (msg !== lastError) log(msg, "- keeping the last list");
    lastError = msg;
  }
}

function start() {
  setTimeout(() => {
    check();
    setInterval(check, CHECK_MS);
  }, FIRST_CHECK_MS);
}

/** Ask again now, e.g. after the home location changes in Settings */
function refresh() {
  return check();
}

/** GET /earthquakes — quakes older than a day drop out even between checks */
function getEarthquakes(req, res) {
  res.set("Cache-Control", "no-store");
  const now = Date.now();
  res.json({
    quakes: quakes.filter((q) => now - q.time <= DAY_MS),
    checkedAt,
    error: lastError,
  });
}

/** Short status for the daily health email */
function getStatus() {
  const now = Date.now();
  const day = quakes.filter((q) => now - q.time <= DAY_MS);
  return { count: day.length, nearest: day[0] || null, checkedAt, error: lastError };
}

module.exports = { start, refresh, getEarthquakes, getStatus, summarize, distanceMi, direction };
