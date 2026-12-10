import React, { useContext } from "react";
import { AppContext } from "~/AppContext";
import { format } from "date-fns";
import { convertTemp, convertSpeed } from "~/services/conversions";
import styles from "./styles.css";

// thresholds in the API's units (m/s, %)
const BREEZY_MS = 6.7; // ~15 mph
const GUSTY_MS = 15.6; // ~35 mph
const RAIN_LIKELY = 50;
const RAIN_CHANCE = 20;
const EVENING_HOUR = 17; // from 5 PM: talk about tonight
const WINDOW_HOURS = 12;
const MONSOON_DEW_C = 12.78; // 55 °F, the classic Arizona sign of monsoon moisture

/**
 * "Today at a glance": one plain-words line from the hourly forecast the Pi
 * already has. No API calls.
 *
 * @returns {JSX.Element|null} summary line
 */
const Glance = () => {
  const { hourlyWeatherData, currentWeatherData, tempUnit, speedUnit, clockTime } =
    useContext(AppContext);
  const all = hourlyWeatherData?.data?.timelines?.[0]?.intervals;
  if (!all || !all.length) return null;
  const currentTemp =
    currentWeatherData?.data?.timelines?.[0]?.intervals?.[0]?.values?.temperature;
  const text = buildGlance(all, new Date(), { tempUnit, speedUnit, clockTime }, currentTemp);
  return text ? <div className={`${styles.glance} panel-frame`}>{text}</div> : null;
};

/**
 * @param {Array} intervals hourly intervals {startTime, values}
 * @param {Date} now
 * @param {Object} units {tempUnit, speedUnit, clockTime}
 * @param {Number} [currentTemp] measured temperature now (°C); wins if above the forecast high
 * @returns {String} summary
 */
export function buildGlance(intervals, now, { tempUnit, speedUnit, clockTime }, currentTemp) {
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

  // monsoon moisture: season only (June 15 - September 30), dew point this hour
  const dew = hours[0].values.dewPoint;
  if (inMonsoonSeason(now) && typeof dew === "number" && dew >= MONSOON_DEW_C) {
    parts.push(`monsoon moisture (dew pt ${deg(dew)})`);
  }

  return parts.join(" · ");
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
