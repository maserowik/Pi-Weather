import React, { memo } from "react";
import PropTypes from "prop-types";
import { Marker } from "react-leaflet";
import L from "leaflet";
import styles from "./styles.css";

const MAX_SHOWN = 20; // the Pi sends the 30 nearest home; draw the 20 nearest
const LABEL_GAP_DEG = 1; // in a cluster only the biggest is labelled (labels would overlap)

/**
 * Ids of the quakes that get a magnitude label: biggest first, skipping any
 * within LABEL_GAP_DEG of one already labelled
 *
 * @param {Array} quakes {id, mag, lat, lon}
 * @returns {Set} ids
 */
export function labelled(quakes) {
  const done = [];
  [...quakes]
    .sort((a, b) => b.mag - a.mag)
    .forEach((q) => {
      if (!done.some((d) => Math.abs(d.lat - q.lat) < LABEL_GAP_DEG && Math.abs(d.lon - q.lon) < LABEL_GAP_DEG)) {
        done.push(q);
      }
    });
  return new Set(done.map((q) => q.id));
}

/**
 * Ring diameter in px: M2.5 = 8, M4.5 = 20, M6.5 = 32
 *
 * @param {Number} mag magnitude
 * @returns {Number} px
 */
export function ringSize(mag) {
  return Math.round(8 + Math.max(0, mag - 2.5) * 6);
}

/**
 * One map mark per earthquake (USGS, M2.5+, past day): a ring sized by
 * magnitude with the magnitude written beside it, so it reads without colour
 * (in a tight cluster only the biggest is labelled).
 * Taps pass through to the map. Memoized: the radar animation redraws the map
 * every second, but these only change when the Pi's list changes.
 *
 * @param {Object} props
 * @param {Array} props.quakes {id, mag, lat, lon}
 * @param {Boolean} props.dark dark map
 * @returns {JSX.Element[]} markers
 */
const QuakeMarkers = ({ quakes, dark }) => {
  const shown = (quakes || []).slice(0, MAX_SHOWN);
  const withLabel = labelled(shown);
  return shown.map((q) => {
    const size = ringSize(q.mag);
    const label = withLabel.has(q.id) ? `<span class="${styles.mag}">${q.mag.toFixed(1)}</span>` : "";
    const icon = L.divIcon({
      className: `${styles.quake} ${dark ? styles.dark : styles.light}`,
      html: `<span class="${styles.ring}" style="width:${size}px;height:${size}px"></span>${label}`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    return <Marker key={q.id} position={[q.lat, q.lon]} icon={icon} interactive={false} keyboard={false} />;
  });
};

QuakeMarkers.propTypes = {
  quakes: PropTypes.array,
  dark: PropTypes.bool,
};

export default memo(QuakeMarkers);
