/**
 * Air Quality Index from AirNow (U.S. EPA), measured by monitors near home.
 *
 * - Needs a free AirNow API key (Settings: AIR QUALITY API KEY). Without one,
 *   nothing is fetched and the page shows no AQI.
 * - Uses /aq/observation/current/ziplatlong/ (the old latLong service was
 *   retired on 2026-09-30). It returns one row per pollutant measured nearby
 *   (nowcastAQI, aqiCategoryName, parameterName, siteName, hourObserved...);
 *   the overall AQI is the worst (highest) of them.
 * - Readings are hourly, so this asks once an hour (35 min past, when the new
 *   hour's readings are in) and keeps the last answer if a request fails.
 *   AirNow allows 500 requests an hour per key; this uses 1.
 */
const fs = require("fs");
const path = require("path");
const axios = require("axios");

const SETTINGS_FILE = path.join(__dirname, "../settings.json");
const AIRNOW_BASE = process.env.AIRNOW_API_BASE || "https://www.airnowapi.org";
const FIRST_CHECK_MS = 90 * 1000; // after start, once the Pi has settled
const CHECK_MINUTE = 35; // readings for the hour are in by about :30
const STALE_MS = 3 * 60 * 60 * 1000; // a reading older than 3 h is not shown

let state = null; // { aqi, category, pollutant, site, area, observed, checkedAt, error }
let lastError = null;

function log(...args) {
  console.log("[aqi]", ...args);
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
  } catch (e) {
    return {};
  }
}

/** EPA category for an AQI value (the new service no longer sends a number) */
function categoryOf(aqi) {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Unhealthy for Sensitive Groups";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "Very Unhealthy";
  return "Hazardous";
}

/** The worst pollutant's reading, or null when there are no readings */
function summarize(rows) {
  const valid = (Array.isArray(rows) ? rows : []).filter((r) =>
    Number.isFinite(Number(r && r.nowcastAQI))
  );
  if (!valid.length) return null;
  const worst = valid.reduce((a, b) =>
    Number(b.nowcastAQI) > Number(a.nowcastAQI) ? b : a
  );
  const aqi = Math.round(Number(worst.nowcastAQI));
  return {
    aqi,
    category: worst.aqiCategoryName || categoryOf(aqi),
    pollutant: worst.parameterName || "",
    site: worst.siteName || "",
    area: worst.reportingAreaName || "",
    observed: `${worst.dateObserved || ""} ${worst.hourObserved || ""} ${worst.localTimeZone || ""}`.trim(),
  };
}

async function check() {
  const s = readSettings();
  const key = s.airNowApiKey;
  if (!key) {
    state = null;
    return;
  }
  const lat = parseFloat(s.startingLat);
  const lon = parseFloat(s.startingLon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    lastError = "no home location in Settings";
    return;
  }
  try {
    const res = await axios.get(`${AIRNOW_BASE}/aq/observation/current/ziplatlong/`, {
      params: {
        format: "application/json",
        latitude: lat.toFixed(4),
        longitude: lon.toFixed(4),
        API_KEY: key,
      },
      timeout: 20000,
    });
    const summary = summarize(res.data);
    if (!summary) {
      lastError = "no readings near home this hour";
      log(lastError);
      return; // keep the last good reading
    }
    const changed = !state || state.aqi !== summary.aqi;
    state = { ...summary, checkedAt: new Date().toISOString() };
    lastError = null;
    if (changed) {
      log(`AQI ${state.aqi} ${state.category} (${state.pollutant}, ${state.site}, ${state.observed})`);
    }
  } catch (e) {
    // never log the URL: it carries the key
    const status = e.response ? `HTTP ${e.response.status}` : e.code || e.message;
    lastError = status === "HTTP 401" ? "API key not accepted (HTTP 401)" : `request failed (${status})`;
    log(lastError);
  }
}

/** ms until the next hh:35 */
function msToNextCheck(now = new Date()) {
  const next = new Date(now);
  next.setMinutes(CHECK_MINUTE, 0, 0);
  if (next <= now) next.setHours(next.getHours() + 1);
  return next - now;
}

function schedule() {
  setTimeout(async () => {
    await check();
    schedule();
  }, msToNextCheck());
}

function start() {
  setTimeout(check, FIRST_CHECK_MS);
  schedule();
}

/** Ask again now, e.g. right after the key is saved in Settings */
function refresh() {
  return check();
}

/** For the page and the info screen; null when there is no key */
function getStatus() {
  if (!readSettings().airNowApiKey) return null;
  const fresh =
    state && Date.now() - Date.parse(state.checkedAt) < STALE_MS ? state : null;
  return { reading: fresh, error: lastError };
}

/** GET /air-quality */
function getAirQuality(req, res) {
  res.set("Cache-Control", "no-store");
  res.json(getStatus());
}

module.exports = { start, refresh, getStatus, getAirQuality, summarize, categoryOf, msToNextCheck };
