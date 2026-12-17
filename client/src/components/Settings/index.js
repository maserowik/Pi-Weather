import React, { useContext, useState, useEffect } from "react";
import styles from "./styles.css";
import { AppContext } from "~/AppContext";
import { CSSTransition } from "react-transition-group";
import { InlineIcon } from "@iconify/react";
import closeFilled from "@iconify/icons-carbon/close-filled";
import roundSaveAlt from "@iconify/icons-ic/round-save-alt";
import undoIcon from "@iconify/icons-dashicons/undo";
import closeSharp from "@iconify/icons-ion/close-sharp";
import PropTypes from "prop-types";
import "!style-loader!css-loader!./animations.css";
import PinPad from "~/components/PinPad";
import { RADAR_OPACITY_STEP } from "~/services/radar";
import { ALERT_PULSE_STEPS } from "~/services/alertPulse";
import MailPage from "./MailPage";
import ScreenshotPage from "./ScreenshotPage";
import ScreenPage from "./ScreenPage";

/**
 * Settings page
 *
 * @returns {JSX.Element} Settings page
 */
const Settings = () => {
  const {
    settingsMenuOpen,
    weatherApiKey,
    mapApiKey,
    reverseGeoApiKey,
    airNowApiKey,
    customLat,
    customLon,
    setSettingsMenuOpen,
    mouseHide,
    saveMouseHide,
    pinRequired,
    authChecked,
    settingsToken,
  } = useContext(AppContext);

  const [mapsKey, setMapsKey] = useState(null);
  const [weatherKey, setWeatherKey] = useState(null);
  const [geoKey, setGeoKey] = useState(null);
  const [airNowKey, setAirNowKey] = useState(null);
  const [lat, setLat] = useState(null);
  const [lon, setLon] = useState(null);
  const [page, setPage] = useState("main"); // "main", "mail", "shots" or "screen"

  const [currentMapsKey, setCurrentMapsKey] = useState(null);
  const [currentWeatherKey, setCurrentWeatherKey] = useState(null);
  const [currentGeoKey, setCurrentGeoKey] = useState(null);
  const [currentAirNowKey, setCurrentAirNowKey] = useState(null);
  const [currentLat, setCurrentLat] = useState(null);
  const [currentLon, setCurrentLon] = useState(null);

  useEffect(() => {
    setCurrentMapsKey(mapApiKey);
    setCurrentWeatherKey(weatherApiKey);
    setCurrentGeoKey(reverseGeoApiKey);
    setCurrentAirNowKey(airNowApiKey);
    setCurrentLat(customLat);
    setCurrentLon(customLon);
  }, [
    mapApiKey,
    weatherApiKey,
    reverseGeoApiKey,
    airNowApiKey,
    customLat,
    customLon,
    currentGeoKey,
    mouseHide,
    saveMouseHide,
  ]);

  useEffect(() => {
    if (mapApiKey) {
      setMapsKey(mapApiKey);
    }
    if (weatherApiKey) {
      setWeatherKey(weatherApiKey);
    }
    if (reverseGeoApiKey) {
      setGeoKey(reverseGeoApiKey);
    }
    if (airNowApiKey) {
      setAirNowKey(airNowApiKey);
    }
    if (customLat) {
      setLat(customLat);
    }
    if (customLon) {
      setLon(customLon);
    }
  }, [mapApiKey, weatherApiKey, reverseGeoApiKey, airNowApiKey, customLon, customLat]);

  return (
    <CSSTransition
      in={settingsMenuOpen}
      unmountOnExit
      timeout={300}
      classNames="animate"
    >
      <div className={styles.container}>
        {!authChecked || (pinRequired && !settingsToken) ? (
          <PinPad
            waiting={!authChecked}
            onCancel={() => setSettingsMenuOpen(false)}
          />
        ) : null}
        <div className={styles.header}>
          {page === "mail"
            ? "SETTINGS · EMAIL & UPDATES"
            : page === "shots"
            ? "SETTINGS · SCREENSHOTS"
            : page === "screen"
            ? "SETTINGS · SCREEN"
            : "SETTINGS"}
        </div>
        <div
          className={styles.closeButton}
          onClick={() => {
            setSettingsMenuOpen(false);
          }}
        >
          <InlineIcon icon={closeSharp} />
        </div>
        {page === "mail" ? (
          <MailPage onBack={() => setPage("main")} />
        ) : page === "shots" ? (
          <ScreenshotPage onBack={() => setPage("main")} />
        ) : page === "screen" ? (
          <ScreenPage onBack={() => setPage("main")} />
        ) : (
        <div className={styles.settingsContainer}>
          <ToggleButtons />
          <Input
            label={"MAPS API KEY"}
            hint={"mapbox.com"}
            val={mapsKey}
            current={currentMapsKey}
            cb={setMapsKey}
            required={true}
          />
          <Input
            label={"WEATHER API KEY"}
            hint={"tomorrow.io"}
            val={weatherKey}
            current={currentWeatherKey}
            cb={setWeatherKey}
            required={true}
          />
          <Input
            label={"GEOLOCATION API KEY"}
            hint={"locationiq.com"}
            val={geoKey}
            current={currentGeoKey}
            cb={setGeoKey}
          />
          <Input
            label={"AIR QUALITY API KEY (AIRNOW)"}
            hint={"docs.airnowapi.org/account/request"}
            val={airNowKey}
            current={currentAirNowKey}
            cb={setAirNowKey}
          />
          <Input
            label={"CUSTOM STARTING LATITUDE"}
            val={lat}
            cb={setLat}
            current={currentLat}
          />
          <Input
            label={"CUSTOM STARTING LONGITUDE"}
            val={lon}
            cb={setLon}
            current={currentLon}
          />
          <div className={styles.bottomButtonContainer}>
            <div>
              <div className={styles.label}>HIDE MOUSE</div>
              <ToggleButton
                button1Label={"ON"}
                button2Label={"OFF"}
                val={mouseHide}
                button1Val={true}
                button2Val={false}
                cb={saveMouseHide}
              />
            </div>
            <div className={styles.saveButtonContainer}>
              <div
                className={`${styles.button} ${styles.textButton} ${
                  !mouseHide ? styles.showMouse : ""
                }`}
                onClick={() => setPage("mail")}
              >
                EMAIL &amp; UPDATES
              </div>
            </div>
            <div className={styles.saveButtonContainer}>
              <div
                className={`${styles.button} ${styles.textButton} ${
                  !mouseHide ? styles.showMouse : ""
                }`}
                onClick={() => setPage("shots")}
              >
                SCREENSHOTS
              </div>
            </div>
            <div className={styles.saveButtonContainer}>
              <div
                className={`${styles.button} ${styles.textButton} ${
                  !mouseHide ? styles.showMouse : ""
                }`}
                onClick={() => setPage("screen")}
              >
                SCREEN
              </div>
            </div>
            <div className={styles.saveButtonContainer}>
              <SaveButton
                mapsKey={mapsKey}
                weatherKey={weatherKey}
                geoKey={geoKey}
                airNowKey={airNowKey}
                lat={lat}
                lon={lon}
              />
            </div>
          </div>
        </div>
        )}
      </div>
    </CSSTransition>
  );
};

export default Settings;

/**
 * Save button
 *
 * @param {Object} props
 * @param {String} [props.mapsKey]
 * @param {String} [props.weatherKey]
 * @param {String} [props.geoKey]
 * @param {String} [props.airNowKey]
 * @param {String} [props.lat]
 * @param {String} [props.lon]
 * @returns {JSX.Element} Save button
 */
const SaveButton = ({ mapsKey, weatherKey, geoKey, airNowKey, lat, lon }) => {
  const { saveSettingsToJson, setSettingsMenuOpen, mouseHide } = useContext(
    AppContext
  );
  return (
    <div
      className={`${styles.button} ${styles.saveButton} ${
        !mouseHide ? styles.showMouse : ""
      }`}
      onClick={() => {
        saveSettingsToJson({ mapsKey, weatherKey, geoKey, airNowKey, lat, lon })
          .then(() => {
            setSettingsMenuOpen(false);
          })
          .catch((err) => {
            console.log("err!", err);
          });
      }}
    >
      <div className={styles.label}>SAVE</div>
      <div>
        <InlineIcon icon={roundSaveAlt} />
      </div>
    </div>
  );
};

SaveButton.propTypes = {
  mapsKey: PropTypes.string,
  weatherKey: PropTypes.string,
  geoKey: PropTypes.string,
  airNowKey: PropTypes.string,
  lat: PropTypes.string,
  lon: PropTypes.string,
};

/**
 * Toggle Buttons Group
 *
 * @returns {JSX.Element} A grouping of toggle buttons
 */
const ToggleButtons = () => {
  const {
    tempUnit,
    saveTempUnit,
    speedUnit,
    saveSpeedUnit,
    lengthUnit,
    saveLengthUnit,
    clockTime,
    saveClockTime,
    radarOpacity,
    saveRadarOpacity,
    alertPulse,
    saveAlertPulse,
  } = useContext(AppContext);

  return (
    <div>
      <div className={styles.label}>UNITS</div>
      <div className={styles.toggleButtons}>
        <div>
          <ToggleButton
            button1Label={"F"}
            button2Label={"C"}
            val={tempUnit}
            button1Val={"f"}
            button2Val={"c"}
            cb={saveTempUnit}
          />
        </div>
        <div>
          <ToggleButton
            button1Label={"mph"}
            button2Label={"m/s"}
            val={speedUnit}
            button1Val={"mph"}
            button2Val={"ms"}
            cb={saveSpeedUnit}
          />
        </div>
        <div>
          <ToggleButton
            button1Label={"in"}
            button2Label={"mm"}
            val={lengthUnit}
            button1Val={"in"}
            button2Val={"mm"}
            cb={saveLengthUnit}
          />
        </div>
        <div>
          <ToggleButton
            button1Label={"12h"}
            button2Label={"24h"}
            val={clockTime}
            button1Val={"12"}
            button2Val={"24"}
            cb={saveClockTime}
          />
        </div>
      </div>
      {/* two sliders side by side: one row each would push the last setting off the 600 px screen */}
      <div className={styles.sliderPair}>
        <div className={styles.sliderCol}>
          <div className={styles.label}>RADAR OVERLAY</div>
          <div className={styles.sliderRow}>
            <input
              type="range"
              className={styles.slider}
              min={0}
              max={1}
              step={RADAR_OPACITY_STEP}
              value={radarOpacity}
              onChange={(e) => saveRadarOpacity(e.target.value)}
              aria-label="Radar overlay opacity"
            />
            <span className={styles.sliderValue}>
              {Math.round(radarOpacity * 100)}%
            </span>
          </div>
        </div>
        <div className={styles.sliderCol}>
          <div className={styles.label}>ALERT &amp; FROST PULSE</div>
          <div className={styles.sliderRow}>
            <input
              type="range"
              className={styles.slider}
              min={0}
              max={ALERT_PULSE_STEPS.length - 1}
              step={1}
              value={alertPulse}
              onChange={(e) => saveAlertPulse(e.target.value)}
              aria-label="How long a severe or extreme alert banner and the frost risk note pulse"
            />
            <span className={`${styles.sliderValue} ${styles.sliderValueWide}`}>
              {ALERT_PULSE_STEPS[alertPulse].label}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Toggle buttons
 *
 * @param {Object} props
 * @param {String} props.button1Label PropTypes.string.isRequired,
 * @param {String} props.button2Label PropTypes.string.isRequired,
 * @param {*} props.val PropTypes.string.isRequired,
 * @param {*} props.button1Val PropTypes.string.isRequired,
 * @param {*} props.button2Val PropTypes.string.isRequired,
 * @param {Function} props.cb PropTypes.func.isRequired,
 * @returns {JSX.Element} Toggle buttons
 */
const ToggleButton = ({
  button1Label,
  button2Label,
  val,
  button1Val,
  button2Val,
  cb,
}) => {
  return (
    <div className={styles.toggleContainer}>
      <div
        className={` ${styles.button} ${button1Val === val ? styles.down : ""}`}
        onClick={() => {
          cb(button1Val);
        }}
      >
        {button1Label}
      </div>
      <div
        className={` ${styles.button} ${button2Val === val ? styles.down : ""}`}
        onClick={() => {
          cb(button2Val);
        }}
      >
        {button2Label}
      </div>
    </div>
  );
};

ToggleButton.propTypes = {
  button1Label: PropTypes.string.isRequired,
  button2Label: PropTypes.string.isRequired,
  val: PropTypes.any.isRequired,
  button1Val: PropTypes.any.isRequired,
  button2Val: PropTypes.any.isRequired,
  cb: PropTypes.func.isRequired,
};

/**
 * Delete button
 *
 * @param {Object} props
 * @param {Function} props.cb callback
 * @returns {JSX.Element} Delete button
 */
const DeleteButton = ({ cb }) => {
  return (
    <div className={styles.button} onClick={cb}>
      <InlineIcon icon={closeFilled} />
    </div>
  );
};

DeleteButton.propTypes = {
  cb: PropTypes.func.isRequired,
};

/**
 * Undo button, restores input to default value
 *
 * @param {Object} props
 * @param {Function} props.cb callback
 * @returns {JSX.Element} Undo button
 */
const UndoButton = ({ cb }) => {
  return (
    <div className={styles.button} onClick={cb}>
      <InlineIcon icon={undoIcon} />
    </div>
  );
};

UndoButton.propTypes = {
  cb: PropTypes.func.isRequired,
};

/**
 * Settings input
 *
 * @param {Object} props
 * @param {String} props.label Label
 * @param {String} props.val value
 * @param {Function} props.cb change callback
 * @param {String} props.current current default value
 * @param {Boolean} [props.required] If input is required
 * @returns {JSX.Element} Input
 */
const Input = ({ label, hint, val, cb, required, current }) => {
  const [inputValue, setInputValue] = useState(val);
  const [defaultValue, setDefaultValue] = useState(null);

  useEffect(() => {
    if ((val || val === "") && (!defaultValue || defaultValue === "")) {
      setDefaultValue(val);
    }
    setInputValue(val);
  }, [val, defaultValue]);
  return (
    <div className={styles.settingsItem}>
      <div className={styles.label}>
        {label}
        {hint ? (
          // plain text on purpose: a link would open the site inside the kiosk browser
          <span className={styles.hint}> · get a free key: {hint}</span>
        ) : null}
      </div>
      <div
        className={`${styles.inputContainer} ${
          required && !val ? styles.invalid : ""
        }`}
      >
        <input
          type="text"
          placeholder={"None"}
          value={inputValue || ""}
          onChange={(e) => {
            const { value } = e.target;
            setInputValue(value);
            cb(value);
          }}
        />

        <div className={styles.buttonContainer}>
          <DeleteButton
            cb={() => {
              setInputValue("");
              cb("");
            }}
          />
          <UndoButton
            cb={() => {
              setInputValue(current);
              cb(current);
            }}
          />
        </div>
      </div>
    </div>
  );
};

Input.propTypes = {
  label: PropTypes.string,
  hint: PropTypes.string,
  val: PropTypes.string,
  cb: PropTypes.func.isRequired,
  required: PropTypes.bool,
  current: PropTypes.string,
};
