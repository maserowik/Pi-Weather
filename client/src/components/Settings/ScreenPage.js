import React, { useContext, useEffect, useState } from "react";
import axios from "axios";
import PropTypes from "prop-types";
import styles from "./styles.css";
import { AppContext } from "~/AppContext";

/** "07:30" <-> slider step 0-47 (half hours) */
const timeToStep = (t) => {
  const [h, m] = String(t || "06:00").split(":").map(Number);
  return h * 2 + (m >= 30 ? 1 : 0);
};
const stepToTime = (s) => `${String(Math.floor(s / 2)).padStart(2, "0")}:${s % 2 ? "30" : "00"}`;
const timeLabel = (t) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const when = (iso) =>
  iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
const errText = (e, fallback) => {
  if (e && e.response && e.response.status === 401) return "Settings locked again: close Settings and enter the PIN";
  const d = e && e.response && e.response.data;
  return (d && (d.message || d.error)) || (typeof d === "string" ? d : null) || fallback;
};

const Choice = ({ options, val, cb }) => (
  <div className={`${styles.toggleContainer} ${styles.wideToggle}`}>
    {options.map(([v, label]) => (
      <div key={String(v)} className={`${styles.button} ${v === val ? styles.down : ""}`} onClick={() => cb(v)}>
        {label}
      </div>
    ))}
  </div>
);

Choice.propTypes = {
  options: PropTypes.array.isRequired,
  val: PropTypes.any,
  cb: PropTypes.func.isRequired,
};

const TimeRow = ({ label, value, onChange, disabled }) => (
  <div className={styles.settingsItem}>
    <div className={styles.label}>{label}</div>
    <div className={`${styles.sliderRow} ${disabled ? styles.disabled : ""}`}>
      <input
        type="range"
        className={styles.slider}
        min={0}
        max={47}
        step={1}
        value={timeToStep(value)}
        onChange={(e) => onChange(stepToTime(Number(e.target.value)))}
        aria-label={label}
      />
      <span className={`${styles.sliderValue} ${styles.sliderValueWide}`}>{timeLabel(value)}</span>
    </div>
  </div>
);

TimeRow.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
};

/**
 * Settings > SCREEN: when the kiosk screen turns off and on. Saved on the Pi;
 * the app switches the screen itself (it used to be two crontab lines).
 */
const ScreenPage = ({ onBack }) => {
  const { settingsToken, mouseHide } = useContext(AppContext);
  const headers = settingsToken ? { "X-Settings-Token": settingsToken } : {};

  const [loaded, setLoaded] = useState(null);
  const [mode, setMode] = useState("schedule");
  const [offTime, setOffTime] = useState("23:00");
  const [onTime, setOnTime] = useState("06:00");
  const [message, setMessage] = useState("Loading...");
  const [busy, setBusy] = useState(false);

  const apply = (d) => {
    setLoaded(d);
    setMode(d.mode);
    setOffTime(d.offTime);
    setOnTime(d.onTime);
  };

  useEffect(() => {
    axios
      .get("/screen-settings", { headers })
      .then((res) => {
        apply(res.data);
        setMessage("");
      })
      .catch((e) => setMessage(errText(e, "Could not read the screen settings from the Pi")));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    if (busy || !loaded) return;
    setBusy(true);
    setMessage("Saving...");
    axios
      .put("/screen-settings", { mode, offTime, onTime }, { headers })
      .then((res) => {
        apply(res.data);
        setMessage("Saved");
      })
      .catch((e) => setMessage(errText(e, "Could not save")))
      .then(() => setBusy(false));
  };

  const now = (screen) => {
    if (busy) return;
    setBusy(true);
    setMessage(`Turning the screen ${screen}...`);
    axios
      .post("/screen-settings/now", { screen }, { headers })
      .then((res) => {
        setLoaded((d) => (d ? { ...d, now: res.data.now } : d));
        setMessage(`Screen ${screen}. The schedule takes over again at its next switch time.`);
      })
      .catch((e) => setMessage(`Could not turn it ${screen}: ${errText(e, "no answer from the Pi")}`))
      .then(() => setBusy(false));
  };

  const st = loaded && loaded.now;
  const cursor = !mouseHide ? styles.showMouse : "";
  const always = mode === "always";

  return (
    <div className={styles.settingsContainer}>
      <div className={styles.settingsItem}>
        <div className={styles.label}>KIOSK SCREEN</div>
        <Choice
          options={[
            ["schedule", "SCHEDULE"],
            ["always", "ALWAYS ON"],
          ]}
          val={mode}
          cb={setMode}
        />
      </div>

      <TimeRow label="SCREEN OFF AT" value={offTime} onChange={setOffTime} disabled={always} />
      <TimeRow label="SCREEN ON AT" value={onTime} onChange={setOnTime} disabled={always} />

      <div className={styles.mailStatus}>
        <div>
          {always
            ? "The screen stays on day and night."
            : `Off from ${timeLabel(offTime)} to ${timeLabel(onTime)}; a touch wakes it for 2 minutes.`}{" "}
          Scheduled screenshots follow these hours.
        </div>
        <div>
          Screen now: {st && st.screen ? `${st.screen}${st.since ? ` since ${when(st.since)}` : ""}${st.by ? ` (${st.by})` : ""}` : "..."}
          {st && st.error ? ` · ${st.error}` : ""}
        </div>
        <div className={styles.mailMessage}>{message}</div>
      </div>

      <div className={styles.bottomButtonContainer}>
        <div className={`${styles.button} ${styles.textButton} ${cursor}`} onClick={onBack}>
          BACK
        </div>
        <div className={styles.mailButtons}>
          <div className={`${styles.button} ${styles.textButton} ${cursor} ${busy ? styles.disabled : ""}`} onClick={() => now("off")}>
            TURN OFF NOW
          </div>
          <div className={`${styles.button} ${styles.textButton} ${cursor} ${busy ? styles.disabled : ""}`} onClick={() => now("on")}>
            TURN ON NOW
          </div>
          <div className={`${styles.button} ${styles.textButton} ${cursor} ${busy || !loaded ? styles.disabled : ""}`} onClick={save}>
            SAVE
          </div>
        </div>
      </div>
    </div>
  );
};

ScreenPage.propTypes = {
  onBack: PropTypes.func.isRequired,
};

export default ScreenPage;
