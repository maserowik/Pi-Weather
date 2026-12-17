/**
 * Sends one email with sendmail (msmtp on the Pi), optionally with attachments.
 * Used by the daily health email and the screenshot emails.
 *
 * - Recipients: the saved list (up to 5), each address checked on its own.
 * - Plain text only, or multipart/mixed with base64 attachments.
 * - Needs /etc/msmtprc readable by the weather user (see the README).
 */
const crypto = require("crypto");
const { spawn } = require("child_process");
const mailSettings = require("./mailSettings");

function base64Lines(buf) {
  return buf.toString("base64").replace(/.{1,76}/g, "$&\n");
}

function buildMessage(toList, subject, text, attachments) {
  const head = `To: ${mailSettings.formatList(toList)}\nSubject: ${subject}\nMIME-Version: 1.0\n`;
  if (!attachments || !attachments.length) {
    return `${head}Content-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n\n${text}`;
  }
  const b = `pi-weather-${crypto.randomBytes(12).toString("hex")}`;
  let msg =
    `${head}Content-Type: multipart/mixed; boundary="${b}"\n\n` +
    `--${b}\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n\n${text}\n`;
  attachments.forEach((a) => {
    const name = String(a.filename).replace(/[^A-Za-z0-9._-]/g, "_");
    msg +=
      `--${b}\nContent-Type: ${a.contentType}; name="${name}"\n` +
      `Content-Disposition: attachment; filename="${name}"\n` +
      `Content-Transfer-Encoding: base64\n\n${base64Lines(a.data)}`;
  });
  return `${msg}--${b}--\n`;
}

/**
 * @param {string} to "a@x.com, b@y.net"
 * @param {string} subject
 * @param {string} text
 * @param {Array<{filename: string, contentType: string, data: Buffer}>} [attachments]
 * @returns {Promise<{ok: boolean, error: string|null}>}
 */
function send(to, subject, text, attachments) {
  return new Promise((resolve) => {
    const list = mailSettings.parseList(to);
    if (!list) return resolve({ ok: false, error: "no valid email address" });
    const es = mailSettings.emailStatus();
    if (!es.ready) return resolve({ ok: false, error: es.reason });
    const msg = buildMessage(list, subject, text, attachments);
    let err = "";
    let done = false;
    const p = spawn(mailSettings.SENDMAIL, ["-t"], { stdio: ["pipe", "ignore", "pipe"] });
    const timer = setTimeout(() => {
      p.kill();
      finish({ ok: false, error: "sendmail took over 60 s" });
    }, 60000);
    function finish(r) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    }
    p.stderr.on("data", (d) => {
      err += d;
    });
    p.on("error", (e) => finish({ ok: false, error: e.message }));
    p.on("close", (code) =>
      finish(
        code === 0
          ? { ok: true, error: null }
          : { ok: false, error: (err.trim().split("\n").pop() || `exit ${code}`).slice(0, 200) }
      )
    );
    p.stdin.on("error", () => null);
    p.stdin.end(msg);
  });
}

module.exports = { send, buildMessage };
