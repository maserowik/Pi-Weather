import { format } from "date-fns";

// Most severe first
const SEVERITY_RANK = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3 };

/**
 * @param {Object} a alert or group
 * @returns {Number} 0 for Extreme ... 4 for unknown
 */
export function rank(a) {
  return a.severity in SEVERITY_RANK ? SEVERITY_RANK[a.severity] : 4;
}

const startOf = (a) => {
  const t = Date.parse(a.onset);
  return Number.isNaN(t) ? -Infinity : t; // no start time: in force now, goes first
};

/**
 * Put alerts of the same kind from the same office together, e.g. the NWS
 * issues a separate Freeze Watch for each night: one banner entry for all
 * three, the full view still pages through each one.
 *
 * Order: most severe first, then the earliest start, then the NWS order.
 * Inside a group: by start time.
 *
 * @param {Array} alerts active (unexpired) alerts, in NWS order
 * @returns {Array<{key: String, severity: String, event: String, sender: String, parts: Array}>} groups
 */
export function groupAlerts(alerts) {
  const groups = [];
  const byKey = new Map();
  (alerts || []).forEach((a, i) => {
    const key = `${a.event}|${a.sender || ""}|${a.severity || ""}`;
    let g = byKey.get(key);
    if (!g) {
      g = { key, event: a.event, severity: a.severity, sender: a.sender, parts: [], order: i };
      byKey.set(key, g);
      groups.push(g);
    }
    g.parts.push({ a, i });
  });
  groups.forEach((g) => {
    g.parts = g.parts.sort((x, y) => startOf(x.a) - startOf(y.a) || x.i - y.i).map((x) => x.a);
    g.start = startOf(g.parts[0]);
  });
  return groups.sort(
    (x, y) => rank(x) - rank(y) || x.start - y.start || x.order - y.order
  );
}

const valid = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/**
 * Start to end, e.g. "Wed 12:00 AM – 9:00 AM" or "Wed 11:00 PM – Thu 9:00 AM".
 *
 * @param {Object} a alert
 * @returns {String} times ("" if neither is known)
 */
export function timeSpan(a) {
  const from = valid(a.onset);
  const to = valid(a.ends);
  if (from && to) {
    const sameDay = format(from, "yyyy-MM-dd") === format(to, "yyyy-MM-dd");
    return `${format(from, "EEE h:mm a")} \u2013 ${format(to, sameDay ? "h:mm a" : "EEE h:mm a")}`;
  }
  if (to) return `Until ${format(to, "EEE h:mm a")}`;
  if (from) return `From ${format(from, "EEE h:mm a")}`;
  return "";
}

/**
 * Plain-words time from now, e.g. "31 h 5 m", "42 m", "2 d 7 h".
 *
 * @param {Number} t ms since epoch
 * @param {Number} now ms since epoch
 * @returns {String|null} null if t is not in the future
 */
function fromNow(t, now) {
  const mins = Math.ceil((t - now) / 60000);
  if (!(mins > 0)) return null;
  if (mins < 60) return `${mins} m`;
  const h = Math.floor(mins / 60);
  if (h < 48) return `${h} h ${mins % 60} m`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

/**
 * Banner line 2 for a group.
 * One alert, not started yet: "Wed 12:00 AM – 9:00 AM · starts in 2 d 3 h"
 * One alert, in force:        "Until Wed 9:00 AM · ends in 5 h 10 m"
 * Several (same hours):       "Wed, Thu, Fri · 12:00 AM – 9:00 AM · starts in 2 d 3 h"
 * Several (other hours):      "3 times: Wed 12:00 AM – Fri 9:00 AM · ends in 4 h"
 * The time left is for the next one that has not ended.
 *
 * @param {Object} g group from groupAlerts
 * @param {Number} now ms since epoch
 * @returns {String} line 2 ("" if no times are known)
 */
export function groupLine(g, now) {
  const { parts } = g;
  const next = parts.find((a) => !valid(a.ends) || valid(a.ends).getTime() > now) || parts[0];
  const nextStart = valid(next.onset);
  const started = !nextStart || nextStart.getTime() <= now;
  const left = started
    ? valid(next.ends) && fromNow(valid(next.ends).getTime(), now)
    : fromNow(nextStart.getTime(), now);
  const tail = left ? ` \u00B7 ${started ? "ends" : "starts"} in ${left}` : "";

  if (parts.length === 1) {
    const to = valid(next.ends);
    if (started) return to ? `Until ${format(to, "EEE h:mm a")}${tail}` : tail.replace(/^ \u00B7 /, "");
    return `${timeSpan(next)}${tail}`;
  }

  const hours = (a) => {
    const from = valid(a.onset);
    const to = valid(a.ends);
    return from && to && format(from, "yyyy-MM-dd") === format(to, "yyyy-MM-dd")
      ? `${format(from, "h:mm a")} \u2013 ${format(to, "h:mm a")}`
      : null;
  };
  const sameHours = parts.every((a) => hours(a) && hours(a) === hours(parts[0]));
  const days = parts.map((a) => format(valid(a.onset), "EEE"));
  if (sameHours && new Set(days).size === days.length) {
    return `${days.join(", ")} \u00B7 ${hours(parts[0])}${tail}`;
  }
  const first = valid(parts[0].onset);
  const last = valid(parts[parts.length - 1].ends);
  const span =
    first && last ? `: ${format(first, "EEE h:mm a")} \u2013 ${format(last, "EEE h:mm a")}` : "";
  return `${parts.length} times${span}${tail}`;
}
