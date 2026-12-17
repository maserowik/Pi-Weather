import React, { useContext, useEffect, useState } from "react";
import PropTypes from "prop-types";
import axios from "axios";
import { CSSTransition } from "react-transition-group";
import { InlineIcon } from "@iconify/react";
import closeSharp from "@iconify/icons-ion/close-sharp";
import { AppContext } from "~/AppContext";
import styles from "./styles.css";
import "!style-loader!css-loader!../Settings/animations.css";

const REFRESH_MS = 5000;

/**
 * Read-only system information about the Pi. Refreshes every 5 s while open;
 * does nothing while closed. No PIN: it cannot change anything.
 *
 * @param {Object} props
 * @param {Boolean} [props.standalone] full-page version at /status
 * @returns {JSX.Element} Info screen
 */
const InfoScreen = ({ standalone }) => {
  const { infoOpen, setInfoOpen, mouseHide } = useContext(AppContext);
  const open = standalone || infoOpen;

  return (
    <CSSTransition
      in={open}
      unmountOnExit
      timeout={standalone ? 0 : 300}
      classNames="animate"
    >
      <div
        className={`${styles.container} ${standalone ? styles.standalone : ""}`}
      >
        <div className={styles.header}>SYSTEM INFO</div>
        {!standalone ? (
          <div
            className={`${styles.closeButton} ${
              !mouseHide ? styles.showMouse : ""
            }`}
            onClick={() => setInfoOpen(false)}
          >
            <InlineIcon icon={closeSharp} />
          </div>
        ) : null}
        <InfoBody />
      </div>
    </CSSTransition>
  );
};

InfoScreen.propTypes = {
  standalone: PropTypes.bool,
};

/**
 * Fetches /system every 5 s while mounted
 *
 * @returns {JSX.Element} info content
 */
const InfoBody = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      axios
        .get("/system")
        .then((res) => {
          if (alive) {
            setData(res.data);
            setError(false);
          }
        })
        .catch(() => alive && setError(true));
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  if (!data) {
    return (
      <div className={styles.loading}>
        {error ? "Could not reach the Pi" : "Loading…"}
      </div>
    );
  }

  const m = data.memory || {};
  const memUsed = m.memTotal - m.memAvailable;
  const swapUsed = m.swapTotal - m.swapFree;
  const b = data.weatherBudget || {};
  const wifi = (data.network && data.network.wifi) || {};
  const addrs = (data.network && data.network.addresses) || [];
  const thr = data.throttled || {};

  return (
    <div className={styles.grid}>
      <Section title="SYSTEM">
        <Row label="Name" value={data.hostname} />
        <Row label="Up" value={formatUptime(data.uptimeSec)} />
        <Row
          label="Updated"
          value={`${new Date(data.at).toLocaleTimeString()}${
            error ? " (connection lost)" : ""
          }`}
        />
      </Section>

      <Section title="POWER / THROTTLING">
        {!thr.available ? (
          <Row label="Status" value="Not available" />
        ) : thr.flags.length === 0 ? (
          <Row label="Status" value="OK – no problems since boot" />
        ) : (
          thr.flags.map((f) => (
            <div key={f} className={styles.warn}>
              {"⚠"} {f}
            </div>
          ))
        )}
        <Row label="Code" value={thr.raw || "–"} />
      </Section>

      <Section title="CPU">
        {data.cpu.map((p, i) => (
          <Bar key={i} label={`Core ${i}`} pct={p} text={`${p}%`} />
        ))}
        <Row label="Load" value={data.load.join("  ")} />
        <Row
          label="Temp"
          value={
            data.tempC === null
              ? "–"
              : `${data.tempC} °C / ${Math.round(
                  (data.tempC * 9) / 5 + 32
                )} °F`
          }
        />
      </Section>

      <Section title="MEMORY">
        <Bar
          label="RAM"
          pct={pct(memUsed, m.memTotal)}
          text={`${mb(memUsed)} / ${mb(m.memTotal)} MB`}
        />
        <Bar
          label="Swap"
          pct={pct(swapUsed, m.swapTotal)}
          text={
            m.swapTotal
              ? `${mb(swapUsed)} / ${mb(m.swapTotal)} MB`
              : "none"
          }
        />
        {data.disk ? (
          <Bar
            label="Disk"
            pct={pct(data.disk.used, data.disk.total)}
            text={`${gb(data.disk.used)} / ${gb(data.disk.total)} GB`}
          />
        ) : null}
      </Section>

      <Section title="NETWORK">
        {addrs.map((a) => (
          <Row key={a.iface} label={a.iface} value={a.address} />
        ))}
        <Row label="Wi-Fi" value={wifi.ssid || "–"} />
        <Row
          label="Signal"
          value={
            wifi.signal === null || wifi.signal === undefined
              ? "–"
              : `${wifi.signal} dBm (${signalWord(wifi.signal)})`
          }
        />
      </Section>

      <Section title="WEATHER API">
        <Bar
          label="Hour"
          pct={pct(b.hour, b.hourLimit)}
          text={`${b.hour} / ${b.hourLimit}`}
        />
        <Bar
          label="Today"
          pct={pct(b.day, b.dayLimit)}
          text={`${b.day} / ${b.dayLimit}`}
        />
        <Row label="NWS alerts" value={String(b.alerts)} />
        <Row label="Air quality" value={airText(data.airQuality)} />
      </Section>

      <Section title="UPDATES">
        <Row label="Pi system" value={systemUpdateText(data.updates)} />
        <Row label="App" value={appUpdateText(data.updates)} />
      </Section>

      <Section title="EMAIL">
        <Row label="Status" value={emailStatusText(data.email)} />
        <Row label="Last send" value={lastSendText(data.email)} />
      </Section>

      <Section title="LOGGED IN" wide>
        {data.users.length === 0 ? (
          <Row label="" value="nobody" />
        ) : (
          data.users.map((u, i) => (
            <Row
              key={i}
              label={u.user}
              value={`${u.terminal}  since ${u.since}  from ${u.from}`}
            />
          ))
        )}
      </Section>
    </div>
  );
};

const Section = ({ title, children, wide }) => (
  <div className={`${styles.section} ${wide ? styles.wide : ""}`}>
    <div className={styles.sectionTitle}>{title}</div>
    {children}
  </div>
);
Section.propTypes = {
  title: PropTypes.string,
  children: PropTypes.node,
  wide: PropTypes.bool,
};

const Row = ({ label, value }) => (
  <div className={styles.row}>
    <span className={styles.label}>{label}</span>
    <span className={styles.value}>{value}</span>
  </div>
);
Row.propTypes = { label: PropTypes.string, value: PropTypes.string };

const Bar = ({ label, pct: p, text }) => (
  <div className={styles.row}>
    <span className={styles.label}>{label}</span>
    <span className={styles.barTrack}>
      <span
        className={styles.barFill}
        style={{ width: `${Math.max(0, Math.min(100, p))}%` }}
      />
    </span>
    <span className={styles.barText}>{text}</span>
  </div>
);
Bar.propTypes = {
  label: PropTypes.string,
  pct: PropTypes.number,
  text: PropTypes.string,
};

function pct(a, b) {
  return b ? Math.round((100 * a) / b) : 0;
}
function mb(bytes) {
  return Math.round((bytes || 0) / 1048576);
}
function gb(bytes) {
  return ((bytes || 0) / 1073741824).toFixed(1);
}
function formatUptime(sec) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const mi = Math.floor((sec % 3600) / 60);
  return `${d ? `${d} d ` : ""}${h} h ${mi} m`;
}
function airText(a) {
  if (!a) return "no AirNow key (Settings)";
  const r = a.reading;
  if (!r) return a.error ? `check failed: ${a.error}` : "checking…";
  return `AQI ${r.aqi} ${r.category} · ${r.pollutant} · ${r.site} · ${r.observed}${
    a.error ? " · last check failed" : ""
  }`;
}
function shortDate(iso) {
  return iso
    ? new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "?";
}
function systemUpdateText(u) {
  const s = u && u.system;
  const next = s && s.nextCount ? ` · next count ${shortTime(s.nextCount)}` : "";
  if (!s || s.waiting === undefined) {
    return s && s.error ? `check failed: ${s.error}${next}` : "checking…";
  }
  const count = s.waiting
    ? `${s.waiting} waiting (${s.security} security)`
    : "up to date";
  return `${count} · checked ${shortDate(s.listsDate)}${
    s.error ? ` · last check failed: ${s.error}` : ""
  }${next}`;
}

/** "3:30 AM" */
function shortTime(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "?"
    : d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
/** "Active · 3 sent today, 0 failed" or "Not ready: <reason>" */
function emailStatusText(e) {
  if (!e) return "–";
  if (!e.ready) return `Not ready: ${e.reason || "unknown"}`;
  const t = e.today;
  if (!t) return e.logReadable === false ? "Active · log not readable" : "Active";
  return `Active · ${t.ok} sent today${t.failed ? `, ${t.failed} failed` : ", 0 failed"}`;
}

/** "9:26 AM · OK · 1 recipient · 137 KB" or "9:10 AM · FAILED: <reason>" */
function lastSendText(e) {
  const l = e && e.last;
  if (!l) return e && e.logReadable === false ? "–" : "none yet";
  const d = new Date(l.at);
  const today = new Date();
  const day =
    d.toDateString() === today.toDateString()
      ? ""
      : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} `;
  const time = `${day}${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  if (!l.ok) return `${time} · FAILED: ${l.error || "unknown"}`;
  const n = l.recipients;
  const who = n ? ` · ${n} recipient${n === 1 ? "" : "s"}` : "";
  const size = l.bytes ? ` · ${Math.round(l.bytes / 1024)} KB` : "";
  return `${time} · OK${who}${size}`;
}

function appUpdateText(u) {
  const a = u && u.app;
  if (!a) return "checking…";
  if (a.behind === null) {
    return a.error ? `check failed: ${a.error}` : `v${a.running} · checking…`;
  }
  const status = a.behind
    ? `${a.latest ? `v${a.latest}` : "newer version"} available (${
        a.behind
      } commit${a.behind === 1 ? "" : "s"}) · running v${a.running}`
    : `up to date (v${a.running})`;
  return `${status} · GitHub checked ${shortDate(a.fetchedAt)}${
    a.error ? " · last check failed" : ""
  }`;
}
function signalWord(dbm) {
  if (dbm >= -55) return "excellent";
  if (dbm >= -67) return "good";
  if (dbm >= -75) return "fair";
  return "weak";
}

export default InfoScreen;
