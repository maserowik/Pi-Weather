const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { mockApi, startServer, sleep } = require("./helpers");

// pretend scrot and sendmail, the screen always on, and files that survive a restart
function setup(t, { after, every = 6, screen = { mode: "always" } } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-weather-shot-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = (n) => path.join(dir, n);
  fs.writeFileSync(f("scrot"), '#!/bin/sh\nhead -c 30000 /dev/zero > "$4"\n', { mode: 0o755 });
  fs.writeFileSync(f("sendmail"), `#!/bin/sh\n[ -e ${f("down")} ] && exit 1\ngrep -a "^Subject:" >> ${f("sent")}\n`, { mode: 0o755 });
  fs.writeFileSync(f("xset"), "#!/bin/sh\n", { mode: 0o755 });
  fs.writeFileSync(f("msmtprc"), "account default\n");
  fs.writeFileSync(f("mail.json"), JSON.stringify({ email: "a@example.com" }));
  fs.writeFileSync(f("screen.json"), JSON.stringify(screen));
  fs.writeFileSync(f("shots.json"), JSON.stringify({ every, inReport: false, ...(after ? { after } : {}) }));
  fs.writeFileSync(f("boot"), "boot-1\n");
  // this hour counts as sent, so only restart emails are seen
  const status = (o) => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    const lastSlot = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}`;
    fs.writeFileSync(f("status.json"), JSON.stringify({ lastSlot, ...o }));
  };
  const env = {
    SHOT_SETTINGS_FILE: f("shots.json"), SHOT_STATUS_FILE: f("status.json"), SHOT_LATEST_FILE: f("latest.jpg"),
    SHOT_SCROT_CMD: f("scrot"), SHOT_BOOT_ID_FILE: f("boot"), SHOT_TICK_MS: "200", SHOT_SETTLE_S: "1", SHOT_PAGE_WAIT_S: "4", SHOT_BLANK_WAIT_MS: "300",
    SCREEN_SETTINGS_FILE: f("screen.json"), SCREEN_XSET_CMD: f("xset"),
    MAIL_SETTINGS_FILE: f("mail.json"), MAIL_SENDMAIL_CMD: f("sendmail"), MAIL_MSMTPRC: f("msmtprc"),
  };
  const run = async (ms, during) => {
    const api = await mockApi();
    const s = await startServer({ api, env });
    if (during) await during(s);
    await sleep(ms);
    await s.stop();
    api.close();
    return s.log();
  };
  const sent = () => (fs.existsSync(f("sent")) ? fs.readFileSync(f("sent"), "utf8").trim().split("\n") : []);
  return { f, env, run, sent, status, saved: () => JSON.parse(fs.readFileSync(f("status.json"), "utf8")) };
}

test("the first run only notes the boot", async (t) => {
  const x = setup(t, { after: "any" });
  x.status({});
  await x.run(2500);
  assert.deepEqual(x.sent(), []);
  assert.equal(x.saved().bootId, "boot-1");
});

test("a reboot sends one, after the kiosk page has loaded, by default", async (t) => {
  const x = setup(t);
  x.status({ bootId: "boot-0" });
  await x.run(2500, async (s) => {
    await sleep(1500);
    assert.deepEqual(x.sent(), [], "not before the page has loaded");
    await fetch(`${s.base}/page-loaded?reason=start`);
  });
  assert.equal(x.sent().length, 1);
  assert.match(x.sent()[0], /^Subject: Pi-Weather rebooted \d+:\d\d\s[AP]M$/);
});

test("a reboot without a page still sends one", async (t) => {
  const x = setup(t);
  x.status({ bootId: "boot-0" });
  await x.run(5000);
  assert.equal(x.sent().length, 1);
});

test("an app restart sends one only when chosen, at most one in 30 minutes", async (t) => {
  const x = setup(t, { after: "reboot" });
  x.status({ bootId: "boot-1" });
  await x.run(2500);
  assert.deepEqual(x.sent(), []);
  fs.writeFileSync(x.f("shots.json"), JSON.stringify({ every: 6, inReport: false, after: "any" }));
  await x.run(2500);
  const log = await x.run(2500);
  assert.equal(x.sent().length, 1);
  assert.match(x.sent()[0], /^Subject: Pi-Weather app restarted /);
  assert.match(log, /less than 30 minutes ago/);
  fs.writeFileSync(x.f("boot"), "boot-2\n");
  await x.run(5000);
  assert.equal(x.sent().length, 2, "a reboot is not held back");
});

test("nothing when screenshots are off, restart is off, or the screen is off", async (t) => {
  const p = (n) => String(n).padStart(2, "0");
  const h = new Date().getHours();
  const night = { mode: "schedule", offTime: `${p((h + 23) % 24)}:00`, onTime: `${p((h + 2) % 24)}:00` };
  for (const o of [{ every: 0 }, { after: "off" }, { screen: night }]) {
    const x = setup(t, o);
    x.status({ bootId: "boot-0" });
    await x.run(5000); // eslint-disable-line no-await-in-loop
    assert.deepEqual(x.sent(), [], JSON.stringify(o));
    assert.equal(x.saved().bootId, "boot-1");
  }
});

test("a crash before the email does not lose the reboot", async (t) => {
  const x = setup(t);
  x.status({ bootId: "boot-0" });
  await x.run(300);
  assert.deepEqual(x.sent(), []);
  await x.run(5000);
  assert.equal(x.sent().length, 1);
});

test("a failed send stays waiting", async (t) => {
  const x = setup(t);
  fs.writeFileSync(x.f("down"), "");
  x.status({ bootId: "boot-0" });
  const log = await x.run(5000);
  assert.match(log, /trying again in 5 minutes/);
  assert.equal(x.saved().bootId, "boot-0");
});

// 3.31.2: before it, a picture taken while the screen was waking up was sent black
test("a black picture is taken again until the screen is awake", async (t) => {
  const x = setup(t);
  // black the first time, then normal
  fs.writeFileSync(x.f("scrot"), `#!/bin/sh\necho x >> ${x.f("tries")}\n[ $(wc -l < ${x.f("tries")}) -lt 2 ] && n=10355 || n=110000\nhead -c $n /dev/zero > "$4"\n`);
  x.status({ bootId: "boot-0" });
  const log = await x.run(6000);
  assert.equal(x.sent().length, 1);
  assert.match(log, /looks blank \(10 KB\); trying again/);
  assert.match(log, /after the reboot sent \(107 KB\)/);
});

test("with the screen really off, the black picture is sent after 3 tries", async (t) => {
  const x = setup(t);
  fs.writeFileSync(x.f("scrot"), `#!/bin/sh\necho x >> ${x.f("tries")}\nhead -c 10355 /dev/zero > "$4"\n`);
  x.status({ bootId: "boot-0" });
  const log = await x.run(6000);
  assert.equal(x.sent().length, 1);
  assert.equal(fs.readFileSync(x.f("tries"), "utf8").trim().split("\n").length, 3);
  assert.match(log, /after the reboot sent \(10 KB\)/);
});

test("one email covers a restart and a due hour close to it", (t) => {
  const x = setup(t);
  process.env.SCREEN_SETTINGS_FILE = x.f("screen.json");
  fs.writeFileSync(x.f("screen.json"), "{}"); // 6 AM to 11 PM
  const { coveredSlot } = require("../server/screenshots")._test; // eslint-disable-line global-require
  const at = (h, m) => coveredSlot(new Date(2026, 11, 18, h, m), 6);
  assert.equal(at(17, 58), "2026-12-18 18");
  assert.equal(at(17, 49), null);
  assert.equal(at(18, 4), "2026-12-18 18");
  assert.equal(at(18, 20), null);
  assert.equal(at(15, 0), null);
  assert.equal(at(16, 58), null);
});
