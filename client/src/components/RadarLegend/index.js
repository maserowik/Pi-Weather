import React, { useContext } from "react";
import PropTypes from "prop-types";
import { AppContext } from "~/AppContext";
import {
  RAIN_COLORS,
  RAIN_GROUPS,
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
 * Radar colour legend, bottom-right of the map.
 * Swatches are drawn at the radar's own opacity over the map colour,
 * so they look the way the radar looks on the map.
 *
 * @returns {JSX.Element} legend
 */
const RadarLegend = () => {
  const { darkMode, radarOpacity } = useContext(AppContext);
  const base = darkMode ? MAP_BASE.dark : MAP_BASE.light;
  return (
    <div className={`${styles.legend} ${darkMode ? styles.dark : styles.light}`}>
      <div className={styles.heading}>Radar · rain</div>
      <Scale colors={RAIN_COLORS} base={base} opacity={radarOpacity} />
      <div className={styles.labels}>
        {RAIN_GROUPS.map((g, i) => (
          <span
            key={g.label}
            style={{
              flex: g.span,
              textAlign:
                i === 0 ? "left" : i === RAIN_GROUPS.length - 1 ? "right" : "center",
            }}
          >
            {g.label}
          </span>
        ))}
      </div>
      <div className={styles.heading}>Snow</div>
      <Scale colors={SNOW_COLORS} base={base} opacity={radarOpacity} />
      <div className={`${styles.labels} ${styles.ends}`}>
        <span>Light</span>
        <span>Heavy</span>
      </div>
    </div>
  );
};

export default RadarLegend;
