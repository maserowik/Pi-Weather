import React, { useContext, useEffect, useState } from "react";
import axios from "axios";
import PropTypes from "prop-types";
import styles from "./styles.css";
import { AppContext } from "~/AppContext";

const UPDATE_MAIL = [
  ["off", "OFF"],
  ["on-change", "WHEN INSTALLED"],
  ["always", "EVERY RUN"],
];

const WEEKLY = [
  [null, "OFF"],
  [0, "SU"],
  [1, "MO"],
  [2, "TU"],
  [3, "WE"],
  [4, "TH"],
  [5, "FR"],
  [6, "SA"],
];

/** "07:30" <-> slider step 0-47 (half hours) */
const timeToStep = (t) => {
  const [h, m] = String(t || "07:00").split(":").map(Number);
  return h * 2 + (m >= 30 ? 1 : 0);
};
const stepToTime = (s) => `${String(Math.floor(s / 2)).padStart(2, "0")}:${s % 2 ? "30" : "00"}`;
const timeLabel = (t) => {
  const [h, m] = t.split(":").map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const when = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
};
const errText = (e, fallback) => {
  if (e && e.response && e.response.status === 401) return "Settings locked again: close Settings and enter the PIN";
  const d = e && e.response && e.response.data;
  return (d && (d.message || d.error)) || (typeof d === "string" ? d : null) || fallback;
};

/**
 * One row of choice buttons
 */
const Choice = ({ options, val, cb, disabled, compact }) => (
  <div
    className={`${styles.toggleContainer} ${styles.wideToggle} ${compact ? styles.compactToggle : ""} ${
      disabled ? styles.disabled : ""
    }`}
  >
    {options.map(([v, label]) => (
      <div
        key={String(v)}
        className={`${styles.button} ${v === val ? styles.down : ""}`}
        onClick={() => !disabled && cb(v)}
      >
        {label}
      </div>
    ))}
  </div>
);

Choice.propTypes = {
  options: PropTypes.array.isRequired,
  val: PropTypes.any,
  cb: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  compact: PropTypes.bool,
};

/**
 * Settings > EMAIL & UPDATES: address, daily health email, and the Pi's
 * automatic-update settings. Everything is saved on the Pi, behind the PIN.
 */
const MailPage = ({ onBack }) => {
  const { settingsToken, mouseHide } = useContext(AppContext);
  const headers = settingsToken ? { "X-Settings-Token": settingsToken } : {};

  const [loaded, setLoaded] = useState(null); // last state from the Pi
  const [email, setEmail] = useState("");
  const [reportOn, setReportOn] = useState(false);
  const [time, setTime] = useState("07:00");
  const [auto, setAuto] = useState(true);
  const [reboot, setReboot] = useState(true);
  const [mail, setMail] = useState("off");
  const [problems, setProblems] = useState(false);
  const [weekly, setWeekly] = useState(null);
  const [message, setMessage] = useState("Loading...");
  const [busy, setBusy] = useState(false);

  const apply = (d) => {
    setLoaded(d);
    setEmail(d.email || "");
    setReportOn(Boolean(d.report && d.report.enabled));
    setTime((d.report && d.report.time) || "07:00");
    setAuto(Boolean(d.updates && d.updates.auto));
    setReboot(Boolean(d.updates && d.updates.reboot));
    setMail((d.updates && d.updates.mail) || "off");
    setProblems(Boolean(d.problems));
    setWeekly(d.weekly === undefined ? null : d.weekly);
  };

  useEffect(() => {
    axios
      .get("/mail-settings", { headers })
      .then((res) => {
        apply(res.data);
        setMessage("");
      })
      .catch((e) => setMessage(errText(e, "Could not read the email settings from the Pi")));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const helperReady = Boolean(loaded && loaded.helperStatus && loaded.helperStatus.ready);
  const emailReady = Boolean(loaded && loaded.emailStatus && loaded.emailStatus.ready);
  const last = loaded && loaded.lastReport;

  const save = () => {
    if (busy || !loaded) return;
    setBusy(true);
    setMessage("Saving...");
    axios
      .put(
        "/mail-settings",
        { email, report: { enabled: reportOn, time }, updates: { auto, reboot, mail }, problems, weekly },
        { headers }
      )
      .then((res) => {
        apply(res.data);
        setMessage(
          res.data.updatesSaved
            ? "Saved"
            : `Saved, but the update settings were not changed: ${res.data.updatesError}`
        );
      })
      .catch((e) => setMessage(errText(e, "Could not save")))
      .then(() => setBusy(false));
  };

  const test = () => {
    if (busy) return;
    setBusy(true);
    setMessage("Sending a test report... (up to a minute)");
    axios
      .post("/mail-settings/test", { email }, { headers, timeout: 90000 })
      .then((res) => {
        setMessage(`Test email sent (${res.data.summary}). Check your inbox.`);
        // the Pi drops its old failure note after a good test: show the same
        setLoaded((d) => (d ? { ...d, lastReport: { ...d.lastReport, lastError: null, lastErrorAt: null } } : d));
      })
      .catch((e) => setMessage(`Test email failed: ${errText(e, "no answer from the Pi")}`))
      .then(() => setBusy(false));
  };

  const weeklyTest = () => {
    if (busy) return;
    setBusy(true);
    setMessage("Sending this week's summary...");
    axios
      .post("/mail-settings/weekly-test", { email }, { headers, timeout: 90000 })
      .then(() => setMessage("Weekly summary sent. Check your inbox."))
      .catch((e) => setMessage(`Weekly summary failed: ${errText(e, "no answer from the Pi")}`))
      .then(() => setBusy(false));
  };

  const cursor = !mouseHide ? styles.showMouse : "";

  return (
    <div className={styles.settingsContainer}>
      <div className={styles.settingsItem}>
        <div className={styles.label}>
          EMAIL ADDRESSES (daily report and update emails)
          <span className={styles.hint}> · up to 5, separated by commas</span>
        </div>
        <div className={styles.inputContainer}>
          <input
            type="text"
            placeholder={"None"}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
      </div>

      <div className={styles.settingsItem}>
        <div className={styles.label}>DAILY HEALTH EMAIL</div>
        <div className={styles.mailRow}>
          <Choice
            options={[
              [true, "ON"],
              [false, "OFF"],
            ]}
            val={reportOn}
            cb={setReportOn}
          />
          <div className={`${styles.sliderRow} ${styles.mailSlider} ${reportOn ? "" : styles.disabled}`}>
            <input
              type="range"
              className={styles.slider}
              min={0}
              max={47}
              step={1}
              value={timeToStep(time)}
              onChange={(e) => setTime(stepToTime(Number(e.target.value)))}
              aria-label="Time of the daily health email"
            />
            <span className={`${styles.sliderValue} ${styles.sliderValueWide}`}>{timeLabel(time)}</span>
          </div>
        </div>
      </div>

      <div className={styles.settingsItem}>
        <div className={styles.label}>
          PI UPDATE EMAIL
          {!helperReady && loaded ? <span className={styles.hint}> · read-only: {loaded.helperStatus.reason}</span> : null}
        </div>
        <Choice options={UPDATE_MAIL} val={mail} cb={setMail} disabled={!helperReady} />
      </div>

      <div className={`${styles.sliderPair} ${styles.settingsItem}`}>
        <div className={styles.sliderCol}>
          <div className={styles.label}>AUTOMATIC PI UPDATES (5 AM)</div>
          <Choice
            options={[
              [true, "ON"],
              [false, "OFF"],
            ]}
            val={auto}
            cb={setAuto}
            disabled={!helperReady}
          />
        </div>
        <div className={styles.sliderCol}>
          <div className={styles.label}>REBOOT AFTER AN UPDATE THAT NEEDS IT</div>
          <Choice
            options={[
              [true, "ON"],
              [false, "OFF"],
            ]}
            val={reboot}
            cb={setReboot}
            disabled={!helperReady}
          />
        </div>
      </div>

      <div className={`${styles.sliderPair} ${styles.settingsItem}`}>
        <div className={styles.sliderCol}>
          <div className={styles.label}>PROBLEM EMAILS (start and clear)</div>
          <Choice
            options={[
              [true, "ON"],
              [false, "OFF"],
            ]}
            val={problems}
            cb={setProblems}
          />
        </div>
        <div className={styles.sliderCol}>
          <div className={styles.label}>WEEKLY SUMMARY (at the report time)</div>
          <Choice options={WEEKLY} val={weekly} cb={setWeekly} compact />
        </div>
      </div>

      <div className={styles.mailStatus}>
        <div>
          Sending email: {loaded ? (emailReady ? "ready" : `not ready (${loaded.emailStatus.reason})`) : "..."}
        </div>
        <div>
          Last daily report:{" "}
          {last && last.lastSentAt ? `${when(last.lastSentAt)} (${last.lastResult})` : "none sent yet"}
          {last && last.lastError && (!last.lastSentAt || last.lastErrorAt > last.lastSentAt)
            ? ` · last try failed ${when(last.lastErrorAt)}: ${last.lastError}`
            : ""}
        </div>
        {loaded && loaded.lastWeekly && loaded.lastWeekly.lastSentAt ? (
          <div>Last weekly summary: {when(loaded.lastWeekly.lastSentAt)}</div>
        ) : null}
        <div className={styles.mailMessage}>{message}</div>
      </div>

      <div className={styles.bottomButtonContainer}>
        <div className={`${styles.button} ${styles.textButton} ${cursor}`} onClick={onBack}>
          BACK
        </div>
        <div className={styles.mailButtons}>
          <div
            className={`${styles.button} ${styles.textButton} ${cursor} ${busy || !emailReady ? styles.disabled : ""}`}
            onClick={() => emailReady && test()}
          >
            SEND TEST EMAIL
          </div>
          <div
            className={`${styles.button} ${styles.textButton} ${cursor} ${busy || !emailReady ? styles.disabled : ""}`}
            onClick={() => emailReady && weeklyTest()}
          >
            WEEKLY TEST
          </div>
          <div
            className={`${styles.button} ${styles.textButton} ${cursor} ${busy || !loaded ? styles.disabled : ""}`}
            onClick={save}
          >
            SAVE
          </div>
        </div>
      </div>
    </div>
  );
};

MailPage.propTypes = {
  onBack: PropTypes.func.isRequired,
};

export default MailPage;
