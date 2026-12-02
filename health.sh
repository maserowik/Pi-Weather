#!/bin/bash
# Quick health check: uptime, memory, power, temperature, crashes,
# the weather-call limit and the biggest programs (RAM and swap).
# Healthy: throttled=0x0, NRestarts=0, OOM kills: 0, budget reached: 0,
# WebKitWebProces (the kiosk page) about 150 MB RAM + swap after a start.
# Usage: ~/pi-weather-station/health.sh
date
uptime
free -m
vcgencmd get_throttled
vcgencmd measure_temp
systemctl show pi-weather -p NRestarts
echo "OOM kills: $(journalctl -k -b | grep -ci 'out of memory\|oom')"
echo "budget reached (24 h): $(journalctl -u pi-weather --since '24 hours ago' | grep -c 'budget reached')"
for p in $(ps -eo pid --sort=-rss | sed -n 2,7p); do
  [ -r /proc/$p/status ] || continue
  awk '/^Name/{n=$2} /^VmRSS/{r=$2} /^VmSwap/{s=$2} END{printf "%5d MB RAM %5d MB swap  %s\n", r/1024, s/1024, n}' /proc/$p/status
done
