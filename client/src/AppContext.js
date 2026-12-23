import React, { createContext, useState, useEffect } from "react";
import { getSettings } from "~/settings";
import PropTypes from "prop-types";
import { getCoordsFromApi } from "~/services/geolocation";
import axios from "axios";
import { RADAR_OPACITY, cleanRadarOpacity } from "~/services/radar";
import { ALERT_PULSE_DEFAULT, cleanAlertPulse } from "~/services/alertPulse";

export const AppContext = createContext();

/** today's date on this device, YYYY-MM-DD */
function localDate() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const TEMP_UNIT_STORAGE_KEY = "tempUnit";
const SPEED_UNIT_STORAGE_KEY = "speedUnit";
const LENGTH_UNIT_STORAGE_KEY = "lengthUnit";
const CLOCK_UNIT_STORAGE_KEY = "clockTime";
const MOUSE_HIDE_STORAGE_KEY = "mouseHide";
const ANIMATE_STORAGE_KEY = "animateWeatherMap";
const RADAR_OPACITY_STORAGE_KEY = "radarOpacity";
const ALERT_PULSE_STORAGE_KEY = "alertPulse";

/**
 * App context provider
 *
 * @param {Object} props
 * @param {Node} props.children
 * @returns {JSX.Element} Context provider
 */
export function AppContextProvider({ children }) {
  const [weatherApiKey, setWeatherApiKey] = useState(null);
  const [mapApiKey, setMapApiKey] = useState(null);
  const [reverseGeoApiKey, setReverseGeoApiKey] = useState(null);
  const [airNowApiKey, setAirNowApiKey] = useState(null); // masked; the Pi uses it
  const [airQuality, setAirQuality] = useState(null); // { reading, error } or null (no key)
  const [earthquakes, setEarthquakes] = useState([]); // nearest M2.5+ of the past day, from the Pi
  const [browserGeo, setBrowserGeo] = useState(null);
  const [mapGeo, setMapGeo] = useState(null);
  const [darkMode, setDarkMode] = useState(true);
  const [currentWeatherData, setCurrentWeatherData] = useState(null);
  const [currentWeatherDataErr, setCurrentWeatherDataErr] = useState(null);
  const [currentWeatherDataErrMsg, setCurrentWeatherDataErrMsg] = useState(
    null
  );
  const [hourlyWeatherData, setHourlyWeatherData] = useState(null);
  const [hourlyWeatherDataErr, setHourlyWeatherDataErr] = useState(null);
  const [hourlyWeatherDataErrMsg, setHourlyWeatherDataErrMsg] = useState(null);
  const [dailyWeatherData, setDailyWeatherData] = useState(null);
  const [dailyWeatherDataErr, setDailyWeatherDataErr] = useState(null);
  const [dailyWeatherDataErrMsg, setDailyWeatherDataErrMsg] = useState(null);
  const [panToCoords, setPanToCoords] = useState(null);
  const [markerIsVisible, setMarkerIsVisible] = useState(true);
  const [tempUnit, setTempUnit] = useState("f"); // fahrenheit or celsius
  const [speedUnit, setSpeedUnit] = useState("mph"); // mph or ms for m/s
  const [lengthUnit, setLengthUnit] = useState("in"); // in or mm
  const [clockTime, setClockTime] = useState("12"); // 12h or 24h time for clock
  const [radarOpacity, setRadarOpacity] = useState(RADAR_OPACITY); // radar overlay, per browser
  const [alertPulse, setAlertPulse] = useState(ALERT_PULSE_DEFAULT); // banner pulse step, per browser
  // remembered in the browser, so the nightly reload keeps the radar animating
  const [animateWeatherMap, setAnimateWeatherMap] = useState(() => {
    try {
      return window.localStorage.getItem(ANIMATE_STORAGE_KEY) === "true";
    } catch (e) {
      return false;
    }
  });
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [customLat, setCustomLat] = useState(null);
  const [customLon, setCustomLon] = useState(null);
  const [mouseHide, setMouseHide] = useState(false);
  const [panelScale, setPanelScale] = useState(1); // side panel size: 1 on the 1024 x 600 kiosk
  const [warningFrame, setWarningFrame] = useState(false); // frame round the screen (AlertBanner)
  const [sunriseTime, setSunriseTime] = useState(null);
  const [sunsetTime, setSunsetTime] = useState(null);
  const [weatherAlerts, setWeatherAlerts] = useState([]);
  const [settingsToken, setSettingsToken] = useState(null);
  const [pinRequired, setPinRequired] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  // Air quality from the Pi (it asks AirNow once an hour); check every 5 min,
  // plus once 2 min after load: after a server restart the Pi's first AirNow
  // check runs 90 s in, so the first answer can be empty
  useEffect(() => {
    const load = () =>
      axios
        .get("/air-quality")
        .then((res) => setAirQuality(res.data || null))
        .catch(() => null);
    load();
    const early = setTimeout(load, 2 * 60 * 1000);
    const t = setInterval(load, 5 * 60 * 1000);
    return () => {
      clearTimeout(early);
      clearInterval(t);
    };
  }, []);

  // Earthquakes from the Pi (it asks USGS every 10 min); check every 5 min,
  // plus once 2 min after load (the Pi's first check runs 1 min after start).
  // Only replaced when the list changes, so the map markers are not redrawn.
  useEffect(() => {
    let lastKey = "";
    const load = () =>
      axios
        .get("/earthquakes")
        .then((res) => {
          const list = (res.data && res.data.quakes) || [];
          const key = list.map((q) => q.id).join(",");
          if (key !== lastKey) {
            lastKey = key;
            setEarthquakes(list);
          }
        })
        .catch(() => null);
    load();
    const early = setTimeout(load, 2 * 60 * 1000);
    const t = setInterval(load, 5 * 60 * 1000);
    return () => {
      clearTimeout(early);
      clearInterval(t);
    };
  }, []);

  // Each time settings open, ask the Pi whether a PIN is set.
  // When settings close, end the unlock so the PIN is needed next time.
  useEffect(() => {
    if (settingsMenuOpen) {
      setAuthChecked(false);
      axios
        .get("/settings/auth-status")
        .then((res) => setPinRequired(Boolean(res.data && res.data.pinSet)))
        .catch(() => setPinRequired(true)) // can't check: ask for the PIN
        .then(() => setAuthChecked(true));
    } else if (settingsToken) {
      axios
        .post("/settings/lock", null, {
          headers: { "X-Settings-Token": settingsToken },
        })
        .catch(() => null);
      setSettingsToken(null);
    }
  }, [settingsMenuOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Sends the PIN to the Pi
   *
   * @param {String} pin 4 digits
   * @returns {Promise} Resolves {ok, triesLeft, locked, lockedForSec}
   */
  function unlockSettings(pin) {
    return axios
      .post("/settings/unlock", { pin })
      .then((res) => {
        setSettingsToken(res.data.token);
        return res.data;
      })
      .catch((err) =>
        err && err.response && err.response.data
          ? err.response.data
          : { ok: false, error: true }
      );
  }

  /**
   * Save mouse hide state
   *
   * @param {Boolean} newVal
   */
  function saveMouseHide(newVal) {
    let newState;
    try {
      newState = JSON.parse(newVal);
    } catch (e) {
      console.log("saveMouseHide", e);
      return;
    }
    setMouseHide(newState);
    window.localStorage.setItem(MOUSE_HIDE_STORAGE_KEY, newState);
  }

  /**
   * Save radar overlay opacity (per browser, like the units)
   *
   * @param {Number} newVal 0-1 (slider, 5% steps)
   */
  function saveRadarOpacity(newVal) {
    const v = cleanRadarOpacity(newVal);
    if (v === null) return;
    setRadarOpacity(v);
    window.localStorage.setItem(RADAR_OPACITY_STORAGE_KEY, String(v));
  }

  /**
   * Save how long an alert banner pulses (step of ALERT_PULSE_STEPS)
   *
   * @param {Number} newVal slider step
   */
  function saveAlertPulse(newVal) {
    const v = cleanAlertPulse(newVal);
    if (v === null) return;
    setAlertPulse(v);
    window.localStorage.setItem(ALERT_PULSE_STORAGE_KEY, String(v));
  }

  /**
   * Save clock time
   *
   * @param {String} newVal `12` or `24`
   */
  function saveClockTime(newVal) {
    setClockTime(newVal);
    window.localStorage.setItem(CLOCK_UNIT_STORAGE_KEY, newVal);
  }

  /**
   * Save temp unit
   *
   * @param {String} newVal `f` or `c`
   */
  function saveTempUnit(newVal) {
    setTempUnit(newVal);
    window.localStorage.setItem(TEMP_UNIT_STORAGE_KEY, newVal);
  }

  /**
   * Save speed unit
   *
   * @param {String} newVal `mph` or `ms`
   */
  function saveSpeedUnit(newVal) {
    setSpeedUnit(newVal);
    window.localStorage.setItem(SPEED_UNIT_STORAGE_KEY, newVal);
  }

  /**
   * Save length unit
   *
   * @param {String} newVal  `in` or `mm`
   */
  function saveLengthUnit(newVal) {
    setLengthUnit(newVal);
    window.localStorage.setItem(LENGTH_UNIT_STORAGE_KEY, newVal);
  }

  function loadStoredData() {
    const temp = window.localStorage.getItem(TEMP_UNIT_STORAGE_KEY);
    const speed = window.localStorage.getItem(SPEED_UNIT_STORAGE_KEY);
    const length = window.localStorage.getItem(LENGTH_UNIT_STORAGE_KEY);
    const clock = window.localStorage.getItem(CLOCK_UNIT_STORAGE_KEY);

    let mouseHide;
    try {
      mouseHide = JSON.parse(
        window.localStorage.getItem(MOUSE_HIDE_STORAGE_KEY)
      );
    } catch (e) {
      console.log("mouseHide", e);
    }

    setMouseHide(!!mouseHide);
    if (temp) {
      setTempUnit(temp);
    }
    if (speed) {
      setSpeedUnit(speed);
    }
    if (length) {
      setLengthUnit(length);
    }
    if (clock) {
      setClockTime(clock);
    }
    const opacity = cleanRadarOpacity(window.localStorage.getItem(RADAR_OPACITY_STORAGE_KEY));
    if (opacity !== null) {
      setRadarOpacity(opacity);
    }
    const pulse = cleanAlertPulse(window.localStorage.getItem(ALERT_PULSE_STORAGE_KEY));
    if (pulse !== null) {
      setAlertPulse(pulse);
    }
  }

  /**
   * Set custom starting lat/lon
   *
   * @returns {Promise} lat/lon
   * @private
   */
  function getCustomLatLon() {
    return new Promise((resolve, reject) => {
      getSettings()
        .then((res) => {
          if (res) {
            const { startingLat, startingLon } = res;
            if (startingLat) {
              setCustomLat(startingLat);
            }
            if (startingLon) {
              setCustomLon(startingLon);
            }
          }
          resolve(res);
        })
        .catch((err) => {
          console.log("could not read settings.json", err);
          reject(err);
        });
    });
  }

  /**
   * Set the map to a given position
   *
   * @param {Object} coords coordinates
   * @param {String} coords.latitude
   * @param {String} coords.longitude
   */
  function setMapPosition(coords) {
    // Weather refreshes via WeatherInfo when mapGeo changes (one fetch, not two)
    setMapGeo(coords);
    setPanToCoords(coords);
  }

  /**
   * Return the map position to browser geolocation coordinates
   */
  function resetMapPosition() {
    setMapPosition(browserGeo);
  }

  /**
   * Gets geolocation and sets it, unless custom starting coordinates are provided.
   *
   * @returns {Object} coords
   */
  function getBrowserGeo() {
    return new Promise((resolve, reject) => {
      getCustomLatLon()
        .then((res) => {
          const { startingLat, startingLon } = res;
          if (startingLat && startingLon) {
            const latLon = {
              latitude: parseFloat(startingLat),
              longitude: parseFloat(startingLon),
            };
            setBrowserGeo(latLon);
            setMapGeo(latLon); //Set initial map coords to custom lat/lon
            resolve(latLon);
          } else {
            getCoordsFromApi()
              .then((res) => {
                if (!res) {
                  return reject("Could not get browser geolocation data");
                }
                const { latitude, longitude } = res;
                setBrowserGeo({ latitude, longitude });
                setMapGeo({ latitude, longitude }); //Set initial map coords to browser geolocation
                resolve(res);
              })
              .catch((err) => {
                reject(err);
              });
          }
        })
        .catch((err) => {
          console.log("err!", err);
        });
    });
  }

  /**
   * Retrieves weather API key and sets it
   *
   * @returns {Promise} Weather API Key
   */
  function getWeatherApiKey() {
    return new Promise((resolve, reject) => {
      getSettings()
        .then((res) => {
          if (!res || (res && !res.weatherApiKey)) {
            setSettingsMenuOpen(true);
            return reject("Weather API key missing");
          }
          setWeatherApiKey(res && res.weatherApiKey ? res.weatherApiKey : null);
          resolve();
        })
        .catch((err) => {
          reject(err);
        });
    });
  }

  /**
   * Retrieves map API key and sets it
   *
   * @returns {Promise} Weather API Key
   */
  function getMapApiKey() {
    return new Promise((resolve, reject) => {
      getSettings()
        .then((res) => {
          if (!res || (res && !res.mapApiKey)) {
            setSettingsMenuOpen(true);
            return reject("Map API key missing!");
          }
          setMapApiKey(res && res.mapApiKey ? res.mapApiKey : null);
          resolve();
        })
        .catch((err) => {
          reject(err);
        });
    });
  }

  /**
   * Retrieves reverse geolocation API key and sets it
   *
   * @returns {Promise} Weather API Key
   */
  function getReverseGeoApiKey() {
    return new Promise((resolve, reject) => {
      getSettings()
        .then((res) => {
          setAirNowApiKey(res && res.airNowApiKey ? res.airNowApiKey : null);
          if (!res || (res && !res.reverseGeoApiKey)) {
            return reject("Reverse geolocation API key missing!");
          }
          setReverseGeoApiKey(
            res && res.reverseGeoApiKey ? res.reverseGeoApiKey : null
          );
          resolve();
        })
        .catch((err) => {
          reject(err);
        });
    });
  }

  /**
   * Updates hourly weather data
   *
   * @param {Object} coords
   * @param {Number} coords.latitude latitude
   * @param {Number} coords.longitude longitude
   *
   * @returns {Promise} hourly weather data
   */
  function updateHourlyWeatherData(coords) {
    setHourlyWeatherDataErr(null);
    setHourlyWeatherDataErrMsg(null);
    const { latitude, longitude } = coords;
    return new Promise((resolve, reject) => {
      if (!coords) {
        setHourlyWeatherDataErr(true);
        return reject("No coords");
      }
      if (!weatherApiKey) {
        setHourlyWeatherDataErr(true);
        setSettingsMenuOpen(true);
        return reject("Missing weather API key");
      }

      axios
        .get(
          `/weather?type=hourly&lat=${latitude}&lon=${longitude}`
        )
        .then((res) => {
          if (!res) {
            return reject({ message: "No response" });
          }
          const { data } = res;
          setHourlyWeatherData(data);
          resolve(data);
        })
        .catch((err) => {
          setHourlyWeatherDataErr(true);
          if (err && err.message) {
            setHourlyWeatherDataErrMsg(err.message);
          }

          reject(err);
        });
    });
  }

  /**
   * Updates daily  weather data
   *
   * @param {Object} coords
   * @param {Number} coords.latitude latitude
   * @param {Number} coords.longitude longitude
   *
   * @returns {Promise} daily weather data
   */
  function updateDailyWeatherData(coords) {
    setDailyWeatherDataErr(null);
    setDailyWeatherDataErrMsg(null);
    const { latitude, longitude } = coords;
    return new Promise((resolve, reject) => {
      if (!coords) {
        setDailyWeatherDataErr(true);
        return reject("No coords");
      }
      if (!weatherApiKey) {
        setDailyWeatherDataErr(true);
        setSettingsMenuOpen(true);
        return reject("Missing weather API key");
      }
      axios
        .get(
          `/weather?type=daily&lat=${latitude}&lon=${longitude}`
        )
        .then((res) => {
          if (!res) {
            return reject({ message: "No response" });
          }
          const { data } = res;
          setDailyWeatherData(data);
          resolve(data);
        })
        .catch((err) => {
          setDailyWeatherDataErr(true);
          if (err && err.message) {
            setDailyWeatherDataErrMsg(err.message);
          }
          reject(err);
        });
    });
  }

  /**
   * Updates active NWS alerts from the Pi's cache (free, not Tomorrow.io)
   *
   * @returns {Promise} alerts list
   */
  function updateAlerts() {
    return axios
      .get("/alerts")
      .then((res) => {
        const list = res?.data?.list || [];
        setWeatherAlerts(list);
        return list;
      })
      .catch((err) => {
        console.log("could not get alerts", err);
      });
  }

  function updateSunriseSunset(coords) {
    return new Promise((resolve, reject) => {
      if (!coords) {
        setSunriseTime(null);
        setSunsetTime(null);
        return reject("No coords");
      }
      const { latitude, longitude } = coords;

      axios
        .get(
          // explicit local date: without it the service may use the UTC date,
          // which in Arizona is already tomorrow from 5 PM
          `https://api.sunrise-sunset.org/json?lat=${latitude}&lng=${longitude}&formatted=0&date=${localDate()}`
        )
        .then((res) => {
          const { results } = res?.data;
          if (results) {
            const { sunrise, sunset } = results;
            setSunriseTime(sunrise);
            setSunsetTime(sunset);
          } else {
            setSunriseTime(null);
            setSunsetTime(null);
          }
          resolve(results);
        })
        .catch((err) => {
          // keep the last times shown (a failed request is retried soon)
          reject(err);
        });
    });
  }

  /**
   * Updates current weather data
   *
   * @param {Object} coords
   * @param {Number} coords.latitude latitude
   * @param {Number} coords.longitude longitude
   *
   * @returns {Promise} current weather data
   */
  function updateCurrentWeatherData(coords) {
    setCurrentWeatherDataErr(null);
    setCurrentWeatherDataErrMsg(null);
    const { latitude, longitude } = coords;

    return new Promise((resolve, reject) => {
      if (!coords) {
        setCurrentWeatherDataErr(true);
        return reject("No coords");
      }
      if (!weatherApiKey) {
        setCurrentWeatherDataErr(true);
        setSettingsMenuOpen(true);
        return reject("Missing weather API key");
      }

      axios
        .get(
          `/weather?type=current&lat=${latitude}&lon=${longitude}`
        )
        .then((res) => {
          if (!res) {
            return reject({ message: "No response" });
          }
          const { data } = res;
          setCurrentWeatherData(data);
          resolve(data);
        })
        .catch((err) => {
          setCurrentWeatherDataErr(true);
          if (err && err.message) {
            setCurrentWeatherDataErrMsg(err.message);
          }
          reject(err);
        });
    });
  }

  /**
   * Toggles the marker on and off
   */
  function toggleMarker() {
    setMarkerIsVisible(!markerIsVisible);
  }

  /**
   * Toggles weather map animation on/off
   */
  function toggleAnimateWeatherMap() {
    const next = !animateWeatherMap;
    setAnimateWeatherMap(next);
    try {
      window.localStorage.setItem(ANIMATE_STORAGE_KEY, String(next));
    } catch (e) {
      // storage unavailable: the setting just isn't remembered
    }
  }

  /**
   * Toggles settings menu open/closed
   */
  function toggleSettingsMenuOpen() {
    if (!settingsMenuOpen) setInfoOpen(false);
    setSettingsMenuOpen(!settingsMenuOpen);
  }

  /**
   * Toggles the system info screen (closes settings when opening)
   */
  function toggleInfoOpen() {
    if (!infoOpen) setSettingsMenuOpen(false);
    setInfoOpen(!infoOpen);
  }

  /**
   * Saves settings to `settings.json`
   *
   * @param {Object} settings
   * @param {String} [settings.mapsKey]
   * @param {String} [settings.weatherKey]
   * @param {String} [settings.geoKey]
   * @param {String} [settings.airNowKey]
   * @param {String} [settings.lat]
   * @param {String} [settings.lon]
   * @returns {Promise} Resolves when complete
   */
  function saveSettingsToJson({ mapsKey, weatherKey, geoKey, airNowKey, lat, lon }) {
    // home as it was before this save: the map only moves if it changed
    const prevLat = parseFloat(customLat);
    const prevLon = parseFloat(customLon);
    return new Promise((resolve, reject) => {
      axios
        .put("/settings", {
          weatherApiKey: weatherKey,
          mapApiKey: mapsKey,
          reverseGeoApiKey: geoKey,
          airNowApiKey: airNowKey,
          startingLat: lat,
          startingLon: lon,
        }, {
          headers: settingsToken ? { "X-Settings-Token": settingsToken } : {},
        })
        .then((res) => {
          resolve(res);
          setMapApiKey(mapsKey);
          setWeatherApiKey(weatherKey);
          setReverseGeoApiKey(geoKey);
          setAirNowApiKey(airNowKey);
          // the Pi asks AirNow right after the save; pick up its answer
          setTimeout(
            () =>
              axios
                .get("/air-quality")
                .then((r) => setAirQuality(r.data || null))
                .catch(() => null),
            5000
          );
          setCustomLat(lat);
          setCustomLon(lon);
          // A new home takes effect now: same path as the arrow button. Saving
          // anything else (keys, nothing changed) leaves the map where it is.
          const newLat = parseFloat(lat);
          const newLon = parseFloat(lon);
          const homeChanged = newLat !== prevLat || newLon !== prevLon;
          if (homeChanged && !Number.isNaN(newLat) && !Number.isNaN(newLon)) {
            const home = { latitude: newLat, longitude: newLon };
            setBrowserGeo(home);
            setMapPosition(home);
            updateAlerts();
          }
        })
        .catch((err) => {
          if (err && err.response && err.response.status === 401) {
            // unlock expired: ask for the PIN again, the typed values stay
            setSettingsToken(null);
            setPinRequired(true);
          }
          reject(err);
        });
    });
  }

  const defaultContext = {
    weatherApiKey,
    getWeatherApiKey,
    reverseGeoApiKey,
    airNowApiKey,
    airQuality,
    earthquakes,
    panelScale,
    setPanelScale,
    warningFrame,
    setWarningFrame,
    getReverseGeoApiKey,
    mapApiKey,
    getMapApiKey,
    browserGeo,
    getBrowserGeo,
    darkMode,
    setDarkMode,
    mapGeo,
    setMapGeo,
    setMapPosition,
    resetMapPosition,
    panToCoords,
    setPanToCoords,
    markerIsVisible,
    toggleMarker,
    tempUnit,
    saveTempUnit,
    speedUnit,
    saveSpeedUnit,
    lengthUnit,
    saveLengthUnit,
    animateWeatherMap,
    toggleAnimateWeatherMap,
    settingsMenuOpen,
    setSettingsMenuOpen,
    toggleSettingsMenuOpen,
    infoOpen,
    setInfoOpen,
    toggleInfoOpen,
    getCustomLatLon,
    customLat,
    customLon,
    loadStoredData,
    clockTime,
    saveClockTime,
    radarOpacity,
    saveRadarOpacity,
    alertPulse,
    saveAlertPulse,
    saveSettingsToJson,
    settingsToken,
    pinRequired,
    authChecked,
    unlockSettings,
    updateCurrentWeatherData,
    updateDailyWeatherData,
    updateHourlyWeatherData,
    currentWeatherData,
    currentWeatherDataErr,
    currentWeatherDataErrMsg,
    hourlyWeatherData,
    hourlyWeatherDataErr,
    hourlyWeatherDataErrMsg,
    dailyWeatherData,
    dailyWeatherDataErr,
    dailyWeatherDataErrMsg,
    mouseHide,
    saveMouseHide,
    updateSunriseSunset,
    sunriseTime,
    sunsetTime,
    weatherAlerts,
    updateAlerts,
  };

  return (
    <AppContext.Provider value={defaultContext}>{children}</AppContext.Provider>
  );
}

AppContextProvider.propTypes = {
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.node),
    PropTypes.node,
  ]).isRequired,
};
