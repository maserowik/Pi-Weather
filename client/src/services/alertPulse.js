/**
 * How long a Severe or Extreme alert banner, and the glance line's "frost
 * risk" note, pulse after they first appear; then they stay solid in their
 * colour (icon and words unchanged).
 * Settings: ALERT & FROST PULSE slider, left = no pulse, right = constant.
 *
 * Measured Dec 12-14, 2026 on the Pi Zero 2 W: a constantly pulsing banner
 * keeps the load at about 2 and the Pi about 20 C warmer (the browser redraws
 * the whole time, screen on or off); the frost note did the same overnight
 * Dec 14-15 (surf 85% CPU with the radar stopped).
 */
export const ALERT_PULSE_STEPS = [
  { ms: 0, label: "Off" },
  { ms: 30 * 1000, label: "30 sec" },
  { ms: 60 * 1000, label: "1 min" },
  { ms: 5 * 60 * 1000, label: "5 min" },
  { ms: 15 * 60 * 1000, label: "15 min" },
  { ms: 60 * 60 * 1000, label: "1 hour" },
  { ms: Infinity, label: "Constant" },
];
export const ALERT_PULSE_DEFAULT = ALERT_PULSE_STEPS.length - 1; // constant, as before

/**
 * @param {*} v stored or slider value
 * @returns {Number|null} step index, or null if not valid
 */
export function cleanAlertPulse(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 0 || n >= ALERT_PULSE_STEPS.length) return null;
  return n;
}
