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

// The side panel is laid out for the kiosk: 300 px wide, 600 px tall. On a
// taller screen the whole panel is enlarged to keep that shape (charts are
// not stretched); the map takes the rest of the width.
const PANEL_W = 300;
const PANEL_H = 600;
const PANEL_MAX_SHARE = 1 / 3; // never more than a third of the width

/**
 * @param {Number} w window width
 * @param {Number} h window height
 * @returns {Number} panel scale, 1 or more, 2 decimals
 */
export function panelScaleFor(w, h) {
  const s = Math.min(h / PANEL_H, (w * PANEL_MAX_SHARE) / PANEL_W);
  return s > 1 ? Math.floor(s * 100) / 100 : 1;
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
        style={panelScale > 1 ? { gridTemplateColumns: `auto ${PANEL_W * panelScale}px` } : undefined}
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
            panelScale > 1
              ? {
                  width: `${PANEL_W}px`,
                  height: `${100 / panelScale}vh`,
                  transform: `scale(${panelScale})`,
                  transformOrigin: "top left",
                }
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
