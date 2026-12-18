/**
 * Test helpers. The server is always run from a copy in a temporary folder, on
 * its own port, against a pretend weather service: the real settings.json,
 * weather-cache.json and port 8080 are never touched, and no API call is made.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const SETTINGS = {
  weatherApiKey: "test-weather-key",
  mapApiKey: "test-map-key",
  reverseGeoApiKey: "test-geo-key",
  startingLat: "40.0",
  startingLon: "-80.0",
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

async function freePort() {
  const s = http.createServer();
  const port = await listen(s);
  await new Promise((r) => s.close(r));
  return port;
}

/** Pretend Tomorrow.io and NWS. shouldHang(n, url): true = accept, never answer */
async function mockApi(shouldHang = () => false) {
  const calls = [];
  const server = http.createServer((req, res) => {
    const hang = shouldHang(calls.length + 1, req.url);
    calls.push({ url: req.url, hang });
    if (hang) return;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify(
        req.url.startsWith("/alerts")
          ? { features: [] }
          : { data: { timelines: [{ intervals: [{ values: { temperature: 20 } }] }] } }
      )
    );
  });
  const port = await listen(server);
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** Copy the server to a temporary folder and start it */
async function startServer({ api, env = {}, pin } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-weather-test-"));
  fs.cpSync(path.join(ROOT, "server"), path.join(dir, "server"), { recursive: true });
  fs.cpSync(path.join(ROOT, "client/dist"), path.join(dir, "client/dist"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "package.json"), path.join(dir, "package.json"));
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"));
  const settingsFile = path.join(dir, "settings.json");
  fs.writeFileSync(settingsFile, JSON.stringify(SETTINGS));
  if (pin) require(path.join(dir, "server/settingsAuth.js")).writePin(pin); // eslint-disable-line global-require

  const port = await freePort();
  const child = spawn(process.execPath, ["server/index.js"], {
    cwd: dir,
    env: {
      ...process.env,
      PORT: String(port),
      WEATHER_API_BASE: api.url,
      NWS_API_BASE: api.url,
      NO_PROXY: "*",
      no_proxy: "*",
      ...env,
    },
  });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = `http://127.0.0.1:${port}`;
  const stop = async () => {
    if (child.exitCode === null) {
      const gone = new Promise((r) => child.once("exit", r));
      child.kill();
      await gone;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  };
  for (let i = 0; i < 100 && !out.includes("has started on port"); i += 1) {
    if (child.exitCode !== null) break;
    await sleep(100);
  }
  if (!out.includes("has started on port")) {
    await stop();
    throw new Error(`server did not start:\n${out}`);
  }
  return { base, dir, settingsFile, stop, log: () => out, alive: () => child.exitCode === null };
}

const json = (method, body, headers = {}) => ({
  method,
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body),
});

module.exports = { SETTINGS, sleep, mockApi, startServer, json };
