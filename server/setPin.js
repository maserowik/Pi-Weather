#!/usr/bin/env node
/**
 * Set, change or remove the settings PIN. Run on the Pi over SSH:
 *
 *   node server/setPin.js           set or change the 4-digit PIN (asked twice, hidden)
 *   node server/setPin.js --remove  remove the PIN (settings open without one)
 *
 * No server restart is needed; the change applies to the next unlock.
 */
const fs = require("fs");
const path = require("path");
const { writePin } = require("./settingsAuth");

const AUTH_FILE = path.join(__dirname, "../settings-auth.json");

if (process.argv.includes("--remove")) {
  if (fs.existsSync(AUTH_FILE)) {
    fs.unlinkSync(AUTH_FILE);
    console.log("PIN removed. Settings now open without a PIN.");
  } else {
    console.log("No PIN was set.");
  }
  process.exit(0);
}

function askHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    let input = "";
    const onData = (buf) => {
      for (const ch of buf.toString("utf8")) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stdout.write("\n");
          return resolve(input);
        }
        if (ch === "\u0003") {
          process.stdout.write("\n");
          process.exit(1);
        }
        if (ch === "\u007f" || ch === "\b") {
          if (input.length) {
            input = input.slice(0, -1);
            process.stdout.write("\b \b");
          }
        } else {
          input += ch;
          process.stdout.write("*");
        }
      }
    };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

(async () => {
  if (!process.stdin.isTTY) {
    console.log("Run this in an interactive terminal (SSH), not from a script.");
    process.exit(1);
  }
  const first = await askHidden("New 4-digit PIN: ");
  if (!/^\d{4}$/.test(first)) {
    console.log("The PIN must be exactly 4 digits. Nothing was changed.");
    process.exit(1);
  }
  const second = await askHidden("Repeat the PIN:  ");
  if (first !== second) {
    console.log("The two PINs did not match. Nothing was changed.");
    process.exit(1);
  }
  writePin(first);
  console.log("PIN saved. The settings button now asks for it.");
})();
