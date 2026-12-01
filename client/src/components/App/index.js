import React, { useEffect, useContext } from "react";
import styles from "./styles.css";
import { AppContext } from "~/AppContext";

import WeatherMap from "~/components/WeatherMap";
import InfoPanel from "~/components/InfoPanel";
import Settings from "~/components/Settings";
import InfoScreen from "~/components/InfoScreen";
import AlertBanner from "~/components/AlertBanner";
import RadarLegend from "~/components/RadarLegend";

import "!style-loader!css-loader!./overrides.css";

// The radar animation makes the kiosk browser's memory grow slowly (about
// 30 MB a night on a Pi Zero 2 W). A reload hands it all back, so the page
// reloads itself once a night while nobody is looking.
const NIGHTLY_RELOAD_HOUR = 3; // 3 AM local time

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
  } = useContext(AppContext);

  // http://<pi>:8080/status shows only the info screen
  const statusPage =
    typeof window !== "undefined" && window.location.pathname === "/status";

  useEffect(() => {
    const t = setTimeout(() => window.location.reload(), msUntilNightlyReload());
    return () => clearTimeout(t);
  }, []);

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
      <div className={styles.container}>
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
        <div className={styles.infoContainer}>
          <InfoPanel />
        </div>
      </div>
    </div>
  );
};

export default App;
