import React, { useContext, useEffect, useState } from "react";
import { AppContext } from "~/AppContext";
import { InlineIcon } from "@iconify/react";
import { format } from "date-fns";
import { moonPhase } from "~/services/moon";
import { daylightChange, daylightText } from "~/services/daylight";
import styles from "./styles.css";

import mNew from "@iconify/icons-wi/moon-alt-new";
import mWxC1 from "@iconify/icons-wi/moon-alt-waxing-crescent-1";
import mWxC2 from "@iconify/icons-wi/moon-alt-waxing-crescent-2";
import mWxC3 from "@iconify/icons-wi/moon-alt-waxing-crescent-3";
import mWxC4 from "@iconify/icons-wi/moon-alt-waxing-crescent-4";
import mWxC5 from "@iconify/icons-wi/moon-alt-waxing-crescent-5";
import mWxC6 from "@iconify/icons-wi/moon-alt-waxing-crescent-6";
import mFirstQ from "@iconify/icons-wi/moon-alt-first-quarter";
import mWxG1 from "@iconify/icons-wi/moon-alt-waxing-gibbous-1";
import mWxG2 from "@iconify/icons-wi/moon-alt-waxing-gibbous-2";
import mWxG3 from "@iconify/icons-wi/moon-alt-waxing-gibbous-3";
import mWxG4 from "@iconify/icons-wi/moon-alt-waxing-gibbous-4";
import mWxG5 from "@iconify/icons-wi/moon-alt-waxing-gibbous-5";
import mWxG6 from "@iconify/icons-wi/moon-alt-waxing-gibbous-6";
import mFull from "@iconify/icons-wi/moon-alt-full";
import mWnG1 from "@iconify/icons-wi/moon-alt-waning-gibbous-1";
import mWnG2 from "@iconify/icons-wi/moon-alt-waning-gibbous-2";
import mWnG3 from "@iconify/icons-wi/moon-alt-waning-gibbous-3";
import mWnG4 from "@iconify/icons-wi/moon-alt-waning-gibbous-4";
import mWnG5 from "@iconify/icons-wi/moon-alt-waning-gibbous-5";
import mWnG6 from "@iconify/icons-wi/moon-alt-waning-gibbous-6";
import mLastQ from "@iconify/icons-wi/moon-alt-third-quarter";
import mWnC1 from "@iconify/icons-wi/moon-alt-waning-crescent-1";
import mWnC2 from "@iconify/icons-wi/moon-alt-waning-crescent-2";
import mWnC3 from "@iconify/icons-wi/moon-alt-waning-crescent-3";
import mWnC4 from "@iconify/icons-wi/moon-alt-waning-crescent-4";
import mWnC5 from "@iconify/icons-wi/moon-alt-waning-crescent-5";
import mWnC6 from "@iconify/icons-wi/moon-alt-waning-crescent-6";

// 28 steps around the cycle, new -> full -> new
const MOON_ICONS = [
  mNew, mWxC1, mWxC2, mWxC3, mWxC4, mWxC5, mWxC6,
  mFirstQ, mWxG1, mWxG2, mWxG3, mWxG4, mWxG5, mWxG6,
  mFull, mWnG1, mWnG2, mWnG3, mWnG4, mWnG5, mWnG6,
  mLastQ, mWnC1, mWnC2, mWnC3, mWnC4, mWnC5, mWnC6,
];

const DAY_MS = 86400000;

/**
 * Sun arc (where the sun is between sunrise and sunset, daylight left or
 * time to sunrise) and the moon phase. No API calls: sunrise/sunset are the
 * ones already fetched; the moon and the daylight gained or lost since
 * yesterday are calculated here.
 *
 * @returns {JSX.Element|null} sun and moon rows
 */
const SunRiseSet = () => {
  const { sunriseTime, sunsetTime, clockTime, darkMode, mapGeo } = useContext(AppContext);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(t);
  }, []);

  if (!sunriseTime || !sunsetTime) return null;

  const rise = new Date(sunriseTime).getTime();
  const set = new Date(sunsetTime).getTime();
  const fmt = (ms) => format(new Date(ms), clockTime === "12" ? "p" : "HH:mm");

  let progress; // 0 at sunrise .. 1 at sunset
  let note;
  if (now < rise) {
    progress = 0;
    note = `Sunrise in ${duration(rise - now)}`;
  } else if (now < set) {
    progress = (now - rise) / (set - rise);
    note = `${duration(set - now)} daylight left`;
  } else {
    progress = 1;
    // tomorrow's sunrise is within a minute or two of today's + 24 h
    note = `Sunrise in ~${duration(rise + DAY_MS - now)}`;
  }

  const moon = moonPhase(new Date(now));
  // same place as the sunrise and sunset times
  const change = mapGeo
    ? daylightChange(new Date(now), mapGeo.latitude, mapGeo.longitude)
    : null;
  const sunColor = darkMode ? "#fac775" : "#ba7517";
  const trackColor = darkMode ? "#8a8984" : "#b4b2a9";

  // quadratic arc from (4,27) over (39,-6) to (74,27)
  const p = progress;
  const x = (1 - p) * (1 - p) * 4 + 2 * (1 - p) * p * 39 + p * p * 74;
  const y = (1 - p) * (1 - p) * 27 + 2 * (1 - p) * p * -6 + p * p * 27;
  // travelled part: the same curve split at p (de Casteljau)
  const cx = (1 - p) * 4 + p * 39;
  const cy = (1 - p) * 27 + p * -6;

  return (
    <div className={styles.wrap}>
      <div className={styles.sunRow}>
        <span>{fmt(rise)}</span>
        <svg
          className={styles.arc}
          width="64"
          height="22"
          viewBox="0 0 78 30"
          role="img"
          aria-label={`Sun ${Math.round(p * 100)}% of the way from sunrise to sunset`}
        >
          <line x1="2" y1="27" x2="76" y2="27" stroke={trackColor} strokeWidth="1" />
          <path
            d="M 4 27 Q 39 -6 74 27"
            fill="none"
            stroke={trackColor}
            strokeWidth="1.5"
            strokeDasharray="2 2"
          />
          {p > 0 ? (
            <path
              d={`M 4 27 Q ${cx} ${cy} ${x} ${y}`}
              fill="none"
              stroke={sunColor}
              strokeWidth="2"
            />
          ) : null}
          <circle
            cx={x}
            cy={y}
            r="4.5"
            fill={now >= rise && now < set ? sunColor : "none"}
            stroke={sunColor}
            strokeWidth="1.5"
          />
        </svg>
        <span>{fmt(set)}</span>
      </div>
      {change ? <div className={styles.change}>{daylightText(change)}</div> : null}
      <div className={styles.infoRow}>
        <span>{note}</span>
        <span className={styles.sep}>|</span>
        <InlineIcon icon={MOON_ICONS[moon.step]} className={styles.moon} />
        <span>
          {moon.name} {Math.round(moon.fraction * 100)}%
        </span>
      </div>
    </div>
  );
};

/**
 * @param {Number} ms
 * @returns {String} "4 h 40 m" / "35 m"
 */
function duration(ms) {
  const mins = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h} h ${m} m` : `${m} m`;
}

export default SunRiseSet;
