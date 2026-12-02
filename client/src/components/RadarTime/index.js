import React, { useContext, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { AppContext } from "~/AppContext";
import styles from "./styles.css";

const GAP = 8; // px from the map edges, and between the label and the alert banner

/**
 * Minutes since a radar frame, in words
 *
 * @param {Number} frameSec frame time, unix seconds
 * @param {Number} nowMs current time, ms
 * @returns {String} e.g. "4 min ago", "1 h 24 m ago"
 */
export function ago(frameSec, nowMs) {
  const min = Math.max(0, Math.round((nowMs - frameSec * 1000) / 60000));
  if (min < 60) return `${min} min ago`;
  return `${Math.floor(min / 60)} h ${min % 60} m ago`;
}

/**
 * Time of the radar picture on the map, always top-right. It tells the map
 * area how wide it is (--radar-time-space), so the alert banner stops short
 * of it instead of covering it.
 *
 * @returns {JSX.Element} label
 */
const RadarTime = () => {
  const { radarFrame, animateWeatherMap, clockTime, darkMode } = useContext(
    AppContext
  );
  const [now, setNow] = useState(Date.now());
  const ref = useRef(null);

  // once a second: keep "ago" current
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // after each change of text, reserve the label's width for the banner
  useEffect(() => {
    const el = ref.current;
    const area = el ? el.parentElement : null;
    if (!area) return undefined;
    area.style.setProperty("--radar-time-space", `${el.offsetWidth + 2 * GAP}px`);
    return () => area.style.removeProperty("--radar-time-space");
  });

  if (!radarFrame) return null;
  const time = format(
    new Date(radarFrame.time * 1000),
    clockTime === "12" ? "h:mm a" : "HH:mm"
  );
  return (
    <div
      ref={ref}
      className={`${styles.label} ${darkMode ? styles.dark : styles.light}`}
      style={{ top: GAP }}
    >
      Radar {time} · {ago(radarFrame.time, now)}
      {animateWeatherMap && radarFrame.latest ? " · latest" : ""}
    </div>
  );
};

export default RadarTime;
