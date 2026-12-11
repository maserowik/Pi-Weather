import React, { useContext } from "react";
import PropTypes from "prop-types";
import { AppContext } from "~/AppContext";
import {
  RAIN_COLORS,
  SNOW_COLORS,
  MAP_BASE,
} from "~/services/radar";
import styles from "./styles.css";

const Scale = ({ colors, base, opacity }) => (
  <div className={styles.scale} style={{ background: base }}>
    {colors.map((c, i) => (
      <span key={i} style={{ background: c, opacity }} />
    ))}
  </div>
);

Scale.propTypes = {
  colors: PropTypes.arrayOf(PropTypes.string).isRequired,
  base: PropTypes.string.isRequired,
  opacity: PropTypes.number.isRequired,
};

/**
 * Radar colour legend, bottom-right of the map: a compact strip, one bar for
 * rain and one for snow, each named, with "light" and "extreme" at the ends.
 * Swatches are drawn at the radar's own opacity over the map colour,
 * so they look the way the radar looks on the map. Taps pass through.
 *
 * @returns {JSX.Element} legend
 */
const RadarLegend = () => {
  const { darkMode, radarOpacity } = useContext(AppContext);
  const base = darkMode ? MAP_BASE.dark : MAP_BASE.light;
  return (
    <div className={`${styles.legend} ${darkMode ? styles.dark : styles.light}`}>
      <div className={styles.row}>
        <span className={styles.name}>Rain</span>
        <Scale colors={RAIN_COLORS} base={base} opacity={radarOpacity} />
      </div>
      <div className={styles.row}>
        <span className={styles.name}>Snow</span>
        <Scale colors={SNOW_COLORS} base={base} opacity={radarOpacity} />
      </div>
      <div className={styles.ends}>
        <span>light</span>
        <span>extreme</span>
      </div>
    </div>
  );
};

export default RadarLegend;
