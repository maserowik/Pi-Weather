import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { format } from "date-fns";
import styles from "./detail.css";
import { endsIn } from "./timeLeft";

const IDLE_CLOSE_MS = 2 * 60 * 1000; // back to the map if nobody touches it

/**
 * Full text of one NWS alert, over the map. ‹ › page through the others
 * (most severe first); ▲ ▼ scroll long text (drag-scrolling is unreliable on
 * the kiosk touchscreen).
 *
 * @param {Object} props
 * @param {Array} props.alerts active alerts, sorted
 * @param {Number} props.index which one is shown
 * @param {Function} props.setIndex change alert
 * @param {Function} props.onClose close the view
 * @param {String} props.severityClass banner colour class for this alert
 * @param {Boolean} props.showMouse show pointer cursor
 * @returns {JSX.Element} detail view
 */
const AlertDetail = ({
  alerts,
  index,
  setIndex,
  onClose,
  severityClass,
  showMouse,
}) => {
  const bodyRef = useRef(null);
  const idleRef = useRef(null);
  const alert = alerts[index];
  const count = alerts.length;

  const deadlineRef = useRef(Date.now() + IDLE_CLOSE_MS);
  const [now, setNow] = useState(Date.now());

  const touch = () => {
    clearTimeout(idleRef.current);
    deadlineRef.current = Date.now() + IDLE_CLOSE_MS;
    setNow(Date.now());
    idleRef.current = setTimeout(onClose, IDLE_CLOSE_MS);
  };
  useEffect(() => {
    touch();
    // 1-second tick for the "Closes in" countdown (only while this view is open)
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(idleRef.current);
      clearInterval(tick);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const closeSec = Math.max(0, Math.ceil((deadlineRef.current - now) / 1000));
  const closesIn = `Closes in ${Math.floor(closeSec / 60)}:${String(closeSec % 60).padStart(2, "0")}`;
  const left = endsIn(alert.ends, now);

  // new alert shown: back to the top of its text
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [index]);

  const scroll = (dir) => {
    touch();
    const el = bodyRef.current;
    if (el) el.scrollTop += dir * el.clientHeight * 0.8;
  };
  const go = (dir) => {
    touch();
    setIndex((index + dir + count) % count);
  };

  const when = (iso) => {
    const d = iso ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime()) ? format(d, "EEE MMM d, h:mm a") : null;
  };
  const from = when(alert.onset);
  const until = when(alert.ends);
  const facts = [
    alert.severity && `Severity: ${alert.severity}`,
    alert.urgency && `Urgency: ${alert.urgency}`,
    alert.certainty && `Certainty: ${alert.certainty}`,
  ].filter(Boolean);
  const btn = `${styles.btn} ${showMouse ? styles.showMouse : ""}`;

  return (
    <div className={styles.overlay} onClick={touch}>
      <div className={`${styles.head} ${severityClass}`}>
        <div className={styles.title}>{alert.event}</div>
        <div className={btn} onClick={onClose} aria-label="Close">
          {"✕"}
        </div>
      </div>

      <div className={styles.meta}>
        {facts.length ? <div>{facts.join("  ·  ")}</div> : null}
        {from || until ? (
          <div>
            {from ? `From ${from}` : ""}
            {from && until ? "  →  " : ""}
            {until ? `Until ${until}` : ""}
            {left ? `  \u00B7  ${left}` : ""}
          </div>
        ) : null}
        {alert.areaDesc ? <div>Areas: {alert.areaDesc}</div> : null}
      </div>

      <div className={styles.body} ref={bodyRef}>
        {alert.headline ? (
          <p className={styles.headline}>{alert.headline}</p>
        ) : null}
        {paragraphs(alert.description).map((p, i) => (
          <p key={`d${i}`}>{p}</p>
        ))}
        {alert.instruction ? (
          <>
            <div className={styles.section}>WHAT TO DO</div>
            {paragraphs(alert.instruction).map((p, i) => (
              <p key={`i${i}`}>{p}</p>
            ))}
          </>
        ) : null}
        {!alert.description && !alert.instruction ? (
          <p>Full text will appear after the next alert check (within a minute).</p>
        ) : null}
        {alert.sender ? <p className={styles.sender}>Issued by {alert.sender}</p> : null}
      </div>

      <div className={styles.foot}>
        {count > 1 ? (
          <div className={styles.group}>
            <div className={btn} onClick={() => go(-1)} aria-label="Previous alert">
              {"‹"}
            </div>
            <div className={styles.counter}>
              {index + 1} of {count}
            </div>
            <div className={btn} onClick={() => go(1)} aria-label="Next alert">
              {"›"}
            </div>
          </div>
        ) : (
          <div />
        )}
        <div className={styles.closes} aria-live="off">
          {closesIn}
        </div>
        <div className={styles.group}>
          <div className={btn} onClick={() => scroll(-1)} aria-label="Scroll up">
            {"▲"}
          </div>
          <div className={btn} onClick={() => scroll(1)} aria-label="Scroll down">
            {"▼"}
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * NWS text has hard line breaks every ~70 characters and a blank line
 * between paragraphs: rejoin the lines, keep the paragraphs.
 *
 * @param {String} text
 * @returns {Array<String>} paragraphs
 */
function paragraphs(text) {
  if (!text) return [];
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);
}

AlertDetail.propTypes = {
  alerts: PropTypes.array.isRequired,
  index: PropTypes.number.isRequired,
  setIndex: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  severityClass: PropTypes.string,
  showMouse: PropTypes.bool,
};

export default AlertDetail;
