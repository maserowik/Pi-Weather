const express = require("express");
const bodyParser = require("body-parser");
const path = require("path");
const cors = require("cors");
const open = require("open");
const ver = require("../package.json").version;
const appName = require("../package.json").name;

const settingsCtrl = require("./settingsCtrl");
const geolocationCtrl = require("./geolocationCtrl");
const weatherCache = require("./weatherCache");
const settingsAuth = require("./settingsAuth");
const systemInfo = require("./systemInfo");
const updateCheck = require("./updateCheck");
const airQuality = require("./airQuality");
const earthquakes = require("./earthquakes");
const mailSettings = require("./mailSettings");
const healthReport = require("./healthReport");
const screenshots = require("./screenshots");
const dayLog = require("./dayLog");
const problemAlerts = require("./problemAlerts");
const weeklyReport = require("./weeklyReport");
const screenPower = require("./screenPower");

const {
  setSetting,
  deleteSetting,
  createSettingsFile,
  replaceSettings,
} = settingsCtrl;
const { getCoords } = geolocationCtrl;

const DIST_DIR = "/../client/dist";
const PORT = 8080;
const app = express();

// ***** dev only:
// const livereload = require("livereload");
// const connectLivereload = require("connect-livereload");
// const liveReloadServer = livereload.createServer();
// liveReloadServer.watch(path.join(`${__dirname}/${DIST_DIR}`));
// liveReloadServer.server.once("connection", () => {
//   setTimeout(() => {
//     liveReloadServer.refresh("/");
//   }, 100);
// });
// app.use(connectLivereload());
// *****

app.use(cors());
app.use(bodyParser.json());
// no-store: the kiosk browser (surf/WebKit) must never keep an old copy of the page
app.use(
  express.static(path.join(`${__dirname}/${DIST_DIR}`), {
    setHeaders: (res) => res.set("Cache-Control", "no-store"),
  })
);
app.listen(PORT, async () => {
  await open(`http://localhost:${PORT}`);
  console.log(`${appName} v${ver} has started on port ${PORT}`);
});

const { requireUnlock, keepMaskedKeys } = settingsAuth;
app.get("/settings/auth-status", settingsAuth.authStatus);
app.post("/settings/unlock", settingsAuth.unlock);
app.post("/settings/lock", settingsAuth.lock);
app.get("/settings", settingsAuth.getSettingsMasked);
// after a settings save, ask AirNow again (a new key or home takes effect now)
const refreshAirQuality = (req, res, next) => {
  res.on("finish", () => {
    if (res.statusCode < 300) {
      airQuality.refresh();
      earthquakes.refresh(); // distances are from home
    }
  });
  next();
};
app.post("/settings", requireUnlock, keepMaskedKeys, refreshAirQuality, createSettingsFile);
app.put("/settings", requireUnlock, keepMaskedKeys, refreshAirQuality, replaceSettings);
app.patch("/setting", requireUnlock, keepMaskedKeys, setSetting);
app.delete("/setting", requireUnlock, keepMaskedKeys, deleteSetting);
app.get("/reverse-geo", settingsAuth.reverseGeo);
// Settings > EMAIL & UPDATES: all behind the PIN (the page shows the address)
app.get("/mail-settings", requireUnlock, mailSettings.getMailSettings);
app.put("/mail-settings", requireUnlock, mailSettings.putMailSettings);
app.post("/mail-settings/test", requireUnlock, healthReport.sendTest);
app.post("/mail-settings/weekly-test", requireUnlock, weeklyReport.sendTest);
// Settings > SCREENSHOTS
app.get("/screenshot-settings", requireUnlock, screenshots.getShotSettings);
app.put("/screenshot-settings", requireUnlock, screenshots.putShotSettings);
app.post("/screenshot-settings/now", requireUnlock, screenshots.sendNow);
// Settings > SCREEN
app.get("/screen-settings", requireUnlock, screenPower.getScreenSettings);
app.put("/screen-settings", requireUnlock, screenPower.putScreenSettings);
app.post("/screen-settings/now", requireUnlock, screenPower.screenNow);

app.get("/geolocation", getCoords);
app.get("/weather", weatherCache.getWeather);
app.get("/alerts", weatherCache.getAlerts);

// info screen: read-only Pi facts, and a page of its own at /status
app.get("/system", systemInfo.getSystem);
app.get("/air-quality", airQuality.getAirQuality);
app.get("/earthquakes", earthquakes.getEarthquakes);

// the page reports each load, so the log shows starts and the 3 AM reload
const LOCAL = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
let lastPageLog = { key: "", at: 0 }; // drop repeats within 5 s
app.get("/page-loaded", (req, res) => {
  res.set("Cache-Control", "no-store");
  const addr = req.socket.remoteAddress || "";
  const who = LOCAL.has(addr) ? "kiosk" : addr.replace(/^::ffff:/, "");
  const reason = String(req.query.reason || "start").slice(0, 20).replace(/[^a-z ]/gi, "");
  const now = Date.now();
  const key = `${who}|${reason}`;
  if (key !== lastPageLog.key || now - lastPageLog.at > 5000) {
    console.log(`[page] ${who} page loaded (${reason})`);
    lastPageLog = { key, at: now };
  }
  res.sendStatus(204);
});
app.get("/status", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.sendFile(path.join(`${__dirname}/${DIST_DIR}`, "index.html"));
});

weatherCache.start();
updateCheck.start();
airQuality.start();
earthquakes.start();
healthReport.start();
screenshots.start();
dayLog.start();
problemAlerts.start();
weeklyReport.start();
screenPower.start();
settingsAuth.makeFilesPrivate();
