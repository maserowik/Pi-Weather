/**
 * Time left until an alert ends, in plain words.
 *
 * @param {String} iso end time (ISO 8601)
 * @param {Number} now ms since epoch
 * @returns {String|null} e.g. "ends in 31 h 5 m", "ends in 42 m", "ends in 2 d 7 h"
 */
export function endsIn(iso, now) {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return null;
  const mins = Math.ceil((t - now) / 60000);
  if (mins <= 0) return null;
  if (mins < 60) return `ends in ${mins} m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 48) return `ends in ${h} h ${m} m`;
  return `ends in ${Math.floor(h / 24)} d ${h % 24} h`;
}
