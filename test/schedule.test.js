const test = require("node:test");
const assert = require("node:assert");
const { mockApi, startServer, sleep } = require("./helpers");

// 3.30.0: before it, one answer that never came stopped all weather updates
// and the 5-minute NWS checks until a restart
test("the weather schedule carries on after a call that never answers", { timeout: 60000 }, async (t) => {
  let hung = false;
  const api = await mockApi((n, url) => {
    if (hung || n < 5 || !url.startsWith("/v4/")) return false;
    hung = true;
    return true;
  });
  t.after(() => api.close());
  const s = await startServer({ api, env: { WEATHER_SLOT_MS: "3000", WEATHER_TIMEOUT_MS: "1000" } });
  t.after(() => s.stop());

  const after = () => api.calls.slice(api.calls.findIndex((c) => c.hang) + 1);
  for (let i = 0; i < 300; i += 1) {
    if (hung && after().some((c) => c.url.startsWith("/v4/")) && after().some((c) => c.url.startsWith("/alerts"))) break;
    await sleep(100);
  }
  assert.ok(hung, "a call was left unanswered");
  assert.ok(after().some((c) => c.url.startsWith("/v4/")), "weather was asked for again");
  assert.ok(after().some((c) => c.url.startsWith("/alerts")), "NWS alerts were checked again");
  assert.match(s.log(), /fetch skipped: timeout/);
});
