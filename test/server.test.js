const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { SETTINGS, mockApi, startServer, json } = require("./helpers");

async function setup(t, opts = {}) {
  const api = await mockApi();
  t.after(() => api.close());
  const s = await startServer({ api, ...opts });
  t.after(() => s.stop());
  return s;
}

test("every page and data address answers", { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  const where = "lat=40&lon=-80";
  const paths = [
    "/", "/status", "/bundle.min.js", "/settings", "/settings/auth-status",
    `/weather?type=current&${where}`, `/weather?type=hourly&${where}`, `/weather?type=daily&${where}`,
    "/alerts", "/system", "/air-quality", "/earthquakes",
    "/mail-settings", "/screen-settings", "/screenshot-settings",
  ];
  for (const p of paths) {
    const r = await fetch(s.base + p);
    await r.arrayBuffer();
    assert.equal(r.status, 200, p);
  }
});

test("other websites get no permission to read or change anything", { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  const headers = { Origin: "https://other-site.example" };
  const read = await fetch(`${s.base}/settings`, { headers });
  assert.equal(read.headers.get("access-control-allow-origin"), null);
  const ask = await fetch(`${s.base}/settings`, {
    method: "OPTIONS",
    headers: { ...headers, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" },
  });
  assert.equal(ask.headers.get("access-control-allow-origin"), null);
});

test("secret keys are hidden, and a hidden key sent back keeps the real one", { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  const shown = await (await fetch(`${s.base}/settings`)).json();
  assert.notEqual(shown.weatherApiKey, SETTINGS.weatherApiKey);
  assert.notEqual(shown.reverseGeoApiKey, SETTINGS.reverseGeoApiKey);

  const r = await fetch(`${s.base}/settings`, json("PUT", { ...shown, startingLat: "41.0" }));
  assert.equal(r.status, 200);
  assert.ok(!(await r.text()).includes(SETTINGS.weatherApiKey), "the reply hides the key too");
  const saved = JSON.parse(fs.readFileSync(s.settingsFile, "utf8"));
  assert.deepEqual(saved, { ...SETTINGS, startingLat: "41.0" });
});

test("settings are saved privately and leave no temporary file", { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  assert.equal((await fetch(`${s.base}/setting`, json("PATCH", { key: "x", val: "1" }))).status, 200);
  assert.equal(JSON.parse(fs.readFileSync(s.settingsFile, "utf8")).x, "1");
  assert.equal((await fetch(`${s.base}/setting?key=x`, { method: "DELETE" })).status, 200);
  assert.equal(JSON.parse(fs.readFileSync(s.settingsFile, "utf8")).x, undefined);
  assert.equal((await fetch(`${s.base}/settings`, json("POST", {}))).status, 409);
  assert.equal(fs.statSync(s.settingsFile).mode & 0o777, 0o600);
  assert.ok(!fs.existsSync(`${s.settingsFile}.tmp`));
});

test("a save that cannot be written keeps the old settings", { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  fs.mkdirSync(`${s.settingsFile}.tmp`); // in the way of the temporary file
  const r = await fetch(`${s.base}/setting`, json("PATCH", { key: "x", val: "1" }));
  assert.equal(r.status, 500);
  assert.deepEqual(JSON.parse(fs.readFileSync(s.settingsFile, "utf8")), SETTINGS);
});

// 3.30.0: before it, this crashed the server
test("a damaged settings.json gives an error, not a crash", { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  fs.writeFileSync(s.settingsFile, JSON.stringify(SETTINGS).slice(0, 40));
  assert.equal((await fetch(`${s.base}/setting`, json("PATCH", { key: "x", val: "1" }))).status, 500);
  assert.equal((await fetch(`${s.base}/setting?key=x`, { method: "DELETE" })).status, 500);
  assert.equal((await fetch(`${s.base}/status`)).status, 200);
  assert.ok(s.alive());
});

test("with a PIN set, changes need it, and 5 wrong PINs lock the keypad", { timeout: 60000 }, async (t) => {
  const s = await setup(t, { pin: "4821" });
  const change = (headers) => fetch(`${s.base}/setting`, json("PATCH", { key: "x", val: "1" }, headers));
  assert.equal((await change()).status, 401);
  assert.equal((await fetch(`${s.base}/mail-settings`)).status, 401);

  const unlock = (pin) => fetch(`${s.base}/settings/unlock`, json("POST", { pin }));
  const { token } = await (await unlock("4821")).json();
  assert.equal((await change({ "X-Settings-Token": token })).status, 200);
  await fetch(`${s.base}/settings/lock`, { method: "POST", headers: { "X-Settings-Token": token } });
  assert.equal((await change({ "X-Settings-Token": token })).status, 401);

  for (let i = 0; i < 4; i += 1) assert.equal((await unlock("0000")).status, 401);
  assert.equal((await unlock("0000")).status, 423);
  assert.equal((await unlock("4821")).status, 423, "even the right PIN waits");
  assert.ok(!fs.readFileSync(path.join(s.dir, "settings-auth.json"), "utf8").includes("4821"));
});
