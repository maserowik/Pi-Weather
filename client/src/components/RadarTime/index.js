import React, { useContext, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { format } from "date-fns";
import { AppContext } from "~/AppContext";
import styles from "./styles.css";

const GAP = 8; // px from the map edges, and between the label and the alert banner
const AGO_REFRESH_MS = 15 * 1000; // "… min ago" only changes once a minute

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
 * Time of the radar picture on the map, always top-right. Rendered by the map
 * itself, which passes the frame on screen. It reserves its (fixed) width once
 * on the map area (--radar-time-space), so the alert banner stops short of it.
 *
 * @param {Object} props
 * @param {Number} props.time frame time, unix seconds
 * @param {Boolean} props.latest the newest frame
 * @param {Number} [props.index] frame on screen, 0 = oldest
 * @param {Number} [props.count] frames in the loop
 * @returns {JSX.Element} label
 */
const RadarTime = ({ time, latest, index, count }) => {
  const { animateWeatherMap, clockTime, darkMode } = useContext(AppContext);
  const [now, setNow] = useState(Date.now());
  const ref = useRef(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), AGO_REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  // once: the label's width never changes, so set the banner's room one time
  useEffect(() => {
    const el = ref.current;
    const area = el ? el.parentElement : null;
    if (!area) return undefined;
    area.style.setProperty(
      "--radar-time-space",
      `${el.offsetWidth + 2 * GAP}px`,
    );
    return () => area.style.removeProperty("--radar-time-space");
  }, []);

  const shown = format(
    new Date(time * 1000),
    clockTime === "12" ? "h:mm a" : "HH:mm",
  );
  return (
    <div
      ref={ref}
      className={`${styles.label} ${darkMode ? styles.dark : styles.light}`}
      style={{ top: GAP }}
    >
      Radar {shown} · {ago(time, now)}
      {animateWeatherMap && latest ? " · latest" : ""}
      {animateWeatherMap && count > 1 ? (
        // where this frame sits in the loop: oldest left, newest right
        <span className={styles.track}>
          <span
            className={styles.marker}
            style={{ left: `${(Math.min(index, count - 1) / (count - 1)) * 100}%` }}
          />
        </span>
      ) : null}
    </div>
  );
};

RadarTime.propTypes = {
  time: PropTypes.number.isRequired,
  latest: PropTypes.bool,
  index: PropTypes.number,
  count: PropTypes.number,
};

export default RadarTime;
