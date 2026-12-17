/**
 * GET /system — read-only facts about the Pi for the info screen.
 * Nothing here calls the weather API or changes anything.
 */
const fs = require("fs");
const os = require("os");
const { execFile } = require("child_process");
const weatherCache = require("./weatherCache");
const updateCheck = require("./updateCheck");
const airQuality = require("./airQuality");
const mailStatus = require("./mailStatus");

const THROTTLE_BITS = [
  [0, "Under-voltage now"],
  [1, "CPU speed capped now"],
  [2, "Throttled now"],
  [3, "Temperature limit now"],
  [16, "Under-voltage since boot"],
  [17, "CPU speed capped since boot"],
  [18, "Throttled since boot"],
  [19, "Temperature limit since boot"],
];

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 3000 }, (err, stdout) =>
      resolve(err ? null : String(stdout))
    );
  });
}

function readText(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    return null;
  }
}

/** per-core CPU busy %, from two /proc/stat samples */
function readCpuTimes() {
  const text = readText("/proc/stat") || "";
  return text
    .split("\n")
    .filter((l) => /^cpu\d+ /.test(l))
    .map((l) => {
      const n = l.trim().split(/\s+/).slice(1).map(Number);
      const idle = n[3] + (n[4] || 0); // idle + iowait
      const total = n.reduce((a, b) => a + b, 0);
      return { idle, total };
    });
}
let lastCpu = null;
async function cpuUsage() {
  if (!lastCpu) {
    lastCpu = readCpuTimes();
    await new Promise((r) => setTimeout(r, 250));
  }
  const now = readCpuTimes();
  const out = now.map((c, i) => {
    const p = lastCpu[i];
    const dt = p ? c.total - p.total : 0;
    const di = p ? c.idle - p.idle : 0;
    return dt > 0 ? Math.round((100 * (dt - di)) / dt) : 0;
  });
  lastCpu = now;
  return out;
}

function meminfo() {
  const text = readText("/proc/meminfo") || "";
  const get = (k) => {
    const m = text.match(new RegExp(`^${k}:\\s+(\\d+)`, "m"));
    return m ? parseInt(m[1], 10) * 1024 : 0;
  };
  return {
    memTotal: get("MemTotal"),
    memAvailable: get("MemAvailable"),
    swapTotal: get("SwapTotal"),
    swapFree: get("SwapFree"),
  };
}

async function throttled() {
  const out = await run("vcgencmd", ["get_throttled"]);
  const m = out && out.match(/throttled=(0x[0-9a-fA-F]+)/);
  if (!m) return { available: false };
  const val = parseInt(m[1], 16);
  return {
    available: true,
    raw: m[1],
    flags: THROTTLE_BITS.filter(([bit]) => val & (1 << bit)).map(([, t]) => t),
  };
}

async function wifi() {
  const out = await run("iw", ["dev", "wlan0", "link"]);
  const info = { ssid: null, signal: null };
  if (out) {
    const s = out.match(/SSID:\s*(.+)/);
    const g = out.match(/signal:\s*(-?\d+)\s*dBm/);
    if (s) info.ssid = s[1].trim();
    if (g) info.signal = parseInt(g[1], 10);
  }
  if (info.signal === null) {
    // fallback: /proc/net/wireless "wlan0: 0000   58.  -52.  -256 ..."
    const line = (readText("/proc/net/wireless") || "")
      .split("\n")
      .find((l) => l.trim().startsWith("wlan0:"));
    if (line) {
      const parts = line.trim().split(/\s+/);
      const lvl = parseFloat(parts[3]);
      if (!Number.isNaN(lvl)) info.signal = Math.round(lvl);
    }
  }
  return info;
}

function addresses() {
  const out = [];
  Object.entries(os.networkInterfaces()).forEach(([name, list]) => {
    (list || []).forEach((a) => {
      if (!a.internal && a.family === "IPv4") out.push({ iface: name, address: a.address });
    });
  });
  return out;
}

async function users() {
  const out = await run("who", []);
  if (!out) return [];
  return out
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      // anchor on the date: the terminal can be one word ("tty1") or two
      // ("sshd pts/0" on newer Debian), so take everything before the date
      const m = l.match(
        /^(\S+)\s+(.*?)\s+(\d{4}-\d{2}-\d{2} \d{2}:\d{2})(?:\s+\((.+)\))?/
      );
      return m
        ? {
            user: m[1],
            terminal: m[2].replace(/\s+/g, " "),
            since: m[3],
            from: m[4] || "local",
          }
        : { user: l.trim(), terminal: "", since: "", from: "" };
    });
}

function disk() {
  try {
    const s = fs.statfsSync("/");
    const total = s.blocks * s.bsize;
    const free = s.bavail * s.bsize;
    return { total, used: total - free, free };
  } catch (e) {
    return null;
  }
}

function temperature() {
  const t = readText("/sys/class/thermal/thermal_zone0/temp");
  return t ? Math.round(parseInt(t, 10) / 100) / 10 : null;
}

/** Everything the info screen shows (also used by the daily health email) */
async function collect() {
  const [cpu, thr, wf, who, email] = await Promise.all([
    cpuUsage(),
    throttled(),
    wifi(),
    users(),
    mailStatus.get(),
  ]);
  return {
      at: new Date().toISOString(),
      hostname: os.hostname(),
      uptimeSec: Math.round(os.uptime()),
      load: os.loadavg().map((v) => Math.round(v * 100) / 100),
      cpu,
      tempC: temperature(),
      memory: meminfo(),
      disk: disk(),
      throttled: thr,
      network: { addresses: addresses(), wifi: wf },
      users: who,
      weatherBudget: weatherCache.getBudget(),
      updates: updateCheck.getStatus(),
      airQuality: airQuality.getStatus(),
      email,
  };
}

async function getSystem(req, res) {
  try {
    const data = await collect();
    res.set("Cache-Control", "no-store");
    res.status(200).json(data);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
}

module.exports = { getSystem, collect };
