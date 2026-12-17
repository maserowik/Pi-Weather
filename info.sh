#!/bin/bash
# The info screen (ⓘ) as text: the same data, read from the weather app.
# Usage: ~/pi-weather-station/info.sh
data=$(curl -sf --max-time 10 localhost:8080/system) || {
  echo "Could not read http://localhost:8080/system - is the app running? Check: systemctl is-active pi-weather"
  exit 1
}
echo "$data" | python3 -c '
import json, sys
from datetime import datetime
d = json.load(sys.stdin)
MB, GB = 1024 * 1024, 1024 ** 3
m, k, t, w, b = d["memory"], d["disk"], d["throttled"], d["network"]["wifi"], d["weatherBudget"]
u = d["uptimeSec"]
print("Name        %s" % d["hostname"])
print("Up          %d h %d m" % (u // 3600, u % 3600 // 60))
print("CPU         %s | load %s" % (" ".join("%d%%" % c for c in d["cpu"]), " ".join(str(x) for x in d["load"])))
print("Temp        %s C" % d["tempC"])
print("Throttling  %s" % ((t.get("raw", "?") + " " + (", ".join(t.get("flags", [])) or "OK")) if t["available"] else "not available"))
print("RAM         %d / %d MB" % ((m["memTotal"] - m["memAvailable"]) / MB, m["memTotal"] / MB))
print("Swap        %d / %d MB" % ((m["swapTotal"] - m["swapFree"]) / MB, m["swapTotal"] / MB))
print("Disk        %.1f / %.1f GB" % (k["used"] / GB, k["total"] / GB))
print("IP          %s" % " ".join(a["address"] for a in d["network"]["addresses"]))
print("Wi-Fi       %s | %s dBm" % (w["ssid"], w["signal"]))
print("Weather API hour %s/%s, today %s/%s, NWS alerts %s" % (b["hour"], b["hourLimit"], b["day"], b["dayLimit"], b["alerts"]))
aq = d.get("airQuality")
r = (aq or {}).get("reading")
print("Air quality %s" % ("no AirNow key (Settings)" if not aq else ("AQI %s %s | %s | %s | %s" % (r["aqi"], r["category"], r["pollutant"], r["site"], r["observed"]) if r else "checking / " + str(aq.get("error")))))
s, a = d["updates"]["system"] or {}, d["updates"]["app"]
print("Pi updates  %s waiting (%s security)%s%s" % (s.get("waiting", "checking"), s.get("security", "?"),
      (" | last check failed: " + s["error"]) if s.get("error") else "",
      (" | next count " + s["nextCount"]) if s.get("nextCount") else ""))
print("App         running v%s, GitHub v%s, behind %s" % (a["running"], a["latest"], a["behind"]))
e = d.get("email") or {}
l, t = e.get("last"), e.get("today")
print("Email       %s%s%s" % ("active" if e.get("ready") else "not ready: %s" % e.get("reason"),
      (" | today %s sent, %s failed" % (t["ok"], t["failed"])) if t else "",
      (" | last %s %s" % (datetime.fromisoformat(l["at"].replace("Z", "+00:00")).astimezone().strftime("%b %d %I:%M %p"), "OK" if l["ok"] else "FAILED: " + str(l["error"]))) if l else ""))
for x in d["users"]: print("Logged in   %s %s since %s from %s" % (x["user"], x["terminal"], x["since"], x["from"]))
'
