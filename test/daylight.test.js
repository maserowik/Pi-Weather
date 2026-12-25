const test = require("node:test");
const assert = require("node:assert");

const load = () => import("../client/src/services/daylight.js");
const HOME = [33.19, -111.6];
const day = (y, m, d, h = 12) => new Date(y, m - 1, d, h);

test("daylight gained or lost since yesterday", async () => {
  const { daylightChange, daylightText } = await load();
  const text = (date, at = HOME) => daylightText(daylightChange(date, ...at));
  assert.equal(daylightChange(day(2026, 12, 21), ...HOME).kind, "shortest");
  assert.equal(daylightChange(day(2027, 6, 21), ...HOME).kind, "longest");
  assert.match(text(day(2026, 12, 25)), /^▲ Gaining 1\d s\/day$/);
  assert.match(text(day(2027, 3, 20)), /^▲ Gaining 2 m \d s\/day$/);
  assert.match(text(day(2027, 9, 22)), /^▼ Losing 2 m( \d s)?\/day$/);
  // the same all day: it goes by the calendar day, not the hour
  assert.equal(text(day(2026, 12, 25, 0)), text(day(2026, 12, 25, 23)));
  // south of the equator it is the other way round
  assert.equal(daylightChange(day(2026, 12, 25), -33.9, 151.2).kind, "losing");
});

test("one shortest and one longest day a year", async () => {
  const { daylightChange } = await load();
  for (const at of [HOME, [-33.9, 151.2], [60, 25]]) {
    const kinds = [];
    for (let n = 1; n <= 365; n += 1) kinds.push(daylightChange(day(2027, 1, n), ...at).kind);
    assert.equal(kinds.filter((k) => k === "shortest").length, 1);
    assert.equal(kinds.filter((k) => k === "longest").length, 1);
  }
});

test("no daylight line when it cannot be worked out", async () => {
  const { daylightChange, daylightText } = await load();
  assert.equal(daylightChange(day(2026, 12, 25), 80, 15), null, "sun does not rise");
  assert.equal(daylightChange(day(2026, 6, 25), 80, 15), null, "sun does not set");
  assert.equal(daylightChange(day(2026, 12, 25), null, undefined), null);
  assert.equal(daylightText({ seconds: 60, kind: "gaining" }), "▲ Gaining 1 m/day");
  assert.equal(daylightText({ seconds: -0.2, kind: "losing" }), "▼ Losing under 1 s/day");
});
