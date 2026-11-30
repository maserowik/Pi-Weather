import React, { useContext, useState, useEffect } from "react";
import PropTypes from "prop-types";
import { AppContext } from "~/AppContext";
import axios from "axios";
import styles from "./styles.css";

const PIN_LENGTH = 4;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "CLR", "0", "DEL"];

/**
 * On-screen 4-digit keypad shown over the settings page while it is locked.
 * Submits by itself when the 4th digit is entered.
 *
 * @param {Object} props
 * @param {Function} props.onCancel closes settings
 * @param {Boolean} [props.waiting] still checking whether a PIN is set
 * @returns {JSX.Element} PIN pad
 */
const PinPad = ({ onCancel, waiting }) => {
  const { unlockSettings, mouseHide } = useContext(AppContext);
  const [digits, setDigits] = useState("");
  const [message, setMessage] = useState("Enter PIN");
  const [busy, setBusy] = useState(false);
  const [lockedFor, setLockedFor] = useState(0);
  const [shake, setShake] = useState(false);

  // if the Pi is still in a lockout, show it straight away
  useEffect(() => {
    if (waiting) return;
    axios
      .get("/settings/auth-status")
      .then((res) => {
        if (res.data && res.data.locked) {
          setLockedFor(res.data.lockedForSec);
          setMessage(`Locked: try again in ${fmt(res.data.lockedForSec)}`);
        }
      })
      .catch(() => null);
  }, [waiting]);

  // count down a lockout
  useEffect(() => {
    if (lockedFor <= 0) return undefined;
    const t = setTimeout(() => {
      const left = lockedFor - 1;
      setLockedFor(left);
      setMessage(left > 0 ? `Locked: try again in ${fmt(left)}` : "Enter PIN");
    }, 1000);
    return () => clearTimeout(t);
  }, [lockedFor]);

  const submit = (pin) => {
    setBusy(true);
    unlockSettings(pin).then((r) => {
      setBusy(false);
      if (r && r.ok) return; // settings page shows by itself
      setDigits("");
      setShake(true);
      setTimeout(() => setShake(false), 400);
      if (r && r.locked) {
        setLockedFor(r.lockedForSec);
        setMessage(`Locked: try again in ${fmt(r.lockedForSec)}`);
      } else if (r && r.triesLeft !== undefined) {
        setMessage(
          `Wrong PIN – ${r.triesLeft} ${r.triesLeft === 1 ? "try" : "tries"} left`
        );
      } else {
        setMessage("Could not reach the Pi");
      }
    });
  };

  const press = (k) => {
    if (busy || lockedFor > 0) return;
    if (k === "CLR") return setDigits("");
    if (k === "DEL") return setDigits(digits.slice(0, -1));
    if (digits.length >= PIN_LENGTH) return undefined;
    const next = digits + k;
    setDigits(next);
    if (next.length === PIN_LENGTH) submit(next);
    return undefined;
  };

  if (waiting) return <div className={styles.overlay} />;

  return (
    <div className={styles.overlay}>
      <div className={styles.pad}>
        <div className={styles.title}>SETTINGS LOCKED</div>
        <div className={`${styles.dots} ${shake ? styles.shake : ""}`}>
          {Array.from({ length: PIN_LENGTH }).map((_, i) => (
            <span
              key={i}
              className={`${styles.dot} ${i < digits.length ? styles.filled : ""}`}
            />
          ))}
        </div>
        <div className={styles.message}>{message}</div>
        <div className={styles.keys}>
          {KEYS.map((k) => (
            <div
              key={k}
              className={`${styles.key} ${k.length > 1 ? styles.small : ""} ${
                !mouseHide ? styles.showMouse : ""
              } ${lockedFor > 0 ? styles.disabled : ""}`}
              onClick={() => press(k)}
            >
              {k}
            </div>
          ))}
        </div>
        <div
          className={`${styles.cancel} ${!mouseHide ? styles.showMouse : ""}`}
          onClick={onCancel}
        >
          CANCEL
        </div>
      </div>
    </div>
  );
};

/**
 * @param {Number} sec
 * @returns {String} m:ss
 */
function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

PinPad.propTypes = {
  onCancel: PropTypes.func.isRequired,
  waiting: PropTypes.bool,
};

export default PinPad;
