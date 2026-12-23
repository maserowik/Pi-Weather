import React, { useContext, useEffect, useRef, useState } from "react";
import { AppContext } from "~/AppContext";
import { format } from "date-fns";
import { convertTemp, convertSpeed } from "~/services/conversions";
import styles from "./styles.css";
import { InlineIcon } from "@iconify/react";
import thermometerIcon from "@iconify/icons-wi/thermometer";
import raindropIcon from "@iconify/icons-wi/raindrop";
import snowflakeIcon from "@iconify/icons-wi/snowflake-cold";
import windIcon from "@iconify/icons-wi/strong-wind";
import cloudIcon from "@iconify/icons-wi/cloud";
import clearIcon from "@iconify/icons-wi/night-clear";
import raindropsIcon from "@iconify/icons-wi/raindrops";
import quakeIcon from "@iconify/icons-wi/earthquake";
import { ALERT_PULSE_STEPS } from "~/services/alertPulse";

// thresholds in the API's units (m/s, %)
const BREEZY_MS = 6.7; // ~15 mph
const GUSTY_MS = 15.6; // ~35 mph
const RAIN_LIKELY = 50;
const RAIN_CHANCE = 20;
const EVENING_HOUR = 17; // from 5 PM: talk about tonight
const WINDOW_HOURS = 12;
const MONSOON_DEW_C = 12.78; // 55 °F, the classic Arizona sign of monsoon moisture
// where the North American monsoon brings summer moisture: Arizona, New Mexico,
// southern Nevada/Utah/Colorado, west Texas and the border
const MONSOON_AREA = { south: 31, north: 38, west: -116, east: -103 };
const FROST_C = 1.67; // 35 °F: frost can form on plants at ground level
const FROST_UNTIL_HOUR = 10; // look at the night up to 10 AM
const YESTERDAY_MIN_DEG = 3; // "warmer/cooler than yesterday" from 3 degrees (shown unit)
const SO_FAR_FROM_HOUR = 3; // just after midnight "so far" would be a meaningless range
const MAX_PARTS_FOR_TODAY = 3; // busy line: leave the today part out
const QUAKE_NEAR_MI = 300; // earthquakes (M2.5+, past day) this close get a note
const KM_PER_MI = 1.609344;

/**
 * "Today at a glance": one plain-words line from the hourly forecast the Pi
 * already has. No API calls.
 *
 * @returns {JSX.Element|null} summary line
 */
const Glance = () => {
  const { hourlyWeatherData, currentWeatherData, tempUnit, speedUnit, clockTime, mapGeo, earthquakes, alertPulse } =
    useContext(AppContext);
  const frostSince = useRef(null); // when the frost part appeared on this page
  const [, setTick] = useState(0);
  const all = hourlyWeatherData?.data?.timelines?.[0]?.intervals;
  const currentTemp =
    currentWeatherData?.data?.timelines?.[0]?.intervals?.[0]?.values?.temperature;
  // trend (today so far, vs yesterday) is only sent for the home location
  const trend = currentWeatherData?.trend;
  const text =
    all && all.length
      ? buildGlance(all, new Date(), { tempUnit, speedUnit, clockTime }, currentTemp, mapGeo, trend, earthquakes)
      : null;
  const parts = text ? text.split(" · ") : [];
  // the frost part pulses for the time set in Settings (ALERT & FROST PULSE),
  // then stays light blue; everything else stays still
  const hasFrost = parts.some((p) => p.startsWith("frost risk"));
  if (!hasFrost) frostSince.current = null;
  else if (frostSince.current === null) frostSince.current = Date.now();
  const pulseMs = (ALERT_PULSE_STEPS[alertPulse] || ALERT_PULSE_STEPS[ALERT_PULSE_STEPS.length - 1]).ms;
  const frostPulsing =
    hasFrost && (pulseMs === Infinity || Date.now() - frostSince.current < pulseMs);
  // redraw once when the pulse time is up
  useEffect(() => {
    if (!frostPulsing || pulseMs === Infinity) return undefined;
    const t = setTimeout(() => setTick((x) => x + 1), frostSince.current + pulseMs - Date.now() + 50);
    return () => clearTimeout(t);
  }, [frostPulsing, pulseMs]);
  if (!text) return null;
  return (
    <div className={`${styles.glance} panel-frame`}>
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {i ? " · " : null}
          {partIcon(p) ? <InlineIcon icon={partIcon(p)} className={styles.icon} /> : null}
          {p.startsWith("frost risk") ? (
            <span className={frostPulsing ? styles.frost : `${styles.frost} ${styles.still}`}>{p}</span>
          ) : (
            p
          )}
        </React.Fragment>
      ))}
    </div>
  );
};

/**
 * Small icon in front of each part of the line, so it can be read at a glance
 * from across the room; the words still say it all.
 *
 * @param {String} p one part of the line
 * @returns {Object|null} icon
 */
export function partIcon(p) {
  if (/^(High |Tonight: )/.test(p)) return thermometerIcon;
  if (p.startsWith("frost risk")) return snowflakeIcon;
  if (/^snow |% chance of snow/.test(p)) return snowflakeIcon;
  if (/^rain |% chance of rain/.test(p)) return raindropIcon;
  if (/^gusts to |^breezy|^light wind/.test(p)) return windIcon;
  if (p === "clear") return clearIcon;
  if (/^(partly cloudy|cloudy)$/.test(p)) return cloudIcon;
  if (p.startsWith("monsoon")) return raindropsIcon;
  if (/^M\d.* quake /.test(p)) return quakeIcon;
  return null;
}

/**
 * @param {Array} intervals hourly intervals {startTime, values}
 * @param {Date} now
 * @param {Object} units {tempUnit, speedUnit, clockTime}
 * @param {Number} [currentTemp] measured temperature now (°C); wins if above the forecast high
 * @param {Object} [geo] {latitude, longitude} of the forecast (the map location)
 * @param {Object} [trend] home only: {latestC, todayLowC, todayHighC, todayComplete, yesterdayC}
 * @param {Array} [quakes] from the Pi: {mag, time, distMi, dir}, past day
 * @returns {String} summary
 */
export function buildGlance(intervals, now, { tempUnit, speedUnit, clockTime }, currentTemp, geo, trend, quakes) {
  const startHour = new Date(now);
  startHour.setMinutes(0, 0, 0);
  const windowEnd = now.getTime() + WINDOW_HOURS * 3600000;
  const evening = now.getHours() >= EVENING_HOUR || now.getHours() < 5;
  // daytime: rest of today only; evening: overnight to tomorrow morning
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const end = evening ? windowEnd : Math.min(windowEnd, midnight.getTime());

  const hours = intervals.filter((e) => {
    const t = Date.parse(e.startTime);
    return t >= startHour.getTime() && t < end;
  });
  if (!hours.length) return "";

  const hourLabel = (iso) =>
    format(new Date(iso), clockTime === "12" ? "h a" : "HH:00");
  const deg = (c) => `${convertTemp(c, tempUnit)}°`;
  const parts = [];

  // temperature
  const temps = hours.filter((e) => typeof e.values.temperature === "number");
  if (temps.length) {
    if (evening) {
      const low = temps.reduce((a, b) => (b.values.temperature < a.values.temperature ? b : a));
      parts.push(`Tonight: low ${deg(low.values.temperature)}`);
    } else {
      const high = temps.reduce((a, b) => (b.values.temperature > a.values.temperature ? b : a));
      // already warmer than the forecast high? then the high is now
      const nowHotter =
        typeof currentTemp === "number" && currentTemp >= high.values.temperature;
      const isNow = nowHotter || Date.parse(high.startTime) <= startHour.getTime();
      const highTemp = nowHotter ? currentTemp : high.values.temperature;
      parts.push(
        `High ${deg(highTemp)}${isNow ? " now" : ` at ${hourLabel(high.startTime)}`}`
      );
    }
  }

  // rain (or snow when it's freezing)
  const probs = hours.map((e) => e.values.precipitationProbability || 0);
  const maxProb = Math.max(...probs);
  const word = (e) =>
    typeof e.values.temperature === "number" && e.values.temperature <= 0 ? "snow" : "rain";
  if (maxProb >= RAIN_LIKELY) {
    const wet = hours.filter((e) => (e.values.precipitationProbability || 0) >= RAIN_LIKELY);
    const first = wet[0];
    const last = wet[wet.length - 1];
    const lastEnd = new Date(Date.parse(last.startTime) + 3600000).toISOString();
    const range =
      first === last
        ? `around ${hourLabel(first.startTime)}`
        : shortRange(hourLabel(first.startTime), hourLabel(lastEnd));
    parts.push(`${word(first)} ${range} (${maxProb}%)`);
  } else if (maxProb >= RAIN_CHANCE) {
    const e = hours[probs.indexOf(maxProb)];
    parts.push(`${maxProb}% chance of ${word(e)}`);
  }

  // wind: gusts beat breezy beat calm
  const gust = Math.max(...hours.map((e) => e.values.windGust || 0));
  const windy = hours.find((e) => (e.values.windSpeed || 0) >= BREEZY_MS);
  if (gust >= GUSTY_MS) {
    parts.push(`gusts to ${convertSpeed(gust, speedUnit)} ${speedUnit === "ms" ? "m/s" : "mph"}`);
  } else if (windy) {
    const t = Date.parse(windy.startTime);
    parts.push(t <= startHour.getTime() ? "breezy" : `breezy after ${hourLabel(windy.startTime)}`);
  }

  // quiet day: say so, so the line is never just a temperature
  if (parts.length === 1) {
    if (evening) {
      const cloud =
        hours.reduce((s, e) => s + (e.values.cloudCover || 0), 0) / hours.length;
      parts.push(cloud < 20 ? "clear" : cloud < 60 ? "partly cloudy" : "cloudy");
    } else {
      parts.push("light wind");
    }
    if (maxProb < RAIN_CHANCE) parts.push(`no ${word(hours[0])}`);
  }

  // monsoon moisture: monsoon area and season only (June 15 - September 30), dew point this hour
  const dew = hours[0].values.dewPoint;
  if (inMonsoonArea(geo) && inMonsoonSeason(now) && typeof dew === "number" && dew >= MONSOON_DEW_C) {
    parts.push(`monsoon moisture (dew pt ${deg(dew)})`);
  }

  // frost: lowest forecast from now to 10 AM (this morning, or tomorrow's)
  const frost = frostLow(intervals, now, startHour);
  if (frost !== null) {
    if (evening) {
      parts.push("frost risk"); // the line already says "Tonight: low ..."
    } else if (now.getHours() < FROST_UNTIL_HOUR) {
      parts.push(`frost risk this morning (low ${deg(frost)})`);
    } else {
      parts.push(`frost risk tonight (low ${deg(frost)})`);
    }
  }

  // the biggest earthquake nearby in the past day (before "so far": it is news)
  const quake = quakePart(quakes, now, speedUnit);
  if (quake) parts.push(quake);

  // today so far (low-high since midnight) and vs yesterday, home only; left out on busy lines
  const today = todayPart(trend, now, tempUnit, evening && now.getHours() >= EVENING_HOUR);
  if (today && parts.length <= MAX_PARTS_FOR_TODAY) parts.push(today);

  return orderParts(parts, evening).join(" · ");
}

/**
 * "M3.8 quake 270 mi W, 3 h ago" for the biggest M2.5+ within 300 mi in the
 * past day; "(+2 more)" when there were others. km when wind is in m/s.
 *
 * @param {Array} quakes from the Pi
 * @param {Date} now
 * @param {String} speedUnit "mph" or "ms"
 * @returns {String|null}
 */
export function quakePart(quakes, now, speedUnit) {
  const near = (Array.isArray(quakes) ? quakes : []).filter(
    (q) => q.distMi <= QUAKE_NEAR_MI && now.getTime() - q.time <= 24 * 3600000 && q.time <= now.getTime() + 60000
  );
  if (!near.length) return null;
  const big = near.reduce((a, b) => (b.mag > a.mag || (b.mag === a.mag && b.time > a.time) ? b : a));
  const dist = speedUnit === "ms" ? `${Math.round(big.distMi * KM_PER_MI)} km` : `${big.distMi} mi`;
  const mins = Math.max(0, Math.round((now.getTime() - big.time) / 60000));
  const ago = mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
  const more = near.length > 1 ? ` (+${near.length - 1} more)` : "";
  return `M${big.mag.toFixed(1)} quake ${dist} ${big.dir}, ${ago}${more}`;
}

/**
 * Put what needs action first: frost, then rain/snow timing, then wind.
 * Daytime: those come before "High ..."; evening: "Tonight: low ..." stays first
 * (the low is the key fact) and they follow it. Quiet items keep their order.
 *
 * @param {String[]} parts
 * @param {Boolean} evening
 * @returns {String[]}
 */
export function orderParts(parts, evening) {
  const rank = (p) =>
    p.startsWith("frost risk")
      ? 1
      : /\(\d+%\)$|^\d+% chance of /.test(p)
      ? 2
      : /^gusts to |^breezy/.test(p)
      ? 3
      : 0;
  const main = parts.filter((p) => /^(High |Tonight: )/.test(p));
  const urgent = parts.filter((p) => rank(p) > 0).sort((a, b) => rank(a) - rank(b));
  const rest = parts.filter((p) => !main.includes(p) && rank(p) === 0);
  return evening ? [...main, ...urgent, ...rest] : [...urgent, ...main, ...rest];
}

/**
 * "so far 41-58° (5° warmer than yesterday)", or either half alone.
 *
 * @param {Object} trend from the server (home only)
 * @param {Date} now
 * @param {String} tempUnit
 * @param {Boolean} isEvening from 5 PM: say "today" rather than "so far"
 * @returns {String|null}
 */
export function todayPart(trend, now, tempUnit, isEvening) {
  if (!trend) return null;
  const num = (c) => Number(convertTemp(c, tempUnit));
  let range = null;
  if (
    trend.todayComplete &&
    now.getHours() >= SO_FAR_FROM_HOUR &&
    typeof trend.todayLowC === "number" &&
    typeof trend.todayHighC === "number"
  ) {
    range = `${isEvening ? "today" : "so far"} ${num(trend.todayLowC)}–\u2060${num(trend.todayHighC)}°`; // \u2060 keeps the range on one row
  }
  let vs = null;
  if (typeof trend.yesterdayC === "number" && typeof trend.latestC === "number") {
    const isC = tempUnit && tempUnit.toLowerCase() === "c";
    const d = trend.latestC - trend.yesterdayC;
    const diff = Math.round(isC ? d : (d * 9) / 5);
    if (Math.abs(diff) >= YESTERDAY_MIN_DEG) {
      vs = `${Math.abs(diff)}° ${diff > 0 ? "warmer" : "cooler"} than yesterday`;
    }
  }
  if (range && vs) return `${range} (${vs})`;
  return range || vs;
}

/**
 * Lowest forecast temperature from this hour until 10 AM, when it is 35 °F or below.
 *
 * @param {Array} intervals hourly intervals {startTime, values}
 * @param {Date} now
 * @param {Date} startHour this hour, on the hour
 * @returns {Number|null} the low in °C, or null when no frost risk
 */
export function frostLow(intervals, now, startHour) {
  const until = new Date(now);
  if (now.getHours() >= FROST_UNTIL_HOUR) until.setDate(until.getDate() + 1);
  until.setHours(FROST_UNTIL_HOUR, 0, 0, 0);
  const temps = intervals
    .filter((e) => {
      const t = Date.parse(e.startTime);
      return t >= startHour.getTime() && t < until.getTime();
    })
    .map((e) => e.values.temperature)
    .filter((t) => typeof t === "number");
  if (!temps.length) return null;
  const low = Math.min(...temps);
  return low <= FROST_C ? low : null;
}

/**
 * Inside the area the North American monsoon reaches (see MONSOON_AREA).
 *
 * @param {Object} geo {latitude, longitude}
 * @returns {Boolean} false when the location is unknown
 */
export function inMonsoonArea(geo) {
  const lat = Number(geo && geo.latitude);
  const lon = Number(geo && geo.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  const a = MONSOON_AREA;
  return lat >= a.south && lat <= a.north && lon >= a.west && lon <= a.east;
}

/**
 * Arizona monsoon season, June 15 to September 30 (local date).
 *
 * @param {Date} d
 * @returns {Boolean}
 */
export function inMonsoonSeason(d) {
  const m = d.getMonth(); // 0 = January
  const day = d.getDate();
  return (m === 5 && day >= 15) || m === 6 || m === 7 || m === 8;
}

/**
 * "2 PM" + "6 PM" -> "2\u20136 PM"; "11 AM" + "2 PM" stays "11 AM\u20132 PM"
 *
 * @param {String} a start label
 * @param {String} b end label
 * @returns {String} range
 */
function shortRange(a, b) {
  const [ah, as] = a.split(" ");
  const [bh, bs] = b.split(" ");
  return as && as === bs ? `${ah}\u2013${bh} ${bs}` : `${a}\u2013${b}`;
}

export default Glance;
