const test = require("node:test");
const assert = require("node:assert");
const { parseList } = require("../server/mailSettings");
const { parseUpgradable } = require("../server/updateCheck");
const { isOffTime, shotHours } = require("../server/screenPower");
const { tempTrend } = require("../server/weatherCache");
const airQuality = require("../server/airQuality");

test("email list: up to 5 plain addresses, nothing else", () => {
  assert.deepEqual(parseList(" a@example.com , b@example.net, A@example.com"), ["a@example.com", "b@example.net"]);
  assert.equal(parseList("a@example.com\nBcc: x@example.com"), null);
  assert.equal(parseList("a@example.com; rm -rf /"), null);
  assert.equal(parseList([1, 2, 3, 4, 5, 6].map((n) => `u${n}@example.com`).join(",")), null);
  assert.equal(parseList(""), null);
});

test("waiting updates are counted, security ones separately", () => {
  const text =
    "Listing...\n" +
    "a/trixie-security 1.2 arm64 [upgradable from: 1.1]\n" +
    "b/trixie 2.0 arm64 [upgradable from: 1.9]\n";
  assert.deepEqual(parseUpgradable(text), { waiting: 2, security: 1 });
  assert.deepEqual(parseUpgradable("Listing...\n"), { waiting: 0, security: 0 });
});

test("screen hours, across midnight", () => {
  const night = { mode: "schedule", offTime: "23:00", onTime: "06:00" };
  const at = (h, m) => new Date(2026, 0, 5, h, m);
  assert.equal(isOffTime(at(22, 59), night), false);
  assert.equal(isOffTime(at(23, 0), night), true);
  assert.equal(isOffTime(at(5, 59), night), true);
  assert.equal(isOffTime(at(6, 0), night), false);
  assert.equal(isOffTime(at(2, 0), { ...night, mode: "always" }), false);
  assert.deepEqual(shotHours(3, night), [6, 9, 12, 15, 18, 21]);
  assert.deepEqual(shotHours(0, night), []);
});

// 3.31.1: before it, they were counted from the screen's on time
test("screenshot hours go by the time of day, not by when the screen comes on", () => {
  const early = { mode: "schedule", offTime: "23:00", onTime: "05:00" };
  assert.deepEqual(shotHours(6, early), [6, 12, 18]);
  assert.deepEqual(shotHours(3, early), [6, 9, 12, 15, 18, 21]);
  assert.deepEqual(shotHours(2, early), [6, 8, 10, 12, 14, 16, 18, 20, 22]);
  assert.deepEqual(shotHours(4, early), [8, 12, 16, 20]);
  assert.deepEqual(shotHours(8, early), [8, 16]);
  assert.deepEqual(shotHours(12, early), [12]);
  assert.equal(shotHours(1, early).length, 18);
  assert.deepEqual(shotHours(6, { ...early, mode: "always" }), [0, 6, 12, 18]);
  assert.deepEqual(shotHours(6, { ...early, offTime: "01:00", onTime: "07:30" }), [0, 12, 18]);
});

test("temperature trend over the last hour", () => {
  const now = new Date(2026, 0, 5, 15, 0).getTime();
  const tempHistory = [];
  for (let min = 120; min >= 0; min -= 5) tempHistory.push({ at: now - min * 60000, t: min >= 50 ? 10 : 13 });
  const r = tempTrend({ tempHistory }, now);
  assert.equal(r.changeC, 3);
  assert.equal(r.todayLowC, 10);
  assert.equal(r.todayHighC, 13);
  assert.equal(tempTrend({ tempHistory }, now + 60 * 60000), null, "old readings give no trend");
});

test("AQI: the worst pollutant counts", () => {
  const r = airQuality.summarize([
    { nowcastAQI: 28, parameterName: "OZONE" },
    { nowcastAQI: 112, parameterName: "PM2.5" },
  ]);
  assert.equal(r.aqi, 112);
  assert.equal(r.pollutant, "PM2.5");
  assert.equal(r.category, "Unhealthy for Sensitive Groups");
  assert.equal(airQuality.summarize([]), null);
});
