import React, { useContext, useEffect, useState } from "react";
import { AppContext } from "~/AppContext";
import { InlineIcon } from "@iconify/react";
import warningAlt from "@iconify/icons-carbon/warning-alt";
import styles from "./styles.css";
import AlertDetail from "./AlertDetail";
import { groupAlerts, groupLine } from "./group";
import { ALERT_PULSE_STEPS } from "~/services/alertPulse";

// Several alerts take turns: urgent ones stay up longer
const URGENT_MS = 12 * 1000; // Extreme, Severe
const OTHER_MS = 5 * 1000; // Moderate, Minor, unknown

const isUrgent = (a) => a.severity === "Extreme" || a.severity === "Severe";
const keyOf = (a) => a.id || `${a.event}|${a.ends}`;
// A warning means act now (a watch only means it might happen)
const isWarning = (a) => /(Warning|Emergency)$/.test((a.event || "").trim());

// when each alert was first shown on this page (for the pulse setting)
const firstSeen = new Map();

// NWS severity -> style. Colour is always paired with the icon and the event name.
const SEVERITY_CLASS = {
  Extreme: "extreme",
  Severe: "severe",
  Moderate: "moderate",
  Minor: "minor",
};

/**
 * National Weather Service alert banner across the top of the map.
 * Hidden when there are no active alerts.
 *
 * @returns {JSX.Element|null} banner
 */
const AlertBanner = () => {
  const { weatherAlerts, mouseHide, alertPulse, setWarningFrame } = useContext(AppContext);
  const [index, setIndex] = useState(0);
  const [detailKey, setDetailKey] = useState(null); // alert open in full view
  const [now, setNow] = useState(Date.now());

  // Re-check end times every 5 s so an expired alert leaves right away
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  // Same kind of alert from the same office (e.g. a Freeze Watch for each
  // night) is one banner entry; most severe first, then the earliest start
  const groups = groupAlerts(
    (weatherAlerts || []).filter((a) => {
      if (!a.ends) return true;
      const t = Date.parse(a.ends);
      return Number.isNaN(t) || t > now;
    })
  );
  // every alert on its own, in banner order (the full view pages through these)
  const active = groups.flatMap((g) => g.parts);
  const count = groups.length;
  const signature = active.map((a) => `${a.event}|${a.ends}`).join(";");

  // New or changed list: start again from the most severe
  useEffect(() => {
    setIndex(0);
  }, [signature]);

  const shown = Math.min(index, Math.max(count - 1, 0));
  useEffect(() => {
    if (count < 2 || detailKey) return undefined; // paused while reading
    const ms = isUrgent(groups[shown]) ? URGENT_MS : OTHER_MS;
    const timer = setTimeout(() => setIndex((shown + 1) % count), ms);
    return () => clearTimeout(timer);
  }, [shown, count, signature, detailKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // screen frame while any warning is active, in the most severe warning's
  // colour; the side panel makes room for it (App)
  const warning = active.find(isWarning);
  const framed = Boolean(warning);
  useEffect(() => {
    setWarningFrame(framed);
  }, [framed]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!count) {
    return null;
  }
  const group = groups[shown];
  const [alert] = group.parts;
  // Severe/Extreme pulse for the time set in Settings after the alert first
  // appeared (checked every 5 s), then stay solid; "Constant" never stops
  const t = Date.now();
  active.forEach((a) => {
    if (!firstSeen.has(keyOf(a))) firstSeen.set(keyOf(a), t);
  });
  const pulseMs = (ALERT_PULSE_STEPS[alertPulse] || ALERT_PULSE_STEPS[ALERT_PULSE_STEPS.length - 1]).ms;
  const pulsing = (a) => pulseMs === Infinity || t - firstSeen.get(keyOf(a)) < pulseMs;
  const still = (a) => (pulsing(a) ? "" : ` ${styles.still}`);
  // a group pulses while any of its alerts still does (a new night re-pulses it)
  const cls =
    styles[SEVERITY_CLASS[group.severity] || "minor"] +
    (group.parts.some(pulsing) ? "" : ` ${styles.still}`);
  const frameCls = warning
    ? styles[`frame-${SEVERITY_CLASS[warning.severity] || "minor"}`]
    : "";
  // line 2: when, and the time to the start or end; line 3: who sent it, and which of several
  const until = groupLine(group, now);
  const source = [group.sender, count > 1 ? `${shown + 1} of ${count}` : ""]
    .filter(Boolean)
    .join(" · ");

  // full view: follow the open alert by id; if it expired, close the view
  const detailIndex = detailKey
    ? active.findIndex((a) => keyOf(a) === detailKey)
    : -1;
  const detailAlert = detailIndex >= 0 ? active[detailIndex] : null;

  return (
    <>
      {warning ? <div className={`${styles.frame} ${frameCls}`} /> : null}
      <div
        className={`${styles.banner} ${cls} ${!mouseHide ? styles.showMouse : ""}`}
        onClick={() => setDetailKey(keyOf(alert))}
      >
        <div className={styles.icon}>
          <InlineIcon icon={warningAlt} />
        </div>
        <div className={styles.text}>
          <div className={styles.event}>{group.event}</div>
          {until ? <div className={styles.details}>{until}</div> : null}
          {source ? <div className={styles.details}>{source}</div> : null}
        </div>
        <div className={styles.more}>Tap to read {"\u203A"}</div>
      </div>
      {detailAlert ? (
        <AlertDetail
          alerts={active}
          index={detailIndex}
          setIndex={(i) => {
            setDetailKey(keyOf(active[i]));
            // banner shows the same alert's group when the view closes
            setIndex(groups.findIndex((g) => g.parts.includes(active[i])));
          }}
          onClose={() => setDetailKey(null)}
          severityClass={
            styles[SEVERITY_CLASS[detailAlert.severity] || "minor"] + still(detailAlert)
          }
          showMouse={!mouseHide}
        />
      ) : null}
    </>
  );
};

export default AlertBanner;
