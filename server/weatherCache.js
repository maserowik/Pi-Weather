/**
 * Server-side Tomorrow.io cache.
 *
 * The Pi fetches weather on a clock-aligned schedule and every browser reads it
 * from here (GET /weather), so the number of open screens does not change how
 * many Tomorrow.io calls are made.
 *
 * Schedule (home location):
 *   current conditions  every 5 minutes (:00, :05, ... :55)
 *   24 hour forecast    every hour at :00
 *   5 day forecast      every 6 hours (00:00, 06:00, 12:00, 18:00)
 *
 * A budget guard counts every call and stops below Tomorrow.io's free plan
 * limits (25/hour, 500/day). Counters and cached data are saved to disk so a
 * restart does not reset them.
 */
const fs = require("fs");
const path = require("path");
const axios = require("axios");

const SETTINGS_FILE = path.join(__dirname, "../settings.json");
const STATE_FILE = path.join(__dirname, "../weather-cache.json");

// Test hooks only; unset in normal use.
const API_BASE = process.env.WEATHER_API_BASE || "https://api.tomorrow.io";
const SLOT_MS = parseInt(process.env.WEATHER_SLOT_MS, 10) || 5 * 60 * 1000;

const HOUR_LIMIT = parseInt(process.env.WEATHER_HOUR_LIMIT, 10) || 22; // Tomorrow.io free: 25
const DAY_LIMIT = parseInt(process.env.WEATHER_DAY_LIMIT, 10) || 470; // Tomorrow.io free: 500
// without a limit, one answer that never comes would stop the whole schedule
const TIMEOUT_MS = parseInt(process.env.WEATHER_TIMEOUT_MS, 10) || 20 * 1000;
const CALL_SPACING_MS = 500; // stay well under 3 requests/second
const AWAY_TTL_MS = 10 * 60 * 1000; // cache for map taps away from home
const SLOT_DELAY_MS = 2000; // fetch 2 s after each 5 minute mark
const TREND_KEEP_MS = 25 * 60 * 60 * 1000; // temperature history: trend arrow, today so far, vs yesterday
const DAY_MS = 24 * 60 * 60 * 1000;
const YESTERDAY_SLACK_MS = 15 * 60 * 1000; // "24 hours ago" may be 15 min either way
const TODAY_START_SLACK_MS = 30 * 60 * 1000; // history must reach back to about midnight
// trend: average of the readings 50-70 min before the newest, against the average
// of the newest 10 min, so one odd reading (Tomorrow.io jumps 2-3° now and then)
// moves the arrow about 1°, not 3°
const TREND_MIN_MS = 50 * 60 * 1000;
const TREND_MAX_MS = 70 * 60 * 1000;
const TREND_NOW_MS = 10 * 60 * 1000;
const TREND_FRESH_MS = 15 * 60 * 1000; // newest reading must be this recent
const SLOTS_PER_HOUR = 12; // 12 x 5 min; lines up with real hours
const ALERT_FAST_MS = SLOT_MS / 5; // 1 minute while an NWS alert is active
const ALERT_FAST_DELAY_MS = ALERT_FAST_MS / 6; // 10 s past each minute, clear of the 5 min tick

const TYPES = {
  current: {
    timesteps: "current",
    fields: [
      "temperature",
      "humidity",
      "windSpeed",
      "windDirection",
      "precipitationIntensity",
      "precipitationType",
      "precipitationProbability",
      "cloudCover",
      "weatherCode",
      "temperatureApparent",
      "uvIndex",
    ],
    endMs: null,
  },
  hourly: {
    timesteps: "1h",
    fields: [
      "temperature",
      "precipitationProbability",
      "precipitationIntensity",
      "windSpeed",
      "windGust",
      "humidity",
      "dewPoint",
      "uvIndex",
      "cloudCover",
    ],
    endMs: 23 * 60 * 60 * 1000,
  },
  daily: {
    timesteps: "1d",
    fields: [
      "temperature", // daily: the high (checked Dec 14: equals temperatureMax)
      "temperatureMin", // daily low, for the 5-day chart; same request, no extra call
      "precipitationProbability",
      "precipitationIntensity",
      "windSpeed",
      "windGust",
      "humidity",
      "dewPoint",
      "uvIndex",
      "cloudCoverAvg",
    ],
    endMs: 4 * 24 * 60 * 60 * 1000,
  },
};

let state = {
  hourKey: null,
  hourCount: 0,
  dayKey: null,
  dayCount: 0,
  entries: {}, // "lat,lon" -> { current: {data, at, sig}, hourly: ..., daily: ... }
  alerts: { list: [], at: 0, homeKey: null },
};
let alertMode = "5min";
let ipHome = null;
let callChain = Promise.resolve();
const inFlight = {};
let onScheduledCalls = null; // dayLog counts the scheduled calls per day

function log(...args) {
  console.log("[weather]", ...args);
}

function loadState() {
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    state = { ...state, ...saved, entries: saved.entries || {} };
  } catch (e) {
    // no saved state yet
  }
}

function saveState() {
  try {
    const tmp = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(tmp, STATE_FILE);
  } catch (e) {
    log("could not save state:", e.message);
  }
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
  } catch (e) {
    return {};
  }
}

function keyFor(lat, lon) {
  return `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
}

async function getHome() {
  const { startingLat, startingLon } = readSettings();
  if (startingLat && startingLon) {
    return { lat: parseFloat(startingLat), lon: parseFloat(startingLon) };
  }
  if (!ipHome) {
    try {
      const res = await axios.get("https://ipapi.co/json/", { timeout: TIMEOUT_MS });
      ipHome = { lat: res.data.latitude, lon: res.data.longitude };
    } catch (e) {
      log("could not get location from IP:", e.message);
    }
  }
  return ipHome;
}

/** Roll the hour/day counters over when Tomorrow.io's windows reset (UTC). */
function rollWindows(now = new Date()) {
  const iso = now.toISOString();
  const hourKey = iso.slice(0, 13);
  const dayKey = iso.slice(0, 10);
  if (state.hourKey !== hourKey) {
    state.hourKey = hourKey;
    state.hourCount = 0;
  }
  if (state.dayKey !== dayKey) {
    state.dayKey = dayKey;
    state.dayCount = 0;
  }
}

/** Calls still reserved for the home schedule in this hour and this UTC day. */
function scheduledReserve(now = new Date()) {
  const slotIndex = Math.floor(now.getTime() / SLOT_MS);
  const slotsLeftHour = SLOTS_PER_HOUR - 1 - (slotIndex % SLOTS_PER_HOUR);
  const msLeftDay = 24 * 60 * 60 * 1000 - (now.getTime() % (24 * 60 * 60 * 1000));
  const dayReserve =
    Math.ceil(msLeftDay / SLOT_MS) +
    Math.ceil(msLeftDay / (60 * 60 * 1000)) +
    Math.ceil(msLeftDay / (6 * 60 * 60 * 1000));
  return { hour: slotsLeftHour, day: dayReserve };
}

/**
 * Whether one more Tomorrow.io call is allowed.
 *
 * @param {Boolean} scheduled true for the home schedule, false for map taps
 */
function budgetAllows(scheduled) {
  rollWindows();
  if (scheduled) {
    return state.hourCount < HOUR_LIMIT && state.dayCount < DAY_LIMIT;
  }
  const reserve = scheduledReserve();
  return (
    state.hourCount + 1 <= HOUR_LIMIT - reserve.hour &&
    state.dayCount + 1 <= DAY_LIMIT - reserve.day
  );
}

/** Space outbound calls so bursts never exceed the per-second limit. */
function spaced(fn) {
  const run = callChain.then(fn);
  callChain = run
    .catch(() => {})
    .then(() => new Promise((r) => setTimeout(r, CALL_SPACING_MS)));
  return run;
}

async function callTomorrow(type, lat, lon, scheduled) {
  const { weatherApiKey } = readSettings();
  if (!weatherApiKey) {
    throw new Error("Missing weather API key");
  }
  if (!budgetAllows(scheduled)) {
    const err = new Error("Weather call budget reached; using saved data");
    err.budget = true;
    throw err;
  }
  const t = TYPES[type];
  let url =
    `${API_BASE}/v4/timelines?location=${lat}%2C${lon}` +
    `&fields=${t.fields.join("%2c")}&timesteps=${t.timesteps}` +
    `&apikey=${weatherApiKey}`;
  if (t.endMs) {
    url += `&endTime=${new Date(Date.now() + t.endMs).toISOString()}`;
  }
  rollWindows();
  state.hourCount += 1;
  state.dayCount += 1;
  saveState();
  try {
    const res = await spaced(() => axios.get(url, { timeout: TIMEOUT_MS }));
    return res.data;
  } catch (e) {
    if (e.response && e.response.status === 429) {
      // Tomorrow.io says we are over: stop for the rest of this hour.
      state.hourCount = Math.max(state.hourCount, HOUR_LIMIT);
      saveState();
      log(`429 from Tomorrow.io for ${type}; pausing calls until next hour`);
    }
    throw e;
  }
}

/** Fetch one type for one place and store it. Deduplicates concurrent requests. */
function fetchInto(type, lat, lon, scheduled) {
  const key = keyFor(lat, lon);
  const flightKey = `${key}|${type}`;
  if (inFlight[flightKey]) {
    return inFlight[flightKey];
  }
  const p = callTomorrow(type, lat, lon, scheduled)
    .then((data) => {
      const entry = state.entries[key] || (state.entries[key] = {});
      entry[type] = { data, at: Date.now(), sig: fieldSig(type) };
      if (type === "current") {
        recordTemp(entry, data);
      }
      saveState();
      return data;
    })
    .finally(() => {
      delete inFlight[flightKey];
    });
  inFlight[flightKey] = p;
  return p;
}

/** Keep the last 2 hours of current temperatures (deg C) for the trend arrow. */
function recordTemp(entry, data) {
  const t = data?.data?.timelines?.[0]?.intervals?.[0]?.values?.temperature;
  if (typeof t !== "number") return;
  const now = Date.now();
  const hist = (entry.tempHistory || []).filter((h) => now - h.at <= TREND_KEEP_MS);
  hist.push({ at: now, t });
  entry.tempHistory = hist;
}

/**
 * Temperature change over about the last hour, today's low/high so far, and the
 * reading 24 hours ago.
 *
 * @returns {Object|null} null when there is no recent reading; changeC/minutes are
 *   null without a reading from about an hour ago, yesterdayC without one from 24 h ago
 */
function tempTrend(entry, now = Date.now()) {
  const hist = (entry && entry.tempHistory) || [];
  const latest = hist[hist.length - 1];
  if (!latest || now - latest.at > TREND_FRESH_MS) return null;
  const avg = (list) => ({
    t: list.reduce((s, h) => s + h.t, 0) / list.length,
    at: list.reduce((s, h) => s + h.at, 0) / list.length,
  });
  const then = hist.filter((h) => {
    const age = latest.at - h.at;
    return age >= TREND_MIN_MS && age <= TREND_MAX_MS;
  });
  const recent = hist.filter((h) => latest.at - h.at <= TREND_NOW_MS);
  const best = then.length ? avg(then) : null;
  const cur = avg(recent); // always holds the newest reading
  const r2 = (c) => Math.round(c * 100) / 100;

  // today so far: readings since local midnight
  const midnight = new Date(latest.at);
  midnight.setHours(0, 0, 0, 0);
  const today = hist.filter((h) => h.at >= midnight.getTime());
  const temps = today.map((h) => h.t);

  // 24 hours ago, closest reading within 15 minutes
  let yest = null;
  for (const h of hist) {
    const off = Math.abs(latest.at - h.at - DAY_MS);
    if (off > YESTERDAY_SLACK_MS) continue;
    if (!yest || off < Math.abs(latest.at - yest.at - DAY_MS)) yest = h;
  }

  return {
    changeC: best ? r2(cur.t - best.t) : null,
    minutes: best ? Math.round((cur.at - best.at) / 60000) : null,
    latestC: r2(latest.t),
    todayLowC: temps.length ? r2(Math.min(...temps)) : null,
    todayHighC: temps.length ? r2(Math.max(...temps)) : null,
    // true when the readings go back to about midnight, so "so far" is the whole day
    todayComplete: today.length > 0 && today[0].at - midnight.getTime() <= TODAY_START_SLACK_MS,
    yesterdayC: yest ? r2(yest.t) : null,
  };
}

/** Field list signature: cached data from an older field list counts as stale. */
function fieldSig(type) {
  return TYPES[type].fields.join(",");
}

function isCurrentSig(item, type) {
  return item && item.sig === fieldSig(type);
}

const NWS_BASE = process.env.NWS_API_BASE || "https://api.weather.gov";

/** Active National Weather Service alerts for home. Free, no key, not budgeted. */
async function refreshAlerts(home) {
  try {
    const res = await axios.get(
      `${NWS_BASE}/alerts/active?point=${home.lat.toFixed(4)},${home.lon.toFixed(4)}`,
      {
        headers: {
          "User-Agent": "(pi-weather-station, home kiosk)",
          Accept: "application/geo+json",
        },
        timeout: 15000,
      }
    );
    const list = (res.data.features || []).map((f) => {
      const p = f.properties || {};
      return {
        id: p.id,
        event: p.event,
        severity: p.severity,
        urgency: p.urgency,
        certainty: p.certainty,
        headline: p.headline,
        onset: p.onset || p.effective,
        ends: p.ends || p.expires,
        sender: p.senderName,
        areaDesc: p.areaDesc,
        // full text for the tap-to-read view (same NWS request, no extra calls)
        description: p.description,
        instruction: p.instruction,
      };
    });
    state.alerts = { list, at: Date.now(), homeKey: keyFor(home.lat, home.lon) };
  } catch (e) {
    log("NWS alerts fetch failed (keeping last):", e.message);
  }
  const mode = activeAlerts().length ? "1min" : "5min";
  if (mode !== alertMode) {
    alertMode = mode;
    log(
      mode === "1min"
        ? `NWS: ${activeAlerts().length} alert(s) active, checking every minute`
        : "NWS: no active alerts, back to 5-minute checks"
    );
  }
  logAlertChanges();
}

// ids of the alerts already written to the log in full, and their names
const loggedAlerts = new Map();

/** Local time for the log, e.g. "Tue 11:11 PM" */
function logTime(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "?"
    : d.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
}

/**
 * Write each new alert to the log in full (one line per line of text, tagged
 * [nws]), and one line when an alert ends or the NWS drops it. Uses the data
 * already downloaded: no extra requests.
 */
function logAlertChanges() {
  const active = activeAlerts();
  const nwsLog = (text) => console.log(`[nws] ${text}`);
  const block = (label, text) =>
    String(text || "")
      .split("\n")
      .forEach((line, i) => nwsLog(`  ${i === 0 && label ? `${label}: ` : ""}${line}`));

  active.forEach((a) => {
    const key = a.id || `${a.event}|${a.onset}|${a.ends}`;
    if (loggedAlerts.has(key)) return;
    loggedAlerts.set(key, `${a.event} (${a.sender || "NWS"})`);
    nwsLog(
      `NEW ${a.event} | ${[a.severity, a.urgency, a.certainty].filter(Boolean).join(", ")} | ` +
        `${logTime(a.onset)} to ${a.ends ? logTime(a.ends) : "until further notice"} | ${a.sender || "NWS"}`
    );
    if (a.headline) block("Headline", a.headline);
    if (a.areaDesc) block("Areas", a.areaDesc);
    if (a.description) block("", a.description);
    if (a.instruction) block("What to do", a.instruction);
  });

  const activeKeys = new Set(active.map((a) => a.id || `${a.event}|${a.onset}|${a.ends}`));
  [...loggedAlerts.keys()].forEach((key) => {
    if (activeKeys.has(key)) return;
    nwsLog(`ENDED ${loggedAlerts.get(key)}`);
    loggedAlerts.delete(key);
  });
}

/** Alerts whose end time has not passed (alerts with no end time count as active). */
function activeAlerts(now = Date.now()) {
  return (state.alerts.list || []).filter((a) => {
    if (!a.ends) return true;
    const t = Date.parse(a.ends);
    return Number.isNaN(t) || t > now;
  });
}

/**
 * Minute checks while an alert is active. The 5 minute marks are skipped because
 * the regular tick already checks then; with nothing active this does nothing.
 */
function scheduleAlertMinute() {
  const now = Date.now();
  const next = Math.ceil((now + 1) / ALERT_FAST_MS) * ALERT_FAST_MS;
  setTimeout(async () => {
    try {
      const minuteIndex = Math.floor(Date.now() / ALERT_FAST_MS);
      if (minuteIndex % 5 !== 0 && activeAlerts().length) {
        const home = await getHome();
        if (home) {
          await refreshAlerts(home);
          saveState();
        }
      }
    } catch (e) {
      log("NWS minute check failed:", e.message);
    } finally {
      scheduleAlertMinute();
    }
  }, next - now + ALERT_FAST_DELAY_MS);
}

/** GET /alerts. Only unexpired alerts; refetches right away if home has moved. */
async function getAlerts(req, res) {
  const home = await getHome();
  if (home && state.alerts.homeKey !== keyFor(home.lat, home.lon)) {
    await refreshAlerts(home);
    saveState();
  }
  return res.status(200).json({ list: activeAlerts(), at: state.alerts.at });
}

function prune(homeKey) {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const key of Object.keys(state.entries)) {
    if (key === homeKey) continue;
    const e = state.entries[key];
    const newest = Math.max(...Object.values(e).map((v) => v.at || 0));
    if (newest < cutoff) delete state.entries[key];
  }
}

/** One scheduled tick for the home location. */
async function tick() {
  const home = await getHome();
  if (!home) return;
  const key = keyFor(home.lat, home.lon);
  const entry = state.entries[key] || {};
  const now = new Date();
  const slotIndex = Math.floor(now.getTime() / SLOT_MS);
  const topOfHour = slotIndex % SLOTS_PER_HOUR === 0;
  const sixHourMark = slotIndex % (SLOTS_PER_HOUR * 6) === 0;
  const age = (type) =>
    isCurrentSig(entry[type], type) ? Date.now() - entry[type].at : Infinity;

  const wanted = ["current"];
  if (topOfHour || age("hourly") > 65 * 60 * 1000) wanted.push("hourly");
  if (sixHourMark || age("daily") > (6 * 60 + 5) * 60 * 1000) wanted.push("daily");

  const called = [...wanted];
  for (const type of wanted) {
    try {
      await fetchInto(type, home.lat, home.lon, true);
    } catch (e) {
      if (e.budget) called.splice(called.indexOf(type), 1);
      log(`scheduled ${type} fetch skipped: ${e.message}`);
    }
  }
  await refreshAlerts(home);
  prune(key);
  saveState();
  // right beside the log line: dayLog recovers from that line after a restart
  if (onScheduledCalls) onScheduledCalls(called);
  log(
    `tick done (${wanted.join(", ")}); this hour ${state.hourCount}/${HOUR_LIMIT}, today ${state.dayCount}/${DAY_LIMIT}; NWS alerts ${activeAlerts().length}`
  );
}

function scheduleNext() {
  const now = Date.now();
  const next = Math.ceil((now + 1) / SLOT_MS) * SLOT_MS;
  setTimeout(async () => {
    try {
      await tick();
    } finally {
      scheduleNext();
    }
  }, next - now + SLOT_DELAY_MS);
}

/** Start the schedule. Fetches anything missing or stale right away. */
async function start() {
  loadState();
  const home = await getHome();
  if (home) {
    const entry = state.entries[keyFor(home.lat, home.lon)] || {};
    const stale = (type, maxMs) =>
      !isCurrentSig(entry[type], type) || Date.now() - entry[type].at > maxMs;
    const initial = [];
    if (stale("current", SLOT_MS)) initial.push("current");
    if (stale("hourly", 65 * 60 * 1000)) initial.push("hourly");
    if (stale("daily", (6 * 60 + 5) * 60 * 1000)) initial.push("daily");
    for (const type of initial) {
      try {
        await fetchInto(type, home.lat, home.lon, true);
      } catch (e) {
        log(`startup ${type} fetch skipped: ${e.message}`);
      }
    }
    await refreshAlerts(home);
    saveState();
  }
  scheduleNext();
  scheduleAlertMinute();
  log(`schedule started; hour limit ${HOUR_LIMIT}, day limit ${DAY_LIMIT}`);
}

/**
 * GET /weather?type=current|hourly|daily&lat=..&lon=..
 * Returns the same JSON body Tomorrow.io would.
 */
async function getWeather(req, res) {
  const { type, lat, lon } = req.query;
  if (!TYPES[type] || lat === undefined || lon === undefined) {
    return res.status(400).json({ message: "type, lat and lon are required" });
  }
  const latN = parseFloat(lat);
  const lonN = parseFloat(lon);
  if (Number.isNaN(latN) || Number.isNaN(lonN)) {
    return res.status(400).json({ message: "Invalid lat/lon" });
  }
  const key = keyFor(latN, lonN);
  const home = await getHome();
  const isHome = home && keyFor(home.lat, home.lon) === key;
  const cached = state.entries[key] && state.entries[key][type];

  const send = (item) => {
    res.set("X-Weather-Fetched-At", new Date(item.at).toISOString());
    if (type === "current" && isHome) {
      // trend arrow: home only, no extra calls (history of the 5 minute fetches)
      return res.status(200).json({ ...item.data, trend: tempTrend(state.entries[key]) });
    }
    return res.status(200).json(item.data);
  };

  // Home is kept fresh by the schedule; away spots are reused for 10 minutes.
  if (
    cached &&
    isCurrentSig(cached, type) &&
    (isHome || Date.now() - cached.at < AWAY_TTL_MS)
  ) {
    return send(cached);
  }
  try {
    await fetchInto(type, latN, lonN, false);
    return send(state.entries[key][type]);
  } catch (e) {
    if (cached) {
      return send(cached); // stale is better than nothing
    }
    const status = e.budget ? 429 : (e.response && e.response.status) || 502;
    return res.status(status).json({ message: e.message });
  }
}

/** Call budget for the info screen (read-only). */
function getBudget() {
  rollWindows();
  return {
    hour: state.hourCount,
    hourLimit: HOUR_LIMIT,
    day: state.dayCount,
    dayLimit: DAY_LIMIT,
    alerts: activeAlerts().length,
  };
}

/** Time of the newest current-conditions answer (ms), or null */
function lastUpdate() {
  let newest = null;
  Object.values(state.entries).forEach((e) => {
    const at = e && e.current && e.current.at;
    if (at && (!newest || at > newest)) newest = at;
  });
  return newest;
}

/** Home's temperature trend (latest, today's low/high so far), or null */
async function homeTrend() {
  const home = await getHome();
  const entry = home && state.entries[keyFor(home.lat, home.lon)];
  return entry ? tempTrend(entry) : null;
}

/** Alerts in force at home now: [{ event, onset, ends }] (for the day record) */
function activeAlertNames() {
  return activeAlerts().map((a) => ({ event: a.event, onset: a.onset || null, ends: a.ends || null }));
}

module.exports = {
  setCallListener: (fn) => { onScheduledCalls = fn; },
  start,
  getWeather,
  getAlerts,
  getBudget,
  lastUpdate,
  homeTrend,
  activeAlertNames,
  tempTrend, // for tests
};
