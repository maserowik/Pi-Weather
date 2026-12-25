/**
 * How much daylight today gains or loses against yesterday, worked out on the
 * device (no internet). The sunrise/sunset service only gives today's times.
 */
const RAD = Math.PI / 180;
const HOUR_MS = 3600000;
const DAY_MS = 24 * HOUR_MS;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const SUNRISE_ALT = -0.833 * RAD; // sun's upper edge on the horizon, with refraction

/**
 * How far north or south the sun is (Astronomical Almanac formula, about
 * 0.01 degree). Not the one in moon.js: that uses the sky of the year 2000,
 * which by now puts the solstices a third of a day late.
 *
 * @param {Number} time ms
 * @returns {Number} declination, radians
 */
function sunDeclination(time) {
  const d = (time - J2000_MS) / DAY_MS;
  const g = RAD * (357.529 + 0.98560028 * d);
  const lon = RAD * (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g));
  const tilt = RAD * (23.439 - 0.00000036 * d);
  return Math.asin(Math.sin(tilt) * Math.sin(lon));
}

/**
 * @param {Number} noon time of midday at the place, ms
 * @param {Number} lat
 * @returns {Number|null} seconds from sunrise to sunset; null when the sun
 *   does not rise or does not set (near the poles)
 */
function dayLength(noon, lat) {
  const dec = sunDeclination(noon);
  const cosH =
    (Math.sin(SUNRISE_ALT) - Math.sin(lat * RAD) * Math.sin(dec)) /
    (Math.cos(lat * RAD) * Math.cos(dec));
  if (!(cosH > -1 && cosH < 1)) return null;
  return (Math.acos(cosH) / Math.PI) * 86400;
}

/**
 * @param {Date} date uses its local calendar day
 * @param {Number|String} latitude
 * @param {Number|String} longitude
 * @returns {{seconds: Number, kind: String}|null} seconds = change since
 *   yesterday; kind = "gaining", "losing", "shortest" or "longest" (day of the
 *   year); null when it cannot be worked out
 */
export function daylightChange(date, latitude, longitude) {
  const lat = parseFloat(latitude);
  const lon = parseFloat(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const noon =
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12) - (lon / 15) * HOUR_MS;
  const [before, today, after] = [-1, 0, 1].map((n) => dayLength(noon + n * DAY_MS, lat));
  if (before === null || today === null || after === null) return null;

  const seconds = today - before;
  let kind = seconds >= 0 ? "gaining" : "losing";
  if (today < before && today <= after) kind = "shortest";
  else if (today > before && today >= after) kind = "longest";
  return { seconds, kind };
}

/**
 * Read by its arrow and word, not by colour.
 *
 * @param {{seconds: Number, kind: String}} change from daylightChange
 * @returns {String} e.g. "▲ Gaining 1 m 27 s/day"
 */
export function daylightText({ seconds, kind }) {
  if (kind === "shortest") return "Shortest day of the year";
  if (kind === "longest") return "Longest day of the year";
  const total = Math.round(Math.abs(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const amount = total < 1 ? "under 1 s" : [m ? `${m} m` : "", s ? `${s} s` : ""].filter(Boolean).join(" ");
  return `${kind === "gaining" ? "▲ Gaining" : "▼ Losing"} ${amount}/day`;
}
