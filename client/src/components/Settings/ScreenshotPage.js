import React, { useContext, useEffect, useState } from "react";
import axios from "axios";
import PropTypes from "prop-types";
import styles from "./styles.css";
import { AppContext } from "~/AppContext";

const EVERY = [
  [0, "OFF"],
  [1, "1 H"],
  [2, "2 H"],
  [3, "3 H"],
  [4, "4 H"],
  [6, "6 H"],
  [8, "8 H"],
  [12, "12 H"],
];

const AFTER = [
  ["off", "OFF"],
  ["reboot", "PI REBOOT"],
  ["any", "PI REBOOT OR APP RESTART"],
];

const hourLabel = (h) => {
  if (h === 12) return "noon";
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;
};
/** same rule as the Pi: every N hours by the time of day, 6 AM to 11 PM */
const slotsFor = (every) => {
  const out = [];
  if (!every) return out;
  for (let h = 0; h < 23; h += every) if (h >= 6) out.push(h);
  return out;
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

/**
 * Settings > SCREENSHOTS: how often the kiosk screen is emailed as a picture,
 * and whether the daily health email gets the latest one. Saved on the Pi.
 */
const ScreenshotPage = ({ onBack }) => {
  const { settingsToken, mouseHide } = useContext(AppContext);
  const headers = settingsToken ? { "X-Settings-Token": settingsToken } : {};

  const [loaded, setLoaded] = useState(null);
  const [every, setEvery] = useState(0);
  const [inReport, setInReport] = useState(false);
  const [after, setAfter] = useState("reboot");
  const [message, setMessage] = useState("Loading...");
  const [busy, setBusy] = useState(false);

  const apply = (d) => {
    setLoaded(d);
    setEvery(d.every || 0);
    setInReport(Boolean(d.inReport));
    setAfter(d.after || "reboot");
  };

  useEffect(() => {
    axios
      .get("/screenshot-settings", { headers })
      .then((res) => {
        apply(res.data);
        setMessage("");
      })
      .catch((e) => setMessage(errText(e, "Could not read the screenshot settings from the Pi")));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const emailReady = Boolean(loaded && loaded.emailStatus && loaded.emailStatus.ready && loaded.to);
  const st = loaded && loaded.status;
  // the Pi works the hours out from Settings > SCREEN; the fixed rule is only a fallback
  const slots = loaded && loaded.hoursByEvery ? loaded.hoursByEvery[every] || [] : slotsFor(every);
  const sc = loaded && loaded.screen;
  const tl = (t) => {
    const [h, m] = t.split(":").map(Number);
    return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };
  const night = sc && sc.mode === "always"
    ? "The screen is always on, so they run day and night."
    : `None from ${sc ? tl(sc.offTime) : "11:00 PM"} to ${sc ? tl(sc.onTime) : "6:00 AM"} while the screen sleeps (Settings > SCREEN).`;

  const save = () => {
    if (busy || !loaded) return;
    setBusy(true);
    setMessage("Saving...");
    axios
      .put("/screenshot-settings", { every, inReport, after }, { headers })
      .then((res) => {
        apply(res.data);
        setMessage("Saved");
      })
      .catch((e) => setMessage(errText(e, "Could not save")))
      .then(() => setBusy(false));
  };

  const now = () => {
    if (busy) return;
    setBusy(true);
    setMessage("Taking a screenshot and sending it... (up to a minute)");
    axios
      .post("/screenshot-settings/now", {}, { headers, timeout: 90000 })
      .then((res) => {
        setMessage(`Screenshot sent (${Math.round(res.data.bytes / 1024)} KB). Check your inbox.`);
        setLoaded((d) => (d ? { ...d, status: res.data.status } : d));
      })
      .catch((e) => setMessage(`Screenshot not sent: ${errText(e, "no answer from the Pi")}`))
      .then(() => setBusy(false));
  };

  const cursor = !mouseHide ? styles.showMouse : "";

  return (
    <div className={styles.settingsContainer}>
      <div className={styles.settingsItem}>
        <div className={styles.label}>EMAIL A SCREENSHOT OF THE KIOSK SCREEN EVERY</div>
        <Choice options={EVERY} val={every} cb={setEvery} />
        <div className={styles.shotTimes}>
          {every
            ? `At ${slots.map(hourLabel).join(", ")}. ${night}`
            : "No scheduled screenshots."}
        </div>
      </div>

      <div className={styles.settingsItem}>
        <div className={styles.label}>ALSO SEND ONE AFTER A RESTART</div>
        <Choice options={AFTER} val={after} cb={setAfter} />
      </div>

      <div className={styles.settingsItem}>
        <div className={styles.label}>ADD THE LATEST SCREENSHOT TO THE DAILY HEALTH EMAIL</div>
        <Choice
          options={[
            [true, "ON"],
            [false, "OFF"],
          ]}
          val={inReport}
          cb={setInReport}
        />
      </div>

      <div className={styles.mailStatus}>
        <div>
          Send to:{" "}
          {loaded
            ? loaded.to
              ? `${loaded.to}${loaded.emailStatus.ready ? "" : ` (not ready: ${loaded.emailStatus.reason})`}`
              : "no address yet: set it on EMAIL & UPDATES"
            : "..."}
        </div>
        <div>
          Last screenshot: {st && st.lastShotAt ? `${when(st.lastShotAt)} (${Math.round((st.lastBytes || 0) / 1024)} KB)` : "none yet"}
          {st && st.lastSentAt ? ` · last sent ${when(st.lastSentAt)}` : ""}
          {st && st.lastError ? ` · last try failed ${when(st.lastErrorAt)}: ${st.lastError}` : ""}
        </div>
        <div className={styles.mailMessage}>{message}</div>
      </div>

      <div className={styles.bottomButtonContainer}>
        <div className={`${styles.button} ${styles.textButton} ${cursor}`} onClick={onBack}>
          BACK
        </div>
        <div className={styles.mailButtons}>
          <div
            className={`${styles.button} ${styles.textButton} ${cursor} ${busy || !emailReady ? styles.disabled : ""}`}
            onClick={() => emailReady && now()}
          >
            TAKE &amp; SEND NOW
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

ScreenshotPage.propTypes = {
  onBack: PropTypes.func.isRequired,
};

export default ScreenshotPage;
