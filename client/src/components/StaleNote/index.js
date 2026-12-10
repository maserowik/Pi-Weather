import React, { useContext, useEffect, useState } from "react";
import { AppContext } from "~/AppContext";
import styles from "./styles.css";

const STALE_MS = 15 * 60 * 1000; // three missed 5-minute updates
const CHECK_MS = 60 * 1000;

/**
 * Minutes since the current-conditions reading, or null if not stale.
 *
 * @param {string} readingTime the reading's startTime (ISO) from Tomorrow.io
 * @param {number} now time in ms
 * @returns {number|null} age in whole minutes when over 15 minutes, else null
 */
export function staleMinutes(readingTime, now) {
  const t = Date.parse(readingTime);
  if (Number.isNaN(t)) return null;
  const age = now - t;
  return age > STALE_MS ? Math.floor(age / 60000) : null;
}

/**
 * Small warning shown when the weather on screen is old, e.g. the Pi cannot
 * reach Tomorrow.io or the page cannot reach the Pi. Checks once a minute and
 * only redraws itself; clears by itself at the first fresh reading.
 *
 * @returns {JSX.Element|null} note
 */
const StaleNote = () => {
  const { currentWeatherData, darkMode } = useContext(AppContext);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CHECK_MS);
    return () => clearInterval(timer);
  }, []);

  const readingTime =
    currentWeatherData?.data?.timelines?.[0]?.intervals?.[0]?.startTime;
  const mins = staleMinutes(readingTime, now);
  if (mins === null) return null;
  const text = mins >= 120 ? `${Math.floor(mins / 60)} h old` : `${mins} min old`;
  return (
    <span
      className={`${styles.note} ${darkMode ? styles.dark : styles.light}`}
      title="Weather has not updated; showing the last reading"
    >
      {"⚠"} {text}
    </span>
  );
};

export default StaleNote;
