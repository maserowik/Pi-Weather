import React, { useEffect, useContext, useState, useCallback, useRef } from "react";
import Spinner from "~/components/Spinner";
import { AppContext } from "~/AppContext";
import styles from "./styles.css";
import LocationName from "~/components/LocationName";
import CurrentWeather from "~/components/CurrentWeather";
import Glance from "~/components/Glance";
import ToggleChart from "~/components/weatherCharts/ToggleChart";

// Weather comes from the Pi's cache (server/weatherCache.js), which refreshes
// from Tomorrow.io at :00, :05 ... :55. Screens read it shortly after each mark.
// Reading from the Pi costs no Tomorrow.io calls.
const POLL_INTERVAL = 5 * 60 * 1000; //every 5 minutes, on the clock
const POLL_OFFSET = 30 * 1000; //30 s after the mark, once the Pi has fetched
const SUNRISE_SUNSET_UPDATE_INTERVAL = 60 * 60 * 1000; //every hour
const ALERTS_READ_INTERVAL = 30 * 1000; //read the Pi's alert list every 30 s (free, local)
const CHART_SWITCH_INTERVAL = 20 * 1000; //charts flip 24 hour <-> 5 day every 20 s

/**
 * Displays weather info
 *
 * @returns {JSX.Element} Clock component
 */
const WeatherInfo = () => {
  const {
    getWeatherApiKey,
    getReverseGeoApiKey,
    reverseGeoApiKey,
    updateCurrentWeatherData,
    updateHourlyWeatherData,
    updateDailyWeatherData,
    mapGeo,
    weatherApiKey,
    currentWeatherDataErr,
    currentWeatherDataErrMsg,
    darkMode,
    setSettingsMenuOpen,
    currentWeatherData,
    updateSunriseSunset,
    updateAlerts,
  } = useContext(AppContext);

  const [err, setErr] = useState(null);
  const [chartRange, setChartRange] = useState("hourly");
  const [switchTimerKey, setSwitchTimerKey] = useState(0);

  // All three charts flip together; a tap flips now and restarts the 20 s timer.
  // No flip while a mouse is over a chart (reading the hover box).
  const hoverRef = useRef(false);
  const onChartHover = useCallback((on) => {
    hoverRef.current = on;
  }, []);
  useEffect(() => {
    const timer = setInterval(() => {
      if (hoverRef.current) return;
      setChartRange((r) => (r === "hourly" ? "daily" : "hourly"));
    }, CHART_SWITCH_INTERVAL);
    return () => clearInterval(timer);
  }, [switchTimerKey]);

  const onChartTap = useCallback(() => {
    setChartRange((r) => (r === "hourly" ? "daily" : "hourly"));
    setSwitchTimerKey((k) => k + 1);
  }, []);

  const hourlyWeatherUpdateCb = useCallback(() => {
    updateHourlyWeatherData(mapGeo).catch((err) => {
      console.log("err", err);
    });
  }, [updateHourlyWeatherData, mapGeo]);

  const dailyWeatherUpdateCb = useCallback(() => {
    updateDailyWeatherData(mapGeo).catch((err) => {
      console.log("err", err);
    });
  }, [updateDailyWeatherData, mapGeo]);

  const currentWeatherUpdateCb = useCallback(() => {
    updateCurrentWeatherData(mapGeo).catch((err) => {
      console.log("err", err);
    });
  }, [updateCurrentWeatherData, mapGeo]);

  useEffect(() => {
    setErr(false);
    if (!weatherApiKey) {
      getWeatherApiKey().catch((err) => {
        console.log("error getting weather api key:", err);
        setErr(true);
        setSettingsMenuOpen(true);
      });
    }
    if (!reverseGeoApiKey) {
      getReverseGeoApiKey().catch((err) => {
        console.log("error getting reverse geo api key:", err);
      });
    }
  }, [weatherApiKey, reverseGeoApiKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!weatherApiKey || !mapGeo) {
      return undefined;
    }
    const refreshAll = () => {
      currentWeatherUpdateCb();
      hourlyWeatherUpdateCb();
      dailyWeatherUpdateCb();
      updateAlerts();
    };
    // sunrise/sunset: a failed request keeps the last times and tries again
    // after 2 min, then 10 min (instead of waiting for the hourly refresh)
    let sunRetry = null;
    let sunFails = 0;
    const refreshSun = () => {
      clearTimeout(sunRetry);
      updateSunriseSunset(mapGeo)
        .then(() => {
          sunFails = 0;
        })
        .catch((err) => {
          sunFails += 1;
          sunRetry = setTimeout(refreshSun, sunFails === 1 ? 2 * 60 * 1000 : 10 * 60 * 1000);
          console.log("sunrise/sunset lookup failed, trying again", err);
        });
    };
    refreshAll();
    refreshSun();

    // Line up with the Pi's :00/:05/... schedule
    let pollInterval = null;
    const msToNextMark = POLL_INTERVAL - (Date.now() % POLL_INTERVAL) + POLL_OFFSET;
    const pollTimeout = setTimeout(() => {
      refreshAll();
      pollInterval = setInterval(refreshAll, POLL_INTERVAL);
    }, msToNextMark);
    const sunInterval = setInterval(refreshSun, SUNRISE_SUNSET_UPDATE_INTERVAL);
    const alertsInterval = setInterval(updateAlerts, ALERTS_READ_INTERVAL);

    return () => {
      clearTimeout(pollTimeout);
      clearInterval(pollInterval);
      clearInterval(sunInterval);
      clearTimeout(sunRetry);
      clearInterval(alertsInterval);
    };
  }, [weatherApiKey, mapGeo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (currentWeatherData) {
    return (
      <div className={styles.container}>
        <div className="panel-frame">
          <div className={styles.location}>
            <LocationName />
          </div>
          <CurrentWeather />
        </div>
        <Glance />
        <div className={`${styles.weatherChart} panel-frame`}>
          <ToggleChart kind="temp" range={chartRange} onTap={onChartTap} onHover={onChartHover} />
        </div>
        {/* no dew point / humidity chart (3.17.0): the 3 charts left get its room;
            humidity is in the stats and monsoon moisture in the glance line */}
        <div className={`${styles.weatherChart} panel-frame`}>
          <ToggleChart kind="wind" range={chartRange} onTap={onChartTap} onHover={onChartHover} />
        </div>
        <div className={`${styles.weatherChart} panel-frame`}>
          <ToggleChart kind="uv" range={chartRange} onTap={onChartTap} onHover={onChartHover} />
        </div>
      </div>
    );
  } else if (currentWeatherData || currentWeatherDataErr || err) {
    return (
      <div
        className={`${styles.errContainer} ${
          darkMode ? styles.dark : styles.light
        }`}
      >
        <div>Could not retrieve weather data.</div>
        <div>Is your weather API key valid?</div>
        {currentWeatherDataErr ? (
          <div className={styles.message}>{currentWeatherDataErrMsg}</div>
        ) : null}
      </div>
    );
  } else {
    return (
      <div className={styles.loadingContainer}>
        <Spinner size={"20px"} color={darkMode ? "#f6f6f444" : "#3a393844"} />
      </div>
    );
  }
};

export default WeatherInfo;
