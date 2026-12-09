import React, { useContext, useEffect, useState } from "react";
import { AppContext } from "~/AppContext";
import styles from "./styles.css";

const EDGE_MS = 45 * 60 * 1000; // dawn and dusk: 45 min either side of sunrise/sunset
const CHECK_MS = 60 * 1000;
const CLOUDY_PCT = 70;
const GREY_CODES = new Set([1001, 1102]); // cloudy, mostly cloudy (2000+ is fog, rain, snow, ice, storms)

/**
 * Which sky to paint behind the right-hand panel.
 *
 * @param {number} now time in ms
 * @param {string} sunrise today's sunrise (ISO)
 * @param {string} sunset today's sunset (ISO)
 * @param {object} values current Tomorrow.io values (cloudCover, weatherCode)
 * @returns {string|null} "dawn" | "day" | "grey" | "dusk" | "night", or null if the sun times are unknown
 */
export function skyPhase(now, sunrise, sunset, values) {
  const rise = Date.parse(sunrise);
  const set = Date.parse(sunset);
  if (Number.isNaN(rise) || Number.isNaN(set)) return null;
  if (Math.abs(now - rise) <= EDGE_MS) return "dawn";
  if (Math.abs(now - set) <= EDGE_MS) return "dusk";
  if (now < rise || now > set) return "night";
  const code = values && values.weatherCode;
  const cloud = values && values.cloudCover;
  if (cloud > CLOUDY_PCT || GREY_CODES.has(code) || code >= 2000) return "grey";
  return "day";
}

/**
 * Soft sky-coloured gradient behind the right-hand panel: dawn, day, dusk,
 * night, or grey when the day is cloudy or wet. Static (no animation); it
 * re-checks the time once a minute and only this element redraws.
 *
 * @returns {JSX.Element|null} background layer
 */
const SkyBackground = () => {
  const { sunriseTime, sunsetTime, currentWeatherData, darkMode } =
    useContext(AppContext);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CHECK_MS);
    return () => clearInterval(timer);
  }, []);

  const values = currentWeatherData?.data?.timelines?.[0]?.intervals[0]?.values;
  const phase = skyPhase(now, sunriseTime, sunsetTime, values);
  if (!phase) return null;
  return (
    <div
      className={`${styles.sky} ${styles[`${darkMode ? "dark" : "light"}-${phase}`]}`}
      data-sky={phase}
    />
  );
};

export default SkyBackground;
