/**
 * Radar layer settings shared by the map and its legend.
 * RainViewer serves only Universal Blue (scheme 2) since Jan 1, 2026.
 * Colours: RainViewer's published table (rainviewer_api_colors_table.csv).
 */
export const RADAR_SCHEME = 2; // Universal Blue
export const RADAR_OPTIONS = "1_1"; // smoothed, snow colours on
export const RADAR_OPACITY = 0.5; // default 50%: bands separate more by brightness over the map
export const RADAR_OPACITY_STEP = 0.05; // Settings: RADAR OVERLAY slider, 0-100% in 5% steps

/** A saved or dragged value as a valid opacity (0-1, 5% steps), or null. */
export function cleanRadarOpacity(v) {
  const n = Number(v);
  if (v === null || v === "" || !Number.isFinite(n) || n < 0 || n > 1) return null;
  return Number((Math.round(n / RADAR_OPACITY_STEP) * RADAR_OPACITY_STEP).toFixed(2));
}

// 15-65+ dBZ rain bands
export const RAIN_COLORS = [
  "#88ddee", "#00a3e0", "#0077aa", "#005588", // light
  "#ffee00", "#ffaa00", // moderate
  "#ff4400", "#c10000", // heavy
  "#ffaaff", "#ff77ff", "#ffffff", // extreme / hail
];
export const RAIN_GROUPS = [
  { label: "Light", span: 4 },
  { label: "Moderate", span: 2 },
  { label: "Heavy", span: 2 },
  { label: "Extreme", span: 3 },
];
export const SNOW_COLORS = [
  "#bfffff", "#9fdfff", "#7fbfff", "#5f9fff",
  "#3f7fff", "#1f5fff", "#003fff", "#000fff",
];
// approximate Mapbox base colours, so swatches look like radar over the map
export const MAP_BASE = { dark: "#343332", light: "#f2f2ef" };
