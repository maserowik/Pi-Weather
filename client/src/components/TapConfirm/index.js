import React, { useEffect } from "react";
import PropTypes from "prop-types";
import { Popup } from "react-leaflet";

const AUTO_CLOSE_MS = 5000;

/**
 * "Show weather here?" box shown where the map was tapped.
 * Nothing moves and no weather is fetched unless the check mark is tapped.
 *
 * @param {Object} props
 * @param {Object} props.latlng tapped point {lat, lng}
 * @param {Function} props.onConfirm move the pin here
 * @param {Function} props.onCancel close without changes
 * @returns {JSX.Element} Confirm box
 */
const TapConfirm = ({ latlng, onConfirm, onCancel }) => {
  // close by itself; restarts when the box moves to a new tap
  useEffect(() => {
    const t = setTimeout(onCancel, AUTO_CLOSE_MS);
    return () => clearTimeout(t);
  }, [latlng]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Popup
      position={[latlng.lat, latlng.lng]}
      closeButton={false}
      autoPan={false}
      className="tap-confirm"
      onClose={onCancel}
    >
      <div className="tap-confirm-body">
        <div className="tap-confirm-title">Show weather here?</div>
        <div className="tap-confirm-buttons">
          <div
            className="tap-confirm-btn"
            role="button"
            aria-label="Yes, show weather here"
            onClick={onConfirm}
          >
            &#10003;
          </div>
          <div
            className="tap-confirm-btn"
            role="button"
            aria-label="No, cancel"
            onClick={onCancel}
          >
            &#10005;
          </div>
        </div>
      </div>
    </Popup>
  );
};

TapConfirm.propTypes = {
  latlng: PropTypes.shape({ lat: PropTypes.number, lng: PropTypes.number })
    .isRequired,
  onConfirm: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
};

export default TapConfirm;
