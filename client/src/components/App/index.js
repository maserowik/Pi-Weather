import React, { useEffect, useContext } from "react";
import styles from "./styles.css";
import { AppContext } from "~/AppContext";

import WeatherMap from "~/components/WeatherMap";
import InfoPanel from "~/components/InfoPanel";
import SkyBackground from "~/components/SkyBackground";
import Settings from "~/components/Settings";
import InfoScreen from "~/components/InfoScreen";
import AlertBanner from "~/components/AlertBanner";
import RadarLegend from "~/components/RadarLegend";

import "!style-loader!css-loader!./overrides.css";

// The radar animation makes the kiosk browser's memory grow slowly (about
// 30 MB a night on a Pi Zero 2 W). A reload hands it all back, so the page
// reloads itself once a night while nobody is looking.
const RELOAD_REASON_KEY = "reloadReason"; // survives the reload, not a restart
const NIGHTLY_RELOAD_HOUR = 3; // 3 AM local time

// The side panel is laid out for the kiosk: 300 px wide, 600 px tall. On any
// other window it is scaled as a whole to keep that shape (charts are never
// stretched): to the window height, but at most a third of the width. When
// the width limits it, the space below the panel is left plain. The map
// takes the rest of the width.
const PANEL_W = 300;
const PANEL_H = 600;
const PANEL_MAX_SHARE = 1 / 3; // never more than a third of the width
const PANEL_MIN_SCALE = 0.75; // small windows: a bit smaller, never tiny
const FRAME_PX = 10; // warning frame: 8 px border + 2 px white line (AlertBanner/styles.css)

/**
 * @param {Number} w window width
 * @param {Number} h window height
 * @returns {Number} panel scale, 2 decimals (exactly 1 on the 1024 x 600 kiosk)
 */
export function panelScaleFor(w, h) {
  const s = Math.min(h / PANEL_H, (w * PANEL_MAX_SHARE) / PANEL_W);
  return Math.max(PANEL_MIN_SCALE, Math.floor(s * 100) / 100);
}

/**
 * @param {Date} now
 * @returns {Number} ms until the next NIGHTLY_RELOAD_HOUR:00
 */
export function msUntilNightlyReload(now = new Date()) {
  const next = new Date(now);
  next.setHours(NIGHTLY_RELOAD_HOUR, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next - now;
}

/**
 * Main component
 *
 * @returns {JSX.Element} Main component
 */
const App = () => {
  const {
    getBrowserGeo,
    getCustomLatLon,
    loadStoredData,
    darkMode,
    mouseHide,
    weatherAlerts,
    panelScale,
    setPanelScale,
    warningFrame,
  } = useContext(AppContext);

  // http://<pi>:8080/status shows only the info screen
  const statusPage =
    typeof window !== "undefined" && window.location.pathname === "/status";

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        window.sessionStorage.setItem(RELOAD_REASON_KEY, "nightly reload");
      } catch (e) {
        /* storage unavailable: the log just says "start" */
      }
      window.location.reload();
    }, msUntilNightlyReload());
    return () => clearTimeout(t);
  }, []);

  // tell the app the page loaded, so its log shows starts and nightly reloads
  useEffect(() => {
    if (statusPage) return;
    let reason = "start";
    try {
      reason = window.sessionStorage.getItem(RELOAD_REASON_KEY) || "start";
      window.sessionStorage.removeItem(RELOAD_REASON_KEY);
    } catch (e) {
      /* storage unavailable */
    }
    fetch(`/page-loaded?reason=${encodeURIComponent(reason)}`, {
      cache: "no-store",
    }).catch(() => null); // logging only: ignore failures
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // follow the window size (and browser zoom); the kiosk stays at 1
  useEffect(() => {
    const update = () => setPanelScale(panelScaleFor(window.innerWidth, window.innerHeight));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (statusPage) return;
    getCustomLatLon();
    getBrowserGeo();
    loadStoredData();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // while the warning frame is up, the panel ends above it, so the buttons at
  // its bottom are not covered (the frame does not scale, the panel does)
  const panelSpace = `${100 / panelScale}vh - ${warningFrame ? FRAME_PX / panelScale : 0}px`;

  if (statusPage) {
    return <InfoScreen standalone />;
  }

  return (
    <div
      className={`${darkMode ? styles.dark : styles.light} ${
        mouseHide ? styles.hideMouse : ""
      }`}
    >
      <div
        className={styles.container}
        style={
          panelScale !== 1
            ? {
                gridTemplateColumns: `auto ${PANEL_W * panelScale}px`,
                gridTemplateRows: "minmax(0, 1fr)", // the map stops at the window edge
                overflow: "hidden", // the scaled panel's layout box must not add scrollbars
              }
            : undefined
        }
      >
        <div className={styles.settingsContainer}>
          <Settings />
          <InfoScreen />
        </div>
        <div
          className={`${styles.weatherMap} map-container ${
            mouseHide ? "map-mouse-hide" : ""
          } ${darkMode ? "map-dark-mode" : ""} ${
            weatherAlerts && weatherAlerts.length ? "map-alert-active" : ""
          }`}
        >
          <AlertBanner />
          <RadarLegend />
          <WeatherMap zoom={9} dark={darkMode} />
        </div>
        <div
          className={styles.infoContainer}
          style={
            panelScale !== 1
              ? {
                  width: `${PANEL_W}px`,
                  boxSizing: "border-box", // its 1 px left border inside the 300 px
                  // the kiosk's 600 px, or the window height if that is less
                  height: `min(${PANEL_H}px, ${panelSpace})`,
                  transform: `scale(${panelScale})`,
                  transformOrigin: "top left",
                }
              : warningFrame
              ? { height: `calc(${panelSpace})` }
              : undefined
          }
        >
          <SkyBackground />
          <InfoPanel />
        </div>
      </div>
    </div>
  );
};

export default App;
