/**
 * Moon phase, worked out on the device (no internet). Uses the positions of
 * the sun and moon (low-precision ephemeris, as in SunCalc / Meeus), good to
 * about 1% of illumination.
 */
const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;
const E = RAD * 23.4397; // obliquity of the Earth

const toDays = (date) => date.valueOf() / DAY_MS - 0.5 + J1970 - J2000;
const rightAscension = (l, b) =>
  Math.atan2(Math.sin(l) * Math.cos(E) - Math.tan(b) * Math.sin(E), Math.cos(l));
const declination = (l, b) =>
  Math.asin(Math.sin(b) * Math.cos(E) + Math.cos(b) * Math.sin(E) * Math.sin(l));

function sunCoords(d) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C =
    RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: declination(L, 0), ra: rightAscension(L, 0) };
}

function moonCoords(d) {
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  const dist = 385001 - 20905 * Math.cos(M);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist };
}

const PHASES = [
  "New moon",
  "Waxing crescent",
  "First quarter",
  "Waxing gibbous",
  "Full moon",
  "Waning gibbous",
  "Last quarter",
  "Waning crescent",
];

/**
 * @param {Date} [date]
 * @returns {{fraction: Number, phase: Number, name: String, step: Number}}
 *   fraction = share lit (0..1); phase = 0 new, 0.25 first quarter,
 *   0.5 full, 0.75 last quarter; step = 0..27 for the 28 moon icons
 */
export function moonPhase(date = new Date()) {
  const d = toDays(date);
  const s = sunCoords(d);
  const m = moonCoords(d);
  const sdist = 149598000; // km
  const phi = Math.acos(
    Math.sin(s.dec) * Math.sin(m.dec) +
      Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra)
  );
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angle = Math.atan2(
    Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) -
      Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra)
  );
  const fraction = (1 + Math.cos(inc)) / 2;
  const phase = 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI;
  // names: quarters/new/full get a narrow window around their exact point
  let name;
  if (phase < 0.0339 || phase >= 0.9661) name = PHASES[0];
  else if (phase < 0.2161) name = PHASES[1];
  else if (phase < 0.2839) name = PHASES[2];
  else if (phase < 0.4661) name = PHASES[3];
  else if (phase < 0.5339) name = PHASES[4];
  else if (phase < 0.7161) name = PHASES[5];
  else if (phase < 0.7839) name = PHASES[6];
  else name = PHASES[7];
  return { fraction, phase, name, step: Math.round(phase * 28) % 28 };
}
