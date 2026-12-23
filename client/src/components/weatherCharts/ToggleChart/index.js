import React, { useContext, useMemo } from "react";
import PropTypes from "prop-types";
import { AppContext } from "~/AppContext";
import styles from "../styles.css";
import { Line } from "react-chartjs-2";
import { format } from "date-fns";
import { convertTemp, convertSpeed } from "~/services/conversions";
import { fontColor } from "../common";

/**
 * One chart per topic; `range` switches between 24 hour and 5 day data.
 * 5 day values from Tomorrow.io are daily highs/maxima, so they are labelled that way.
 */
const KINDS = {
  temp: {
    title: { hourly: "24 Hour Temp / Precipitation", daily: "5 Day High / Low Temp / Precipitation" },
    legend: { hourly: ["Temp", "Precip"], daily: ["High", "Precip"] },
    left: { field: "temperature", unit: "temp", label: "Temp" },
    // the low as a dotted line in the same colour as the temperature (told
    // apart by line style): 5 day each day's low, 24 hour the lowest hour;
    // left out if the data has no lows
    dailyLow: { field: "temperatureMin", label: "Low" },
    right: { field: "precipitationProbability", unit: "percent", label: "Precipitation" },
  },
  humidity: {
    title: { hourly: "24 Hour Dew Point / Humidity", daily: "5 Day Max Dew Point / Humidity" },
    legend: { hourly: ["Dew Point", "Humidity"], daily: ["Max Dew Pt", "Max Humidity"] },
    left: { field: "dewPoint", unit: "temp", label: "Dew Point" },
    right: { field: "humidity", unit: "percent", label: "Humidity" },
  },
  wind: {
    title: { hourly: "24 Hour Wind / Gusts", daily: "5 Day Max Wind / Gusts" },
    legend: { hourly: ["Wind", "Gusts"], daily: ["Max Wind", "Max Gusts"] },
    left: { field: "windSpeed", unit: "speed", label: "Wind" },
    right: { field: "windGust", unit: "speed", label: "Gusts", sameAxis: true },
  },
  uv: {
    title: { hourly: "24 Hour UV / Cloud Cover", daily: "5 Day Max UV / Avg Cloud Cover" },
    legend: { hourly: ["UV", "Clouds"], daily: ["Max UV", "Avg Clouds"] },
    left: { field: "uvIndex", unit: "uv", label: "UV" },
    right: { field: "cloudCover", dailyField: "cloudCoverAvg", unit: "percent", label: "Cloud Cover" },
  },
};

// solid orange main line, dashed blue second line: told apart by colour
// and by line style, never by red/green
const lineColors = (darkMode) =>
  darkMode
    ? { main: "#f0a04b", second: "#5aa9e6" }
    : { main: "#ba7517", second: "#2f6fb0" };

// fixed axis widths (px) so every chart's plot starts and ends at the same place
// keep only the bottom and top y labels: Chart.js treats maxTicksLimit as a hint
// and still picked 3 crowded labels on the Pi for the temperature and dew point charts
const bottomAndTop = (scale, ticks) =>
  ticks && ticks.length > 2 ? [ticks[0], ticks[ticks.length - 1]] : ticks;
const AXIS_WIDTH = { left: 54, right: 44 }; // fits "20 mph" and "100%" at 12 px with room for the Pi's font

// right-axis numbers match the dashed blue line
const rightAxisColor = (darkMode) => lineColors(darkMode).second;

const convert = (val, unit, { tempUnit, speedUnit }) => {
  if (val === undefined || val === null) return null;
  if (unit === "temp") return convertTemp(val, tempUnit);
  if (unit === "speed") return convertSpeed(val, speedUnit);
  return Math.round(val);
};

// Hover boxes for a real mouse only. A touchscreen tap also sends "mouse"
// events for compatibility; those must not open a box on the kiosk. The
// pointer events that come first say which kind it really was.
let lastPointerIsMouse = false;
if (typeof window !== "undefined") {
  const note = (e) => {
    lastPointerIsMouse = e.pointerType === "mouse";
  };
  window.addEventListener("pointermove", note, true);
  window.addEventListener("pointerdown", note, true);
}
const mouseOnly = {
  beforeEvent: (chart, e) => e.type === "mouseout" || lastPointerIsMouse,
};

// soft fade under the main line, top to bottom of the plot; made once per
// layout (data update or resize), never per frame
const hexA = (hex, a) =>
  `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;
const areaFill = {
  afterLayout: (chart) => {
    const area = chart.chartArea;
    chart.data.datasets.forEach((ds) => {
      if (!ds.fillFrom || !area) return;
      const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
      g.addColorStop(0, hexA(ds.fillFrom, 0.38));
      g.addColorStop(1, hexA(ds.fillFrom, 0));
      ds.backgroundColor = g;
    });
  },
};

// value suffix in the hover box
const unitText = (unit, { speedUnit }) =>
  unit === "temp" ? "°" : unit === "speed" ? (speedUnit === "mph" ? " mph" : " m/s") : unit === "percent" ? "%" : "";

const tickLabel = (val, unit, { tempUnit, speedUnit }) => {
  if (unit === "temp") return `${val} ${tempUnit.toUpperCase()}`;
  if (unit === "speed") return `${val} ${speedUnit === "mph" ? "mph" : "m/s"}`;
  if (unit === "uv") return `UV ${val}`;
  return `${val}%`;
};

const xLabel = (startTime, range, clockTime) => {
  const date = new Date(startTime);
  if (range === "daily") {
    // same day-letter labels as the original 5 day chart
    const adjusted = date.getTime() + date.getTimezoneOffset() * 60 * 1000;
    return format(new Date(adjusted), "EEE"); // Fri, Sat, Sun (was F, S, S)
  }
  if (clockTime === "12") {
    return `${format(date, "h")}${format(date, "aaaaa")}`;
  }
  return format(date, "HH");
};

/**
 * Left-axis range from the chart's own values, rounded outward to a step that
 * suits the spread: 1 (UV, dew point), 5 (wind) or 10 (temperature). Chart.js'
 * own rounding with few labels could stretch 42-82 F to 0-100 F.
 *
 * A minimum spread keeps a nearly flat day looking flat (76-77 F becomes 70-80 F).
 *
 * @param {number[]} values shown values on the left axis
 * @param {number} [minSpan] smallest bottom-to-top spread
 * @returns {{min: number, max: number}|null}
 */
export function niceBounds(values, minSpan = 0) {
  const v = values.filter((x) => typeof x === "number" && Number.isFinite(x));
  if (!v.length) return null;
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const spread = hi - lo;
  let step = spread <= 5 ? 1 : spread <= 20 ? 5 : 10;
  if (minSpan >= 10 && step < 5) step = 5; // round labels when widened (70-80 F, not 71-81)
  let min = Math.floor(lo / step) * step;
  let max = Math.ceil(hi / step) * step;
  while (max - min < Math.max(minSpan, step)) {
    // widen the side with less room, so the line sits near the middle
    if (lo - min <= max - hi) min -= step;
    else max += step;
  }
  return { min, max };
}

// smallest left-axis spread per kind of value, in the shown unit
const MIN_SPAN = { temp: 10, speed: 10, uv: 2, percent: 10 };

const chartOptions = ({ kind, range, units, darkMode, leftBounds, pixelRatio }) => {
  const k = KINDS[kind];
  const tickStyle = {
    fontColor: fontColor(darkMode),
    fontFamily: "Rubik, sans-serif",
    fontStyle: "300", // canvas text weight, as before the 500 font was added
    fontSize: 12, // readable from a few feet away (was 10)
  };
  return {
    maintainAspectRatio: false,
    // the panel may be enlarged (App: panelScale); draw at that size so lines stay sharp
    devicePixelRatio: pixelRatio,
    legend: { display: false },
    responsive: true,
    // mouse only (a tap on the kiosk switches the chart, no tooltip): point
    // anywhere in a column to see every line's value at that time
    events: ["mousemove", "mouseout"],
    hover: { mode: "index", intersect: false },
    // one compact line, e.g. "Thu: High 71° · Low 39° · Precip 0%": the charts are only
    // about 70 px tall on the kiosk layout, so a box of 3-4 lines was cut off
    tooltips: {
      mode: "index",
      intersect: false,
      displayColors: false,
      bodyFontSize: 12,
      xPadding: 6,
      yPadding: 4,
      filter: (item) => item.datasetIndex === 0,
      callbacks: {
        title: () => [],
        label: (item, data) =>
          `${item.xLabel}: ` +
          data.datasets
            .map((ds) => {
              const v = ds.data[item.index];
              return v === null || v === undefined ? null : `${ds.label} ${Math.round(v)}${ds.unitText || ""}`;
            })
            .filter(Boolean)
            .join(" · "),
      },
    },
    stacked: false,
    animation: { duration: 0 },
    title: {
      display: false,
      text: k.title[range],
      fontColor: fontColor(darkMode),
      fontFamily: "Rubik, sans-serif",
      fontSize: 11,
      padding: 4,
    },
    scales: {
      xAxes: [
        {
          ticks: { ...tickStyle, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 },
        },
      ],
      yAxes: [
        {
          type: "linear",
          display: true,
          position: "left",
          id: "y-axis-1",
          afterFit: (scale) => {
            scale.width = AXIS_WIDTH.left;
          },
          afterBuildTicks: bottomAndTop,
          ticks: {
            ...tickStyle,
            maxTicksLimit: 3,
            precision: 0, // whole numbers only, so labels fit the fixed width
            // our own range (niceBounds); one step from bottom to top = 2 labels
            ...(leftBounds
              ? { min: leftBounds.min, max: leftBounds.max, stepSize: leftBounds.max - leftBounds.min }
              : {}),
            callback: (val) => tickLabel(val, k.left.unit, units),
          },
        },
        {
          type: "linear",
          display: !k.right.sameAxis,
          position: "right",
          id: "y-axis-2",
          // keeps its width even when hidden (wind), so all four charts line up
          afterFit: (scale) => {
            scale.width = AXIS_WIDTH.right;
          },
          afterBuildTicks: bottomAndTop,
          ticks: {
            ...tickStyle,
            fontColor: rightAxisColor(darkMode),
            maxTicksLimit: 3, // 3 keeps the range tight (e.g. 40-80 F); bottomAndTop shows 2
            precision: 0,
            suggestedMin: 0,
            callback: (val) => tickLabel(val, k.right.unit, units),
          },
          gridLines: { drawOnChartArea: false },
        },
      ],
    },
  };
};

/**
 * Toggleable weather chart
 *
 * @param {Object} props
 * @param {String} props.kind temp | humidity | wind
 * @param {String} props.range hourly | daily
 * @param {Function} props.onTap called when the chart is tapped
 * @param {Function} props.onHover called with true/false as a mouse enters/leaves (not touch)
 * @returns {JSX.Element|null} chart
 */
const ToggleChart = ({ kind, range, onTap, onHover }) => {
  const {
    hourlyWeatherData,
    dailyWeatherData,
    tempUnit,
    speedUnit,
    darkMode,
    clockTime,
    panelScale,
  } = useContext(AppContext);
  const pixelRatio = (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1) * (panelScale || 1);

  const source = range === "daily" ? dailyWeatherData : hourlyWeatherData;
  const units = { tempUnit, speedUnit };

  const chartData = useMemo(() => {
    const all = source?.data?.timelines?.[0]?.intervals;
    if (!all) return null;
    // the 5 day request can return a partial 6th day; show 5 days only
    const intervals = range === "daily" ? all.slice(0, 5) : all;
    const k = KINDS[kind];
    const rightField =
      range === "daily" && k.right.dailyField ? k.right.dailyField : k.right.field;
    // 5 day: each day's low. 24 hour: a flat line at the lowest hour, so both
    // charts show a dotted Low in the same style
    let lows = [];
    if (k.dailyLow && range === "daily") {
      lows = intervals.map((e) => convert(e.values[k.dailyLow.field], k.left.unit, units));
    } else if (k.dailyLow) {
      const temps = intervals
        .map((e) => convert(e.values[k.left.field], k.left.unit, units))
        .filter((v) => v !== null);
      if (temps.length) lows = intervals.map(() => Math.min(...temps));
    }
    const lowData = lows.some((v) => v !== null) ? lows : null;
    return {
      labels: intervals.map((e) => xLabel(e.startTime, range, clockTime)),
      datasets: [
        {
          radius: 0,
          label: k.legend[range][0], // as in the legend: Temp, High, Max Wind ...
          unitText: unitText(k.left.unit, units),
          data: intervals.map((e) => convert(e.values[k.left.field], k.left.unit, units)),
          yAxisID: "y-axis-1",
          borderColor: lineColors(darkMode).main,
          backgroundColor: lineColors(darkMode).main,
          fillFrom: lineColors(darkMode).main,
          borderWidth: 2,
          fill: "start",
        },
        ...(lowData
          ? [
              {
                radius: 0,
                label: k.dailyLow.label,
                unitText: unitText(k.left.unit, units),
                data: lowData,
                yAxisID: "y-axis-1",
                borderColor: lineColors(darkMode).main,
                backgroundColor: lineColors(darkMode).main,
                borderWidth: 2,
                borderDash: [2, 3],
                fill: false,
              },
            ]
          : []),
        {
          radius: 0,
          label: k.legend[range][1],
          unitText: unitText(k.right.unit, units),
          data: intervals.map((e) => convert(e.values[rightField], k.right.unit, units)),
          yAxisID: k.right.sameAxis ? "y-axis-1" : "y-axis-2",
          borderColor: lineColors(darkMode).second,
          backgroundColor: lineColors(darkMode).second,
          borderWidth: 1.5,
          borderDash: [5, 3],
          fill: false,
        },
      ],
    };
  }, [source, kind, range, clockTime, tempUnit, speedUnit, darkMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // left-axis range from every line drawn on it (wind and gusts share it)
  const leftBounds = useMemo(
    () =>
      chartData
        ? niceBounds(
            chartData.datasets
              .filter((d) => d.yAxisID === "y-axis-1")
              .flatMap((d) => d.data),
            MIN_SPAN[KINDS[kind].left.unit] || 0
          )
        : null,
    [chartData, kind]
  );

  if (!chartData) {
    return null;
  }
  return (
    <div
      className={`${styles.container} ${styles.compact}`}
      onClick={onTap}
      onPointerEnter={(e) => e.pointerType === "mouse" && onHover && onHover(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && onHover && onHover(false)}
    >
      <div className={styles.legendRow} style={{ color: fontColor(darkMode) }}>
        <span className={styles.legendRange}>
          {range === "daily" ? "5 Day" : "24 Hour"}
        </span>
        <span className={styles.legendItem}>
          <svg width="18" height="6" aria-hidden="true">
            <line x1="0" y1="3" x2="18" y2="3" stroke={lineColors(darkMode).main} strokeWidth="2" />
          </svg>
          {KINDS[kind].legend[range][0]}
        </span>
        {chartData.datasets.length > 2 ? (
          <span className={styles.legendItem}>
            <svg width="18" height="6" aria-hidden="true">
              <line x1="0" y1="3" x2="18" y2="3" stroke={lineColors(darkMode).main} strokeWidth="2" strokeDasharray="2 3" />
            </svg>
            {KINDS[kind].dailyLow.label}
          </span>
        ) : null}
        <span className={styles.legendItem} style={{ color: rightAxisColor(darkMode) }}>
          <svg width="18" height="6" aria-hidden="true">
            <line x1="0" y1="3" x2="18" y2="3" stroke={lineColors(darkMode).second} strokeWidth="2" strokeDasharray="5 3" />
          </svg>
          {KINDS[kind].legend[range][1]}
        </span>
      </div>
      <div className={styles.chartBox}>
        <Line
          key={pixelRatio}
          plugins={[mouseOnly, areaFill]}
          data={chartData}
          options={chartOptions({ kind, range, units, darkMode, leftBounds, pixelRatio })}
        />
      </div>
    </div>
  );
};

ToggleChart.propTypes = {
  kind: PropTypes.oneOf(["temp", "humidity", "wind", "uv"]).isRequired,
  range: PropTypes.oneOf(["hourly", "daily"]).isRequired,
  onTap: PropTypes.func,
  onHover: PropTypes.func,
};

export default ToggleChart;
