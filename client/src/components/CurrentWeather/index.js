import React, { useContext, useEffect, useRef, useState } from "react";
import { AppContext } from "~/AppContext";
import styles from "./styles.css";
import { convertTemp, convertSpeed } from "~/services/conversions";

import { InlineIcon } from "@iconify/react";
import nightClear from "@iconify/icons-wi/night-clear";
import daySunny from "@iconify/icons-wi/day-sunny";
import dayCloudy from "@iconify/icons-wi/day-cloudy";
import nightAltCloudy from "@iconify/icons-wi/night-alt-cloudy";
import dayRain from "@iconify/icons-wi/day-rain";
import nightRain from "@iconify/icons-wi/night-rain";
import humidityAlt from "@iconify/icons-carbon/humidity-alt";
import cloudIcon from "@iconify/icons-wi/cloud";
import strongWind from "@iconify/icons-wi/strong-wind";
import directionUp from "@iconify/icons-wi/direction-up";
import snowIcon from "@iconify/icons-ion/snow";
import rainIcon from "@iconify/icons-wi/rain";
import rainMix from "@iconify/icons-wi/rain-mix";
import thunderstormIcon from "@iconify/icons-wi/thunderstorm";
import fogIcon from "@iconify/icons-wi/fog";
import cloudyIcon from "@iconify/icons-wi/cloudy";
import daySunnyOvercast from "@iconify/icons-wi/day-sunny-overcast";

/**
 * Small rising/falling mark after the big temperature.
 *
 * @param {{changeC: number, minutes: number}} trend from the server (home only)
 * @param {string} unit "f" or "c"
 * @returns {{text: string, label: string}|null} null when steady or unknown
 */
function trendText(trend, unit) {
  if (!trend || typeof trend.changeC !== "number") return null;
  const isC = unit && unit.toLowerCase() === "c";
  const change = Math.round(isC ? trend.changeC : (trend.changeC * 9) / 5);
  if (change === 0) return null; // under 1 degree: steady
  const dir = change > 0 ? "up" : "down";
  return {
    text: `${change > 0 ? "↑" : "↓"}${Math.abs(change)}°`,
    label: `${dir} ${Math.abs(change)}° in the last ${trend.minutes} min`,
  };
}

const FEELS_MIN_DIFF_C = 5 / 3; // 3 °F

// 8 compass points, clockwise from north
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const CALM_MS = 0.45; // under 1 mph: no direction shown

/**
 * Wind direction for the stats grid.
 * NWS/Tomorrow.io give the direction the wind comes FROM, in degrees.
 *
 * @param {number} speed wind speed in m/s
 * @param {number} deg direction the wind comes from (0 = north, 90 = east)
 * @returns {{name: string, toward: number}|null} null when calm or unknown
 */
function windFrom(speed, deg) {
  if (typeof deg !== "number" || Number.isNaN(deg)) return null;
  if (!(speed >= CALM_MS)) return null;
  const d = ((deg % 360) + 360) % 360;
  return {
    name: COMPASS[Math.round(d / 45) % 8],
    toward: (d + 180) % 360, // the arrow points where the wind is going
  };
}

/**
 * Current weather conditions
 * https://docs.tomorrow.io/reference/weather-data-layers
 *
 * @returns {JSX.Element} Current weather conditions component
 */
const CurrentWeather = () => {
  const {
    currentWeatherData,
    tempUnit,
    speedUnit,
    sunriseTime,
    sunsetTime,
    darkMode,
    airQuality,
    dailyWeatherData,
  } = useContext(AppContext);
  const [glowing, endGlow] = useBeatForecastGlow(
    currentWeatherData?.data?.timelines?.[0]?.intervals?.[0]?.values?.temperature,
    dailyWeatherData,
    tempUnit
  );
  const weatherData =
    currentWeatherData?.data?.timelines?.[0]?.intervals[0]?.values;
  if (weatherData) {
    const {
      cloudCover,
      humidity,
      precipitationType,
      precipitationProbability,
      temperature,
      weatherCode,
      windSpeed,
      windDirection,
      temperatureApparent,
      uvIndex,
    } = weatherData;
    const uv = uvLevel(uvIndex);
    const wind = windFrom(windSpeed, windDirection);
    const trend = trendText(currentWeatherData.trend, tempUnit);
    const aqi = aqiLevel(airQuality);
    // only when it tells you something: wind chill or heat 3 °F (1.67 °C) or more away
    const feelsLike =
      typeof temperatureApparent !== "number" ||
      typeof temperature !== "number" ||
      Math.abs(temperatureApparent - temperature) < FEELS_MIN_DIFF_C
        ? null
        : convertTemp(temperatureApparent, tempUnit);
    const daylight =
      sunriseTime && sunsetTime
        ? isDaylight(new Date(sunriseTime), new Date(sunsetTime))
        : true;
    const { icon: weatherIcon, desc: weatherDesc } =
      parseWeatherCode(weatherCode, daylight) || {};

    return (
      <div className={styles.container}>
        <div
          className={`${styles.currentTemp} ${glowing ? styles.beatHigh : ""} ${
            String(convertTemp(temperature, tempUnit)).length >= 3 ? styles.wide : ""
          }`}
          style={{ color: tempColor(temperature, darkMode) }}
          title={glowing ? "Warmer than today's forecast high" : undefined}
          onAnimationEnd={(e) => e.target === e.currentTarget && endGlow()}
        >
          {/* key: a new number fades in once; nothing runs between updates */}
          <span key={convertTemp(temperature, tempUnit)} className={styles.fadeIn}>
            {convertTemp(temperature, tempUnit)}°
          </span>
          {trend ? (
            <span className={styles.trend} title={trend.label}>
              {trend.text}
            </span>
          ) : null}
        </div>
        <div className={styles.iconContainer}>
          <div className={styles.weatherIcon}>
            {weatherIcon ? (
              <InlineIcon
                icon={weatherIcon}
                style={
                  weatherIcon === daySunny
                    ? { color: darkMode ? "#fac775" : "#ba7517" }
                    : undefined
                }
              />
            ) : null}
          </div>
        </div>
        <div className={styles.stats}>
          <div className={styles.statGrid}>
            <InlineIcon icon={precipitationType === 2 ? snowIcon : rainIcon} />
            <span className={styles.statLabel}>
              {precipitationType === 2 ? "Snow" : "Rain"}
            </span>
            <span key={`r${precipitationProbability}`} className={styles.fadeIn}>{precipitationProbability}%</span>
            <InlineIcon icon={cloudIcon} />
            <span className={styles.statLabel}>Clouds</span>
            <span key={`c${parseInt(cloudCover)}`} className={styles.fadeIn}>{parseInt(cloudCover)}%</span>
            {wind ? (
              <InlineIcon
                icon={directionUp}
                className={styles.windArrow}
                style={{ transform: `rotate(${wind.toward}deg)` }}
                aria-label={`Wind from the ${wind.name}`}
              />
            ) : (
              <InlineIcon icon={strongWind} />
            )}
            <span className={styles.statLabel}>
              {wind ? `${wind.name} wind` : "Wind"}
            </span>
            <span key={`w${convertSpeed(windSpeed, speedUnit)}`} className={`${styles.textUnit} ${styles.fadeIn}`}>
              {convertSpeed(windSpeed, speedUnit)}
              <span>{speedUnit === "mph" ? " mph" : " m/s"}</span>
            </span>
            <InlineIcon icon={humidityAlt} />
            <span className={styles.statLabel}>Humid</span>
            <span key={`h${parseInt(humidity)}`} className={styles.fadeIn}>{parseInt(humidity)}%</span>
          </div>
        </div>
        <div className={styles.description}>
          {weatherDesc || ""}
          {feelsLike !== null ? (
            <span
              className={styles.feelsLike}
              style={{ color: darkMode ? "#fac775" : "#854f0b" }}
            >
              {weatherDesc ? " \u00b7 " : ""}Feels {feelsLike}
              {"\u00b0"}
            </span>
          ) : null}
          <span className={styles.badges}>
            {uv ? (
              <span className={`${styles.uvBadge} ${styles[uv.cls]}`}>
                UV {Math.round(uvIndex)} {uv.label}
              </span>
            ) : null}
            {aqi ? (
              <span
                className={`${styles.uvBadge} ${styles.aqiBadge} ${styles[aqi.cls]}`}
              >
                AQI {aqi.value} {aqi.short}
              </span>
            ) : null}
          </span>
        </div>
      </div>
    );
  } else {
    return <div></div>;
  }
};

const TEMP_STOPS = {
  dark: [
    [20, [110, 160, 255]],
    [40, [140, 190, 245]],
    [55, [200, 222, 246]],
    [62, [246, 246, 244]],
    [68, [246, 246, 244]],
    [78, [252, 214, 120]],
    [90, [247, 160, 70]],
    [100, [240, 115, 60]],
    [110, [232, 80, 60]],
  ],
  light: [
    [20, [20, 70, 170]],
    [40, [30, 95, 165]],
    [55, [70, 110, 150]],
    [62, [58, 57, 56]],
    [68, [58, 57, 56]],
    [78, [150, 105, 10]],
    [90, [186, 100, 20]],
    [100, [180, 70, 20]],
    [110, [165, 45, 30]],
  ],
};

/**
 * Big temperature colour, by °F: icy blue (20 and below), blue, white
 * (60-68), gold, orange, red-orange (110 and up). Blue to orange only, no
 * green, and the brightness changes along the way, so it reads with red-green
 * colour blindness; the number itself always carries the meaning.
 *
 * @param {Number} celsius temperature from the API
 * @param {Boolean} darkMode dark or light panel
 * @returns {String} css colour
 */
export function tempColor(celsius, darkMode) {
  if (typeof celsius !== "number") return undefined;
  const f = (celsius * 9) / 5 + 32;
  const stops = TEMP_STOPS[darkMode ? "dark" : "light"];
  if (f <= stops[0][0]) return `rgb(${stops[0][1].join(", ")})`;
  for (let i = 1; i < stops.length; i += 1) {
    const [f1, c1] = stops[i];
    if (f <= f1) {
      const [f0, c0] = stops[i - 1];
      const t = (f - f0) / (f1 - f0);
      return `rgb(${c0.map((v, j) => Math.round(v + (c1[j] - v) * t)).join(", ")})`;
    }
  }
  return `rgb(${stops[stops.length - 1][1].join(", ")})`;
}

const GLOW_FROM_HOUR = 9; // the afternoon high, not a warm night
const GLOW_UNTIL_HOUR = 19;

/**
 * True for one short glow when the temperature first beats today's forecast
 * high (shown units, whole degrees), once per day, 9 AM - 7 PM.
 *
 * @param {Number} tempC current temperature
 * @param {Object} daily 5 day data; the first day's temperature is today's high
 * @param {String} tempUnit
 * @returns {Array} [glowing, endGlow]
 */
function useBeatForecastGlow(tempC, daily, tempUnit) {
  const glowedDay = useRef(null);
  const [glowing, setGlowing] = useState(false);
  const today = daily?.data?.timelines?.[0]?.intervals?.[0];
  const highC = today?.values?.temperature;
  const todayStart = today?.startTime;
  useEffect(() => {
    if (typeof tempC !== "number" || typeof highC !== "number" || !todayStart) return;
    const now = new Date();
    const day = now.toDateString();
    if (new Date(todayStart).toDateString() !== day) return;
    if (now.getHours() < GLOW_FROM_HOUR || now.getHours() >= GLOW_UNTIL_HOUR) return;
    if (glowedDay.current === day) return;
    if (Number(convertTemp(tempC, tempUnit)) > Number(convertTemp(highC, tempUnit))) {
      glowedDay.current = day;
      setGlowing(true);
    }
  }, [tempC, highC, todayStart, tempUnit]);
  return [glowing, () => setGlowing(false)];
}

/**
 * UV index level (WHO scale). Colour is paired with a word, never colour alone.
 *
 * @param {Number} uvi UV index
 * @returns {Object|null} label and style class
 */
/**
 * AQI badge from the Pi's AirNow reading. The number and a short word always
 * show, so the meaning never rests on the EPA colour alone.
 *
 * @param {Object} air { reading: { aqi, category } } from /air-quality
 * @returns {Object|null} { value, short, cls }
 */
function aqiLevel(air) {
  const r = air && air.reading;
  if (!r || !Number.isFinite(r.aqi)) return null;
  const v = r.aqi;
  if (v <= 50) return { value: v, short: "Good", cls: "aqiGood" };
  if (v <= 100) return { value: v, short: "Moderate", cls: "aqiModerate" };
  if (v <= 150) return { value: v, short: "USG", cls: "aqiUsg" };
  if (v <= 200) return { value: v, short: "Unhealthy", cls: "aqiUnhealthy" };
  if (v <= 300) return { value: v, short: "V. Unhealthy", cls: "aqiVery" };
  return { value: v, short: "Hazardous", cls: "aqiHazardous" };
}

function uvLevel(uvi) {
  if (uvi === undefined || uvi === null) return null;
  if (uvi < 3) return { label: "Low", cls: "uvLow" };
  if (uvi < 6) return { label: "Mod", cls: "uvModerate" };
  if (uvi < 8) return { label: "High", cls: "uvHigh" };
  if (uvi < 11) return { label: "V High", cls: "uvVeryHigh" };
  return { label: "Extreme", cls: "uvExtreme" };
}

/**
 * Parse weather code
 *
 * https://docs.tomorrow.io/reference/data-layers-weather-codes
 *
 * @param {String} code
 * @param {Boolean} [isDay] if it is currently day
 * @returns {Object} weather description and icon
 */
const parseWeatherCode = (code, isDay) => {
  switch (code) {
    case 6201:
      return { desc: "Heavy freezing rain", icon: isDay ? dayRain : nightRain };
    case 6001:
      return { desc: "Freezing rain", icon: isDay ? dayRain : nightRain };
    case 6200:
      return { desc: "Light freezing rain", icon: isDay ? dayRain : nightRain };
    case 6000:
      return { desc: "Freezing drizzle", icon: rainMix };
    case 7101:
      return { desc: "Heavy ice pellets", icon: rainMix };
    case 7000:
      return { desc: "Ice pellets", icon: rainMix };
    case 7102:
      return { desc: "Light ice pellets", icon: rainMix };
    case 5101:
      return { desc: "Heavy snow", icon: snowIcon };
    case 5000:
      return { desc: "Show", icon: snowIcon };
    case 5100:
      return { desc: "Light snow", icon: snowIcon };
    case 5001:
      return { desc: "Flurries", icon: snowIcon };
    case 8000:
      return { desc: "Thunder storm", icon: thunderstormIcon };
    case 4201:
      return { desc: "Heavy rain", icon: isDay ? dayRain : nightRain };
    case 4001:
      return { desc: "Rain", icon: isDay ? dayRain : nightRain };
    case 4200:
      return { desc: "Light rain", icon: isDay ? dayRain : nightRain };
    case 4000:
      return { desc: "Drizzle", icon: rainMix };
    case 2100:
      return { desc: "Light fog", icon: fogIcon };
    case 2000:
      return { desc: "Fog", icon: fogIcon };
    case 1001:
      return { desc: "Cloudy", icon: cloudyIcon };
    case 1102:
      return { desc: "Mostly cloudy", icon: cloudyIcon };
    case 1101:
      return {
        desc: "Partly cloudy",
        icon: isDay ? daySunnyOvercast : nightAltCloudy,
      };
    case 1100:
      return { desc: "Mostly clear", icon: isDay ? dayCloudy : nightAltCloudy };
    case 1000:
      return { desc: "Clear", icon: isDay ? daySunny : nightClear };
    case 3001:
      return { desc: "Wind", icon: strongWind };
    case 3000:
      return { desc: "Light wind", icon: strongWind };
    case 3002:
      return { desc: "Strong wind", icon: strongWind };
  }
};

/**
 * Determine if it is currently daylight
 *
 * @param {Date} sunrise
 * @param {Date} sunset
 * @returns {Boolean} if current time is during daylight
 */
function isDaylight(sunrise, sunset) {
  const sunriseTime = new Date(sunrise).getTime();
  const sunsetTime = new Date(sunset).getTime();
  const now = new Date().getTime();
  return !!(now > sunriseTime && now < sunsetTime);
}

export default CurrentWeather;
