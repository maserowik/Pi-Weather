# Pi Weather Station — Kiosk Edition

A stand-alone weather kiosk for a Raspberry Pi Zero 2 W with a 7" 1024×600 HDMI touchscreen. Shows a live radar map, current conditions, four toggle charts, NWS alerts with full text, today at a glance, sun and moon, and a system information screen. Weather is fetched once on the Pi and shared with every screen, keeping usage inside the Tomorrow.io free plan. Settings are protected by a PIN, and the weather, place-name and air-quality API keys never leave the Pi (the Mapbox map token is the one exception, see [Security](#security)). Based on [elewin/pi-weather-station](https://github.com/elewin/pi-weather-station) (MIT).

---

## Table of Contents

1. [Purpose](#purpose)
2. [Scope](#scope)
3. [Prerequisites](#prerequisites)
4. [Installation](#installation)
5. [Verify Installation](#verify-installation)
6. [Configuration](#configuration)
7. [Usage](#usage)
8. [Everyday Commands](#everyday-commands)
9. [Features](#features)
10. [Weather Call Budget](#weather-call-budget)
11. [Security](#security)
12. [Updating](#updating)
13. [Building the Page from Source](#building-the-page-from-source)
14. [Troubleshooting](#troubleshooting)
15. [Support](#support)
16. [Credits](#credits)
17. [Revision Control](#revision-control)
18. [License](#license)

---

## Purpose

This project turns a Raspberry Pi and a small touchscreen into an always-on home weather display. It is designed to:

- Show current conditions, forecasts and radar at a glance from across the room
- Stay within the Tomorrow.io free plan, no matter how many screens are open
- Alert the household to National Weather Service warnings, with the full alert text one tap away
- Run unattended for long periods on low-cost, low-memory hardware
- Keep API keys and settings private on the Pi

---

## Scope

This guide covers installation and use on:

- **Raspberry Pi Zero 2 W** (512 MB) with a **7" HDMI touchscreen, 1024×600** (tested with Waveshare)
- **Raspberry Pi OS Lite 64-bit** (Debian 13 "Trixie")
- Any browser on the same home network, for viewing from a PC, phone or tablet

> **Note:** Larger Raspberry Pi models and other screen sizes also work, but the layout is tuned for 1024×600.

> **Note:** NWS alerts cover the United States only. Everything else works worldwide.

---

## Prerequisites

### Hardware
- Raspberry Pi Zero 2 W (or newer) and a reliable 5 V power supply
- 7" HDMI touchscreen, 1024×600, with USB touch
- microSD card, 16 GB or larger
- Wi-Fi network access

### Software Requirements
- **Raspberry Pi OS Lite 64-bit** (Trixie) — no desktop needed
- **Node.js 26** — installed in [Step 3](#step-3--install-nodejs-and-git)
- A computer with an SSH client (PuTTY, Windows Terminal, or any Linux/macOS terminal)

### API Keys
| Service | Required | Used for | Plan |
|---|---|---|---|
| [Tomorrow.io](https://www.tomorrow.io/) | Yes | Current conditions, hourly and daily forecasts | Free: 25 calls/hour, 500/day |
| [Mapbox](https://www.mapbox.com/) | Yes | Map tiles | Free tier |
| [LocationIQ](https://locationiq.com/) | No | Place name shown above the current conditions | Free tier |
| [AirNow](https://docs.airnowapi.org/account/request/) (U.S. EPA) | No | Air Quality Index badge (AQI) | Free: 500 requests/hour (the app uses 1) |

No key is needed for radar ([RainViewer](https://www.rainviewer.com/)), alerts ([api.weather.gov](https://www.weather.gov/documentation/services-web-api)) or sunrise/sunset ([Sunrise-Sunset](https://sunrise-sunset.org/)).

---

## Installation

### Step 1 — Prepare Raspberry Pi OS
1. Write **Raspberry Pi OS Lite (64-bit)** to the microSD card with Raspberry Pi Imager
2. In the Imager's settings, set the hostname (e.g. `pi-weather`), create the user `weather`, enter your Wi-Fi details and enable SSH
3. Boot the Pi and connect over SSH:
```bash
ssh weather@pi-weather
```

> **Note:** This guide uses the user name `weather` throughout. If you choose another name, change the paths in Steps 7 and 8 to match.

### Step 2 — Console Auto-Login
Boot to the text console and log in automatically, so the kiosk can start by itself:
```bash
sudo raspi-config nonint do_boot_behaviour B2
```

> **Important:** Choose the **console** auto-login (B2), not the desktop. The kiosk starts its own lightweight display in Step 8.

### Step 3 — Install Node.js and Git
```bash
curl -fsSL https://deb.nodesource.com/setup_26.x | sudo -E bash -
sudo apt install -y nodejs git
node --version
```

### Step 4 — Repository Access (SSH)
The repository is public, so it can be cloned without a key. An SSH key is recommended so the Pi can pull updates securely.

#### Generate an SSH Key
```bash
ssh-keygen -t ed25519 -C "pi-weather" -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```
Copy the full output line.

#### Register the SSH Key in GitHub
1. Open the repository on GitHub and go to **Settings -> Deploy keys -> Add deploy key**
2. Enter a title (e.g. `pi-weather`) and paste the public key
3. Leave **Allow write access** unticked if the Pi only needs to pull updates
4. Click **Add key**

Test the connection:
```bash
ssh -T -o StrictHostKeyChecking=accept-new git@github.com
```
Expected: `Hi maserowik/Pi-Weather! You've successfully authenticated, but GitHub does not provide shell access.`

> **Note:** A deploy key gives the Pi access to this one repository only. A key added to your account's SSH keys instead gives access to all of your repositories.

### Step 5 — Clone the Repository
```bash
cd ~
git clone git@github.com:maserowik/Pi-Weather.git pi-weather-station
cd pi-weather-station
```
Without an SSH key, use `https://github.com/maserowik/Pi-Weather.git` instead.

### Step 6 — Install Dependencies
```bash
cd ~/pi-weather-station
npm ci --omit=dev
```
`npm ci` installs exactly the tested versions listed in `package-lock.json`.

> **Note:** The built page (`client/dist`) is included in the repository. There is no need to build it on the Pi.

### Step 7 — Run as a Service
Create `/etc/systemd/system/pi-weather.service`:
```ini
[Unit]
Description=Pi Weather Station
After=network-online.target
Wants=network-online.target

[Service]
User=weather
WorkingDirectory=/home/weather/pi-weather-station
ExecStart=/usr/bin/node /home/weather/pi-weather-station/server/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```
Enable and start it:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now pi-weather
```
`RestartSec=5` waits 5 seconds before a restart, so a fault cannot cause a rapid restart loop. To add it to an install from before version 3.30.0:
```bash
grep -q '^RestartSec=' /etc/systemd/system/pi-weather.service || sudo sed -i.bak '/^Restart=always/a RestartSec=5' /etc/systemd/system/pi-weather.service
sudo systemctl daemon-reload
systemctl show pi-weather -p RestartUSec
```
Expected: `RestartUSec=5s`.

### Step 8 — Kiosk Display
Install a minimal display, window manager and browser:
```bash
sudo apt install -y xserver-xorg xinit openbox surf x11-xserver-utils
echo "exec openbox-session" > ~/.xinitrc
mkdir -p ~/.config/openbox
```
Create `~/.config/openbox/autostart`:
```bash
xset -dpms
xset s off
xset s noblank
sleep 10
while true; do surf -F http://localhost:8080; sleep 5; done &
```
The loop starts surf again 5 seconds after it closes, for any reason.

Restart the browser fully every night at 3:02 AM, which hands back memory a page reload can't (`crontab -e`, then add this line):
```bash
2 3 * * * pkill -x surf
```
The screen sleeps at night by itself (11 PM to 6 AM unless changed in Settings → **SCREEN**, see [Screen Settings](#screen-settings)). Since version 3.29.0 the app does this; no crontab lines are needed. If an older install has the two `xset` lines in its crontab, remove them (keep the 3:02 AM line and any `MAILTO=`), so the screen is not switched from two places:
```bash
crontab -l > ~/crontab.backup && grep -v 'xset' ~/crontab.backup | crontab - && crontab -l
```
`crontab ~/crontab.backup` puts the old one back.
Add to the end of `~/.bashrc`, so the display starts on the screen's console only:
```bash
if [ -z "$DISPLAY" ] && [ "$(tty)" = "/dev/tty1" ]; then
  startx -- -nocursor
fi
```

> **Warning:** Do not use `unclutter` to hide the mouse cursor. On the Pi Zero 2 W it caused a busy loop (about 60% CPU). `startx -- -nocursor` hides the cursor without it.

### Step 9 — Performance and Network Tuning
Raise swappiness, which makes the touchscreen much more responsive after the kiosk has been idle:
```bash
echo "vm.swappiness=180" | sudo tee /etc/sysctl.d/99-swappiness.conf
sudo sysctl --system
```
Double the compressed swap (zram), from 1× to 2× RAM, for headroom on a 512 MB Pi. It is compressed memory, not swap on the SD card:
```bash
sudo mkdir -p /etc/rpi/swap.conf.d
printf '[Zram]\nRamMultiplier=2\n' | sudo tee /etc/rpi/swap.conf.d/90-zram-size.conf
```
Turn off Wi-Fi power saving, so the Pi stays reachable over SSH and VNC:
```bash
printf '[connection]\nwifi.powersave = 2\n' | sudo tee /etc/NetworkManager/conf.d/wifi-powersave-off.conf
```
Let the daily apt timer refresh the package list, so the info screen's update count stays current. This only downloads the list; it never installs anything:
```bash
echo 'APT::Periodic::Update-Package-Lists "1";' | sudo tee /etc/apt/apt.conf.d/20refresh-lists
```
Reboot:
```bash
sudo reboot
```

---

## Verify Installation

### Service Check
```bash
systemctl is-active pi-weather
journalctl -u pi-weather -b | grep started
```
Expected: `active`, then `pi-weather-station v3.34.0 has started on port 8080`.

### Page Check
```bash
curl -s -o /dev/null -w "page %{http_code}\n" http://localhost:8080/
```
Expected: `page 200`. From another computer, open `http://pi-weather:8080`.

### Network Check
```bash
iw wlan0 get power_save
```
Expected: `Power save: off`. From another computer, `ping pi-weather` should get replies.

### Memory Check
```bash
swapon --show
free -m
```
Expected: `/dev/zram0` about `830M` in size (after Step 9 and a reboot), and a few dozen MB or more under `available`.

---

## Configuration

### API Keys and Home Location
On first start the settings page opens by itself. Enter the keys and your home latitude and longitude, then tap **SAVE**. They are stored in `settings.json` on the Pi:

| Parameter | Description |
|---|---|
| `weatherApiKey` | Tomorrow.io API key (required) |
| `mapApiKey` | Mapbox access token (required) |
| `reverseGeoApiKey` | LocationIQ key (optional; without it, coordinates are shown instead of a place name; if a lookup fails, coordinates are shown and it tries again after 2 min, then every 10 min) |
| `airNowApiKey` | AirNow key (optional; Settings: AIR QUALITY API KEY. Without it, no AQI is shown) |
| `startingLat` | Home latitude, e.g. `33.4484`. Changing the home in Settings moves the map to it on Save; saving anything else leaves the map where it is |
| `startingLon` | Home longitude, e.g. `-112.0740` |

`settings.example.json` shows the format.

Each key field on the settings page names the site to get a free key from (e.g. "get a free key: tomorrow.io"). It is plain text, not a link: on the kiosk a link would open the site inside the kiosk browser, which has no address bar or back button. Open the site on a phone or PC.

### Settings PIN
Set a 4-digit PIN over SSH. It is asked twice and hidden while typing:
```bash
cd ~/pi-weather-station
node server/setPin.js
```
To remove the PIN:
```bash
node server/setPin.js --remove
```

> **Note:** Until a PIN is set, the settings page opens without one.

### Display Settings
On the settings page: temperature unit (°F/°C), wind unit (mph/m/s), rain unit (in/mm), 12/24-hour clock, **Radar overlay** (a slider from 0 to 100% in 5% steps, default 50%; the map radar and the legend change as you drag, and 0% hides the radar), **Alert & frost pulse** (next to it; how long a Severe or Extreme alert banner and the glance line's "frost risk" note pulse before they stay solid: Off, 30 sec, 1 min, 5 min, 15 min, 1 hour or Constant; default Constant), and Hide Mouse. These are stored in the browser, so each screen can have its own: set the kiosk's on the kiosk itself.

### Email and Updates Settings
Settings → **EMAIL & UPDATES** (a button at the bottom of the settings page, behind the same PIN) opens a second page:

- **Email addresses:** up to 5, separated by commas (e.g. `you@example.com, other@example.net`); every one gets both the daily health email and the Pi's update emails. Each address is checked on its own; spaces and repeats are tidied up when saved
- **Daily health email:** Off or On, and the time in half-hour steps (see [Daily Health Email](#daily-health-email))
- **Pi update email:** Off, When installed, or Every run (each 5 AM run, even when there is nothing to install)
- **Automatic Pi updates (5 AM)** and **Reboot after an update that needs it:** On or Off
- **Problem emails:** On or Off (see [Problem Emails](#problem-emails))
- **Weekly summary:** Off or a day of the week, at the daily report's time (see [Weekly Summary](#weekly-summary)); **Weekly test** sends it now
- **Send test email** and **Save**; above them, whether sending is ready and when the last daily report went out (or why the last try failed)

These are stored on the Pi, not in the browser: the address and time in `mail-settings.json` (private, git-ignored), the update settings in the Pi's own apt files, changed through a small root helper. Both need the one-time setup in [Automatic Pi Updates](#automatic-pi-updates), step 6. Until then the update choices are shown read-only and the test button is off, with the reason on the page.

### Screen Settings
Settings → **SCREEN** (next to SCREENSHOTS, behind the same PIN):

- **Kiosk screen:** Schedule, or Always on
- **Screen off at** and **Screen on at:** half-hour steps; may cross midnight (default 11:00 PM and 6:00 AM)
- **Turn off now** and **Turn on now:** until the next switch time; the schedule then takes over again
- Below: when the screen is off, and whether it is on or off now and why (or the reason it could not be switched)

The app switches the screen itself with the same commands the crontab used (`xset +dpms; xset dpms 0 0 120; xset dpms force off` at night: a tap wakes it, dark again 2 minutes after the last touch; `xset dpms force on; xset -dpms` in the morning), as the weather user on display `:0`; no sudo. It checks once a minute but only acts at the switch times, so a tap at night is not undone; if the app starts inside the off hours (e.g. after a reboot at night), it turns the screen off then. Scheduled screenshots follow these hours. Stored on the Pi in `screen-settings.json` (private, git-ignored). Log: `journalctl -u pi-weather --no-pager | grep "\[screen-power\]"`

### Screenshot Settings
Settings → **SCREENSHOTS** (next to EMAIL & UPDATES, behind the same PIN):

- **Email a screenshot of the kiosk screen every:** Off, 1, 2, 3, 4, 6, 8 or 12 hours. The page lists the times: fixed times of day, without the hours the screen is off (Settings → SCREEN), e.g. with the screen on 6 AM to 11 PM, every 3 hours: 6 AM, 9 AM, noon, 3 PM, 6 PM, 9 PM
- **Also send one after a restart:** Off, Pi reboot (default), or Pi reboot or app restart
- **Add the latest screenshot to the daily health email:** On or Off
- **Take & send now** and **Save**; above them, where it is sent (the addresses from EMAIL & UPDATES) and when the last screenshot was taken and sent

Stored on the Pi in `screenshot-settings.json` (private, git-ignored). See [Scheduled Screenshots](#scheduled-screenshots).

---

## Usage

### Kiosk Screen Layout
- **Left:** radar map, with the NWS alert banner across the top and a compact radar legend at the bottom right (a **Rain** bar and a **Snow** bar, light … extreme; it follows the Radar overlay setting, and taps pass through it to the map)
- **Right, top to bottom, each in a square frame, on a sky-coloured background** (dawn, day, dusk, night, or grey when cloudy or wet; see [Sky Background](#sky-background)): date and time with seconds (smaller, e.g. "2:49:23 PM" with the :23 small; read from the Pi's clock, which keeps itself right over the internet) with the sun arc, daylight gained or lost, and moon phase; place name (with ⚠ and the age when the weather is over 15 minutes old; see [Stale Data Warning](#stale-data-warning)) and current conditions (big bold temperature coloured by how hot it is, see [Temperature Colour](#temperature-colour), with a small ↑ or ↓ and the change under it when it has risen or fallen 1° or more in the last hour, e.g. "62°" over "↓3°" (averages of the readings about an hour ago and of the last 10 minutes, so one odd reading cannot swing it); labelled rain, clouds, wind and humidity, with an arrow showing which way the wind blows and where it comes from, e.g. "SW wind"; feels-like only when it is 3°F or more away from the temperature, UV and AQI); today at a glance; three charts (solid orange main line with a soft fill under it, dashed blue second line)
- **Earthquakes on the map:** a ring for each M2.5+ earthquake of the past day (up to 20, nearest home first), sized by magnitude, with the magnitude beside it; see [Earthquakes](#earthquakes)
- **On other screens (a PC or laptop browser):** the side panel keeps the kiosk's shape at any window size: it is scaled as a whole to the window height, but at most a third of the width (and at least 75%). When the width limits it, the space under the panel is left plain, so the charts are never stretched; the map takes the rest. It follows window resizing and browser zoom. The page works down to 600 px wide (narrower windows are cut off on the right). On the 1024 × 600 kiosk screen nothing changes
- **Bottom buttons, left to right:** return home · show/hide pin (a small pin, 11 × 18 px, so it covers little of the radar) · play/stop radar animation · dark/light mode · system info (ⓘ) · settings (gear)

### Touch Controls
| Action | Result |
|---|---|
| Tap a chart | Switch all charts between 24 hours and 5 days |
| Tap the map | "Show weather here?" — tap ✓ to move the pin there, ✕ to cancel |
| Tap the alert banner | Read the full alert; ‹ › for more alerts, ▲ ▼ to scroll |
| Tap ⓘ | System information |
| Tap the gear | Settings (PIN keypad first, if a PIN is set) |

### Viewing From Another Computer
Open `http://pi-weather:8080` in any browser on the home network. The system information page is at `http://pi-weather:8080/status`.

> **Note:** Every screen is served from the Pi's weather cache. Opening more screens does not use more Tomorrow.io calls, except when a screen moves the pin to another place.

---

## Everyday Commands

Run these on the Pi over SSH unless marked **PC**. Replace `192.168.77.227` with your Pi's address (or use `pi-weather`).

### Quick Health Check
The everyday check: uptime, memory, power, temperature, crashes, the weather-call limit, and the biggest programs with their RAM and swap. Run the script:
```bash
~/pi-weather-station/health.sh
```
or the same thing as one line:
```bash
date; uptime; free -m; vcgencmd get_throttled; vcgencmd measure_temp; systemctl show pi-weather -p NRestarts; echo "OOM kills: $(journalctl -k -b | grep -ci 'out of memory\|oom')"; echo "budget reached (24 h): $(journalctl -u pi-weather --since '24 hours ago' | grep -c 'budget reached')"; for p in $(ps -eo pid --sort=-rss | sed -n 2,7p); do [ -r /proc/$p/status ] || continue; awk '/^Name/{n=$2} /^VmRSS/{r=$2} /^VmSwap/{s=$2} END{printf "%5d MB RAM %5d MB swap  %s\n", r/1024, s/1024, n}' /proc/$p/status; done
```
What a healthy result looks like:
- `throttled=0x0`, `NRestarts=0`, `OOM kills: 0` and `budget reached (24 h): 0`
- `up` counts from the last time you rebooted; an earlier start time you don't recognize means the Pi crashed or lost power
- **WebKitWebProces** (the kiosk page), RAM plus swap, about 150 MB after a start or the nightly reload

The counts start over at every reboot, because the Pi keeps its log in memory.

### Info Screen as Text
The info screen (ⓘ) printed in the terminal, from the same data: name, uptime, CPU, temperature, throttling, RAM, swap, disk, IP, Wi-Fi, weather calls, updates, email (active, sent and failed today, last send) and who is logged in:
```bash
~/pi-weather-station/info.sh
```
If the app is not running it says so. For every field as raw data: `curl -s localhost:8080/system | python3 -m json.tool`

### Screenshot of the Kiosk Screen
Install once:
```bash
sudo apt install -y scrot
```
Take a screenshot of what the touchscreen shows:
```bash
DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority scrot -o /tmp/kiosk.png && ls -l /tmp/kiosk.png
```
A normal screenshot is a few hundred KB. A file of only a few KB is a blank screen, usually because the page was still loading.

Or by email, from any browser: Settings → **SCREENSHOTS** → **Take & send now** (see [Scheduled Screenshots](#scheduled-screenshots)).

**PC (Windows PowerShell)** — copy it to Downloads and open it:
```powershell
scp weather@192.168.77.227:/tmp/kiosk.png $HOME\Downloads\kiosk.png
start $HOME\Downloads\kiosk.png
```

### Did the Pi Reboot?
```bash
uptime
who -b
journalctl -u pi-weather -b | grep started
```
`uptime` shows how long since the last start, `who -b` the time it started, and the journal line the app version that started.

### Crash and Out-of-Memory Check
```bash
journalctl -b -k --no-pager | grep -iE "out of memory|oom-kill|killed process" || echo "no OOM kills"
journalctl -u pi-weather -b --no-pager | grep -iE "error|exited|failed" || echo "no app errors"
systemctl show pi-weather -p NRestarts
```
Expected: `no OOM kills`, `no app errors` and `NRestarts=0`. These cover the time since the last start only: the Pi's log is kept in memory and cleared by a reboot.

### Memory and Swap
```bash
free -m
swapon --show
zramctl
for p in $(pgrep -f WebKitWebProcess); do awk -v p=$p '/^VmRSS|^VmSwap/{s+=$2} END{printf "kiosk page %s: %d MB (RAM + swap)\n", p, s/1024}' /proc/$p/status; done
ps -eo pid,rss,comm --sort=-rss | head -8
```
The kiosk page (WebKitWebProcess) is normally about 140–150 MB right after a start or the nightly 3:02 AM browser restart. `zramctl` shows how well swap is compressed (DATA vs COMPR). Measured hourly over a day and a night (Dec 11–12, 2026) it settles at about 150–175 MB (RAM + swap) and does not keep growing; many page reloads in one day (e.g. while installing several updates) push it higher until the next browser restart. `kswapd0` high in `top` means memory is tight and the Pi is swapping. Swap is zram only (compressed in RAM with zstd, swappiness 180, nothing on the SD card); Dec 14: 277 MB stored in 43 MB of RAM. `top` can show kswapd0 at 80% for a moment; over a minute it was 5% of one core. Measure it: `a=$(awk '{print $14+$15}' /proc/59/stat); sleep 60; b=$(awk '{print $14+$15}' /proc/59/stat); echo "kswapd0: $(( (b-a)/60 ))%"` (59 is kswapd0's PID on this Pi; `pgrep kswapd0` shows it).

### Pi Health
```bash
vcgencmd measure_temp
vcgencmd get_throttled
uptime
iw wlan0 link | grep -E "SSID|signal"
df -h /
```
`get_throttled` should be `throttled=0x0`. Anything else means low power or overheating. The info screen (ⓘ) shows the same facts decoded into plain words.

- **Temperature:** the Pi Zero 2 W slows itself at 80 °C. Logged hourly Dec 12–14, 2026: 54–73 °C with a pulsing alert banner, never throttled. The banner was the bigger factor: about 70 °C in the afternoon with it, 48–49 °C at the same time of day without it (Dec 14). The room adds a few degrees (warm afternoons, cooler nights).
- **Load with a Severe or Extreme NWS alert:** the alert banner pulses, and with no graphics acceleration the browser redraws continuously, so the load sits at about 2 (instead of under 0.5) for as long as the alert lasts, screen on or off (a Freeze Watch/Warning, Dec 12–14, 2026). The frost risk note in the glance line did the same overnight Dec 14–15 (surf 85% CPU with the radar stopped). Settings → **Alert & frost pulse** (set on the kiosk itself) limits both to a short pulse, e.g. 30 sec, then they stay solid; the default, Constant, keeps them pulsing.
- **CPU speed mode:** `ondemand` (the Raspberry Pi default: 600 MHz idle, 1000 MHz when busy). Check: `cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor`. `performance` would only add heat; full speed is already used when busy.
- **Everything at once** (reads only):
```bash
uptime; vcgencmd measure_temp; vcgencmd measure_clock arm; vcgencmd get_throttled
free -m; df -h / | sed 1d; systemctl --failed --no-legend --no-pager
dmesg | grep -c "mmc1: Controller never released"
journalctl -u pi-weather --since "-10 min" --no-pager | grep "tick done" | tail -1
```

### Night-time apt Jobs

Debian's own `apt-daily` (downloads package lists) and `apt-daily-upgrade` (installs updates since Dec 16, 2026; see [Automatic Pi Updates](#automatic-pi-updates)) ran at random times in the day; on the Pi Zero they took up to an hour each (Dec 12, 2026: 8:45–9:44 AM; Dec 14: 6:28–7:40 AM), slowing the page and making the NWS alerts request time out. Both now run at night with the screen off, after the update count (3:30–6 AM, usually about 3:37):

- `apt-daily` 4:00–4:30 AM (Dec 13: 32 s; Dec 14: 16 min; Dec 16: 1 min)
- `apt-daily-upgrade` 5:00–5:20 AM (Dec 16: 5 min, before it installed anything)

Set up (run one block at a time):
```bash
sudo mkdir -p /etc/systemd/system/apt-daily.timer.d /etc/systemd/system/apt-daily-upgrade.timer.d
```
```bash
printf '[Timer]\nOnCalendar=\nOnCalendar=*-*-* 04:00\nRandomizedDelaySec=30m\n' | sudo tee /etc/systemd/system/apt-daily.timer.d/night.conf
```
```bash
printf '[Timer]\nOnCalendar=\nOnCalendar=*-*-* 05:00\nRandomizedDelaySec=20m\n' | sudo tee /etc/systemd/system/apt-daily-upgrade.timer.d/night.conf
```
```bash
sudo systemctl daemon-reload
```
```bash
sudo systemctl restart apt-daily.timer apt-daily-upgrade.timer
```
Check (both NEXT times at night):
```bash
systemctl list-timers 'apt-daily*' --no-pager | cat
journalctl -u apt-daily -u apt-daily-upgrade --since "-12 hours" --no-pager | grep -E "Starting|Finished"
```
Undo: `sudo systemctl revert apt-daily.timer apt-daily-upgrade.timer`

### Automatic Pi Updates

Since Dec 16, 2026 the Pi installs its own system updates with `unattended-upgrades`, in the 5:00–5:20 AM `apt-daily-upgrade` run (screen off). It reboots right away only when an update asks for it, and emails a report only when something was installed. Node.js (the NodeSource repository) is not included, so the weather service's Node never changes on its own.

**Updating Node.js by hand.** A new Node.js shows as 1 update waiting (`info.sh`, the info screen and the daily report), e.g. `nodejs/nodistro 26.15.1-1nodesource1 arm64 [upgradable from: 26.15.0-1nodesource1]` in:
```bash
apt list --upgradable 2>/dev/null | sed 1d
```
When it suits you (the weather app is down for a few seconds), install it, then restart the app so it runs on the new Node:
```bash
sudo apt install nodejs
```
```bash
sudo systemctl restart pi-weather
```
Check: the new version, and the app started with no errors:
```bash
node -v; journalctl -u pi-weather -n 5 --no-pager | grep -E "started|Error|error"
```
"Detected old npm client, removing..." during the install is NodeSource's own installer tidying up. Done on Dec 18, 2026: 26.15.0 to 26.15.1, the app started again in 2 seconds.

**1. Turn off 32-bit packages.** Raspberry Pi OS 64-bit lists every repository twice, 64-bit (arm64) and 32-bit (armhf), so apt loads two sets of package lists. Check that nothing 32-bit is installed (prints `armhf` and then `0`):
```bash
dpkg --print-foreign-architectures; dpkg -l | grep -c ':armhf'
```
```bash
sudo dpkg --remove-architecture armhf
```
```bash
sudo apt update
```
`apt-cache policy | grep -c armhf` should print `0`. Undo: `sudo dpkg --add-architecture armhf`, then `sudo apt update`.

**2. Install what is waiting, by hand, once** (read the list before answering Y):
```bash
sudo apt update
```
```bash
sudo apt full-upgrade
```
```bash
ls /var/run/reboot-required
```
If the file exists, reboot. Also compare `uname -r` with `dpkg -l 'linux-image*' | grep ^ii`: Raspberry Pi kernels do not always set the reboot flag.

**3. Install unattended-upgrades** (answer Yes):
```bash
sudo apt install -y unattended-upgrades apt-listchanges
```
```bash
sudo dpkg-reconfigure --priority=low unattended-upgrades
```
`cat /etc/apt/apt.conf.d/20auto-upgrades` should show both lines ending in `"1";`.

**4. Settings.** Debian's defaults only allow Debian and Debian-Security, which would leave out the Raspberry Pi kernel, firmware and Pi packages. Run `sudo -v` first and wait for the prompt, so the password prompt cannot swallow the block:
```bash
sudo tee /etc/apt/apt.conf.d/52unattended-upgrades-local << 'EOF'
Unattended-Upgrade::Origins-Pattern {
  "origin=Raspberry Pi Foundation,codename=${distro_codename},label=Raspberry Pi Foundation";
  "origin=Debian,codename=${distro_codename}-updates,label=Debian";
};
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "now";
Unattended-Upgrade::Automatic-Reboot-WithUsers "true";
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Mail "you@example.com";
Unattended-Upgrade::MailReport "on-change";
EOF
```
`WithUsers` is needed because the kiosk is always logged in on the screen. Check the allowed origins (a dry run; installs nothing):
```bash
sudo unattended-upgrade --dry-run -d 2>&1 | grep -A1 "Allowed origins"
```
The list must include `Raspberry Pi Foundation` and `trixie-updates`. On the Pi Zero the dry run keeps going for 15 minutes or more after printing this (state `D`, waiting on the SD card, with the browser using most of the memory); Ctrl+C does nothing while it waits. Leave it to finish on its own, and do not type ahead while it runs.

**5. Email reports** (optional; any mail account that allows SMTP, e.g. Gmail with an app password):
```bash
sudo apt install -y msmtp msmtp-mta bsd-mailx
```
`ls -l /usr/sbin/sendmail` should point to `../bin/msmtp`. Create `/etc/msmtprc` with `sudo nano /etc/msmtprc` (type the password only on the Pi, never in a script or chat):
```
defaults
auth on
tls on
tls_trust_file /etc/ssl/certs/ca-certificates.crt
syslog LOG_MAIL
aliases /etc/aliases
set_from_header on

account mail
host smtp.example.com
port 587
from you@example.com
user you@example.com
password YOUR_APP_PASSWORD

account default : mail
```
```bash
sudo chmod 600 /etc/msmtprc
```
```bash
sudo chown root:root /etc/msmtprc
```
Put your address in the update settings, then send a test:
```bash
sudo sed -i 's/you@example.com/YOUR_ADDRESS/' /etc/apt/apt.conf.d/52unattended-upgrades-local
```
```bash
echo "Test email from Pi-Weather" | sudo mail -s "Pi-Weather test" YOUR_ADDRESS
```
`sudo journalctl -t msmtp -n 10 --no-pager` should show `smtpstatus=250` and `exitcode=EX_OK`.

**Mail for local users (sudo, cron).** Once msmtp is the Pi's mailer, `sudo` emails `root` after a failed password and `cron` emails `weather` when a job prints something. Some providers refuse those as they are: Verizon (Yahoo mail servers) refused `To: root` (`554 6.6.0`) and `From: root` (`550 Mailbox unavailable`), measured Dec 17, 2026. The two lines in the `defaults` part of `/etc/msmtprc` above handle the sending side: `aliases` delivers mail for local names to you, and `set_from_header on` always writes your account address as the sender (the app's emails already use it, so they do not change). Then point sudo and cron at your address, one block at a time:
```bash
printf 'root: you@example.com\ndefault: you@example.com\n' | sudo tee /etc/aliases
```
```bash
printf 'Defaults mailto="you@example.com"\n' > /tmp/mailto.sudoers
```
```bash
sudo visudo -cf /tmp/mailto.sudoers
```
```bash
sudo install -m 440 -o root -g root /tmp/mailto.sudoers /etc/sudoers.d/mailto
```
```bash
sudo visudo -c
```
Add `MAILTO=` as the first line of the crontab (a backup is kept; `crontab ~/crontab.backup` restores it):
```bash
crontab -l > ~/crontab.backup && (echo 'MAILTO=you@example.com'; grep -v '^MAILTO=' ~/crontab.backup) | crontab - && crontab -l
```
Check: this makes sudo send its notice (it must end in `exitcode=EX_OK`, and the email arrives):
```bash
sudo -k; sudo -n true; sleep 5; journalctl -t msmtp -n 1 --no-pager -o short-iso | grep -o "recipients=[^ ]*\|smtpstatus=[0-9]*\|exitcode=[A-Z_]*"
```

**6. Let the weather app send email and change these settings** (for Settings → **EMAIL & UPDATES**, version 3.23.0 and later). From `~/pi-weather-station`, one block at a time.

Let the weather user read the mail settings (the app sends its daily report itself):
```bash
sudo chgrp weather /etc/msmtprc
```
```bash
sudo chmod 640 /etc/msmtprc
```
Install the update helper as a root-owned copy (install it again if a later version changes `scripts/pi-weather-updates`):
```bash
sudo install -m 755 -o root -g root scripts/pi-weather-updates /usr/local/sbin/pi-weather-updates
```
Let the weather user run only that script without a password:
```bash
sudo install -m 440 -o root -g root scripts/pi-weather-updates.sudoers /etc/sudoers.d/pi-weather-updates
```
```bash
sudo visudo -c
```
Check: it must print `ok` (`sudo -k` first, so a password typed a moment ago does not count):
```bash
sudo -k; sudo -n /usr/local/sbin/pi-weather-updates check
```
The helper accepts only on/off, the three email choices and up to 5 checked addresses, and writes only `20auto-upgrades` and `52unattended-upgrades-local`; the Raspberry Pi and trixie-updates origins are always kept. Saving on the page rewrites `52unattended-upgrades-local`, so changes made there by hand are replaced. Everything else still asks for the password. Undo: `sudo rm /etc/sudoers.d/pi-weather-updates /usr/local/sbin/pi-weather-updates`, then `sudo chgrp root /etc/msmtprc` and `sudo chmod 600 /etc/msmtprc`.

Check the morning run:
```bash
journalctl -u apt-daily-upgrade --since today --no-pager | grep -E "Starting|Finished"
sudo tail -5 /var/log/unattended-upgrades/unattended-upgrades.log
```
Undo: `sudo apt remove unattended-upgrades` (the night-time timers stay).

### Kiosk Display
Reload the kiosk page (picks up a new page after `git pull`):
```bash
pkill -HUP surf
```
Restart the kiosk browser fully (frees all of its memory; the autostart loop opens it again within about 15 seconds):
```bash
pkill -x surf
```
Easiest: Settings → **SCREEN** → **Turn off now** / **Turn on now**. From the command line, screen off now, the same as at night (a tap wakes it; dark again 2 minutes after the last touch):
```bash
DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority sh -c 'xset +dpms; xset dpms 0 0 120; xset dpms force off'
```
Screen on and staying on, the same as in the morning:
```bash
DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority sh -c 'xset dpms force on; xset -dpms'
DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority xset q | grep "DPMS is"   # should say Disabled
```
Check the screen sleep ran overnight:
```bash
journalctl -u pi-weather --since yesterday --no-pager | grep "\[screen-power\]"
```
Check the loop is running (the second line should show `sh` running the loop, not `/sbin/init`):
```bash
ps -o pid,ppid,args -C surf
ps -o pid,args -p $(ps -o ppid= -C surf)
```
Check which display the kiosk uses (it should be `:0`):
```bash
ls /tmp/.X11-unix/
for p in $(pgrep surf); do tr '\0' '\n' < /proc/$p/environ | grep -E "^DISPLAY"; done
```

### Weather App
```bash
systemctl is-active pi-weather
journalctl -u pi-weather -n 20 --no-pager      # last 20 log lines
journalctl -u pi-weather -f                    # follow the log live, Ctrl+C to stop
journalctl -u pi-weather -b --no-pager         # everything since the last start
journalctl -u pi-weather --since "1 hour ago" --no-pager
journalctl -u pi-weather -b --no-pager | grep "\[settings\]"   # PIN lockouts and file-permission problems
journalctl -u pi-weather -b --no-pager | grep "\[page\]"       # page loads: (start) and the 3 AM (nightly reload)
sudo systemctl restart pi-weather              # restart the server only
cd ~/pi-weather-station && git log --oneline -1 && sha256sum client/dist/bundle.min.js | cut -c1-8
```
Update status (the same data as the info screen's UPDATES section):
```bash
curl -s localhost:8080/system | python3 -c "import json,sys; print(json.dumps(json.load(sys.stdin)['updates'], indent=1))"
```

### Weather API Calls
How many Tomorrow.io calls have been used, against the limits of 22 an hour and 470 a day:
```bash
curl -s localhost:8080/system | python3 -c "import json,sys; b=json.load(sys.stdin)['weatherBudget']; print(f\"this hour {b['hour']}/{b['hourLimit']}, today {b['day']}/{b['dayLimit']}, NWS alerts {b['alerts']}\")"
```
Every 5-minute update writes a `tick done` line with the same counts:
```bash
journalctl -u pi-weather -b --no-pager | grep "tick done" | tail -5     # the last five
journalctl -u pi-weather -f | grep --line-buffered "tick done"          # watch live, Ctrl+C to stop
journalctl -u pi-weather -b --no-pager | grep -E "429|skipped|limit"   # calls refused or held back
```
The info screen (ⓘ) shows the same counts under WEATHER API.

### NWS Alerts
The alerts the Pi has right now (reading them is free, it does not call the NWS):
```bash
curl -s localhost:8080/alerts | python3 -c "import json,sys; L=json.load(sys.stdin)['list']; print('\n'.join(f\"{a['event']} | {a['severity']} | ends {a['ends']} | {a['sender']}\" for a in L) or 'no active alerts')"
```
When alerts start, stop, or a check fails:
```bash
journalctl -u pi-weather -b --no-pager | grep "NWS"
```
Every alert in full (event, severity, times, sender, headline, areas, description and what to do), and when each one ended:
```bash
journalctl -u pi-weather -b --no-pager | grep "\[nws\]"
```
Alerts the NWS issued for your location in the last 24 hours, even before a reboot (asks the NWS directly; free):
```bash
python3 - <<'EOF'
import json, urllib.request, datetime
s = json.load(open('/home/weather/pi-weather-station/settings.json'))
lat, lon = float(s['startingLat']), float(s['startingLon'])
start = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=24)).strftime('%Y-%m-%dT%H:%M:%SZ')
req = urllib.request.Request(f"https://api.weather.gov/alerts?point={lat:.4f},{lon:.4f}&start={start}", headers={"User-Agent": "(pi-weather-station, home kiosk)"})
feats = json.load(urllib.request.urlopen(req, timeout=20))["features"]
for f in feats:
    p = f["properties"]
    print(p["event"], "|", p["effective"][:16], "to", (p["ends"] or p["expires"] or "")[:16], "|", p["senderName"])
print(len(feats), "alert(s) in the last 24 hours")
EOF
```
While an alert is active the Pi checks the NWS every minute; with none it checks every 5 minutes.

Failed checks per day (the last list is kept and the next check tries again; 500/502/503 answers come from the NWS itself):
```bash
journalctl -u pi-weather --since "-7 days" --no-pager | grep "NWS alerts fetch failed" | awk '{print $1,$2}' | uniq -c
```
Dec 9–16, 2026: 1, 6, 11, 29, 27, 24, 17, then 7 by 2 PM on Dec 16, with nothing changed on the Pi: rising and falling on the NWS side. Worth a look only if it climbs and stays up; mostly timeouts with few 5xx answers would point at the Pi's network instead.

### Air Quality (AQI)
The reading the Pi has now, the same as the badge (`null` = no AirNow key saved):
```bash
curl -s localhost:8080/air-quality; echo
```
When the AQI changed, or a check failed:
```bash
journalctl -u pi-weather -b --no-pager | grep "\[aqi\]"
```
Is each key hidden? (prints HIDDEN or SHOWN IN FULL, never the key itself; the Mapbox key is always shown, by design):
```bash
curl -s localhost:8080/settings | python3 -c "import json,sys; d=json.load(sys.stdin); print({k: ('HIDDEN' if v=='••••••••' else 'SHOWN IN FULL') for k,v in d.items() if 'Key' in k})"
```
Ask AirNow directly, to test a key (it asks for the key and does not show or save it):
```bash
python3 - <<'EOF'
import json, urllib.request, getpass
key = getpass.getpass("AirNow API key: ").strip()
s = json.load(open('/home/weather/pi-weather-station/settings.json'))
url = ("https://www.airnowapi.org/aq/observation/current/ziplatlong/?format=application/json"
       f"&latitude={float(s['startingLat']):.4f}&longitude={float(s['startingLon']):.4f}&API_KEY={key}")
print(json.dumps(json.load(urllib.request.urlopen(url, timeout=20)), indent=1)[:3000])
EOF
```
- After a restart the Pi first asks AirNow after 90 seconds, then every hour at 35 minutes past; `"reading":null` until then is normal. The kiosk picks up a new reading within 5 minutes
- After saving a new key, the page you saved from still shows it until that page reloads (F5, or `pkill -HUP surf` on the kiosk); the Pi itself only ever sends it as dots

### Network
**PC (Windows)** — check the Pi answers, forcing IPv4:
```powershell
ping -4 pi-weather
```
On the Pi:
```bash
hostname -I
iw wlan0 get power_save
journalctl -u avahi-daemon -b | grep "Host name is"
sudo systemctl restart avahi-daemon            # if the name became Pi-Weather-2
```
`iw wlan0 get power_save` should say `off` (it does by default on this setup).

**`mmc1: Controller never released inhibit bit(s)` and `brcmfmac ... failed: -5` in `dmesg`/the journal:** `mmc1` is the Pi Zero 2 W's internal link to its **Wi-Fi chip**, not the SD card (the SD card is `mmc0`/`mmcblk0`). They are brief Wi-Fi driver hiccups; measured about 3 a day with no disconnects (Dec 2026), which is normal for this board. Count since boot: `dmesg | grep -c "mmc1: Controller never released"`. Dozens a day would be worth a look.

### Restart and Shut Down
```bash
sudo reboot
sudo shutdown -h now
```
After `shutdown`, wait until the green light stops blinking before unplugging the power.

---

## Features

### Weather Cache
- The Pi fetches on a fixed schedule and every screen reads from it:
  - Current conditions every 5 minutes (:00, :05 … :55)
  - Hourly forecast every hour
  - Daily forecast every 6 hours
- The cache is saved in `weather-cache.json` and survives restarts
- A place tapped on the map is fetched on demand and kept for 10 minutes

### NWS Alerts
- Banner across the top of the map (left of the radar time), three lines: the alert, when it is in force with the time to its start or end, and the issuing office ("1 of 2" with several). Sorted by severity, then the earliest start; several alerts take turns (Extreme/Severe 12 s, others 5 s)
- The same kind of alert from the same office is one banner entry. The NWS often issues a separate alert for each night (e.g. three Freeze Watches): the banner shows "Wed, Thu, Fri · 12:00 AM – 9:00 AM · starts in 2 d 4 h", and the full view pages through each night
- Extreme and Severe alerts pulse: for as long as set in Settings → **Alert & frost pulse** after the alert first appears, then the banner stays solid in its colour (default Constant; after a page reload, e.g. the nightly one, an alert still showing pulses again for that time)
- While a **Warning** is active (any alert whose name ends in "Warning" or "Emergency", e.g. Dust Storm, Flash Flood, Severe Thunderstorm, Extreme Heat, Tornado), a thick frame with a thin white inner line goes around the whole screen, in the most severe warning's colour. Watches, advisories and statements get no frame, even when NWS rates them "Severe". The frame is static (no extra load on the Pi), taps pass through it, and it leaves when the last warning ends. The side panel ends 10 px higher while the frame is up, so the buttons at its bottom stay in full view
- Tap the banner for the full text: severity, urgency, certainty, areas, times, description, "what to do", and issuing office
- The banner shows how long until the next start or end ("starts in 2 d 4 h", "ends in 31 h 6 m"), the full view how long each alert has left; the full view shows "Closes in 1:55" and closes itself after 2 minutes untouched
- The Pi checks every 5 minutes, and every minute while an alert is active
- Expired alerts leave the banner within 5 seconds

### Charts
Three charts, each switching between 24 hours and 5 days (tap, or automatically every 20 seconds):
- Temperature / precipitation (both have a dotted Low line in the same colour as the temperature, told apart by line style. 5 day: the daily High solid and the daily Low dotted; 24 hour: the hourly temperature solid and a flat dotted Low at the lowest hour)
- Wind / gusts
- UV index / cloud cover

The main line has a soft fade of its own colour under it (strongest at the top of the chart, clear at the bottom), so the shape reads from across the room. It is drawn with the chart, once per update; the charts have no animation.

**Mouse over a chart** (PC or laptop browser): point anywhere in a column for one line with every value at that time, e.g. *"Thu: High 71° · Low 39° · Precip 0%"*. The charts do not switch while the mouse is over one. On the kiosk touchscreen a tap only switches the chart (no box, no pause).

The dew point / humidity chart was removed in 3.17.0 so the other three have more room (66 px each instead of about 50). Humidity is still in the stats, and the dew point is still read for the monsoon note in the glance line.

Text is sized to read from a few feet away: 12 px axis labels and 13 px titles. The 5-day charts label days as Tue, Wed, Thu instead of single letters. Each y-axis shows only its bottom and top values. The left axis range is worked out from the chart's own data, rounded to steps of 1, 5 or 10 with a minimum spread (10° or 10 mph, UV 2), e.g. 43–68 °F shows as 40–70 F, and a nearly flat day stays flat. The line shows the shape, and exact numbers are in the stats and the glance line.

### Today at a Glance
One plain-words line from the hourly forecast. What needs action comes first (frost, then rain or snow timing, then wind), then the high, then quiet items, e.g. *"rain 2–6 PM (70%) · gusts to 40 mph · High 78° at 3 PM"* or *"High 78° at 3 PM · light wind · no rain"*. From 5 PM it describes the night, and "Tonight: low ..." stays first because the low is the key fact, e.g. *"Tonight: low 33° · frost risk · clear · no rain"*.

**Icons:** each part of the line starts with a small icon in the text colour: thermometer for the high or tonight's low, raindrop for rain, snowflake for snow or frost, wind for breezy and gusts, cloud or clear sky for the sky, raindrops for monsoon moisture, and a quake symbol for earthquakes. The words still say it all; the icons only make the line quicker to scan.

**Monsoon moisture:** from June 15 to September 30 (the Arizona monsoon season), when this hour's dew point is 55 °F or higher, the line ends with e.g. *"monsoon moisture (dew pt 61°)"*. Only for places the North American monsoon reaches (about 31–38° N, 103–116° W: Arizona, New Mexico, southern Nevada, Utah and Colorado, west Texas and the border), so a humid summer day elsewhere is not called monsoon. It follows the map location, like the rest of the line. Outside the season nothing is added, whatever the dew point. It uses the hourly forecast the page already has; no extra calls.

**Today so far and vs yesterday (home only):** the line ends with the lowest–highest temperature since midnight from the Pi's own readings, and, when it is 3° or more different from 24 hours ago, a comparison: *"so far 41–58° (5° warmer than yesterday)"*. From 5 PM it says *"today 41–69° (…)"*. From midnight to 3 AM only the comparison shows. It is left out when the line already has 4 items (a busy day), so rain, gusts or frost are never cut off. The range needs readings back to midnight, and the comparison needs 24 hours of readings, so after a fresh install they appear over the first day.

**Earthquakes:** the biggest M2.5+ earthquake within 300 miles of home in the past day, e.g. *"M3.8 quake 261 mi W, 3 h ago (+3 more)"*; see [Earthquakes](#earthquakes).

**Frost risk:** when the forecast low between now and 10 AM is 35 °F or below, the line ends with *"frost risk tonight (low 33°)"*, or *"frost risk this morning (low 32°)"* before 10 AM. When the line already starts with "Tonight: low ...", it just adds *"frost risk"*. The words pulse with a soft light-blue background every 2 seconds (no pulse with reduced motion), for as long as set in Settings → **Alert & frost pulse**, then stay light blue. Works anywhere; in cold places it will show on most winter nights.

### UV Badge
- Beside the conditions: UV index and level (Low, Mod, High, V High, Extreme)
- High (6–7) blinks once every 2 seconds; Very High (8–10) and Extreme (11+) once a second. The background pulses; the text stays steady

### Air Quality (AQI)
- Badge beside UV, e.g. **AQI 37 Good**: the U.S. AQI measured by monitors near home, from AirNow. It shows the worst pollutant (PM2.5, ozone or PM10)
- Words: Good (0–50), Moderate (51–100), USG = Unhealthy for Sensitive Groups (101–150), Unhealthy (151–200), V. Unhealthy (201–300), Hazardous (301+). The number and word always show, so the colour is never needed to read it
- Unhealthy and worse blink, like the NWS banner: Unhealthy once every 2 seconds, Very Unhealthy and Hazardous once a second (the background only; the text stays steady)
- The Pi asks AirNow once an hour (35 minutes past) and right after Settings are saved. A reading older than 3 hours is not shown
- The info screen (ⓘ) and `info.sh` show the pollutant, the monitor and the hour, e.g. *AQI 37 Good · PM2.5 · Apache Junction · 07:00 MST*
- Needs a free AirNow key: request one at docs.airnowapi.org/account/request, then enter it in Settings

### Sun and Moon
- An arc from sunrise to sunset shows where the sun is now, with daylight left, or time to sunrise after sunset. The times come from sunrise-sunset.org (by the browser, hourly); if a request fails the last times stay and it tries again after 2 min, then 10 min
- Under the arc, how much daylight today has gained or lost since yesterday, e.g. "▲ Gaining 10 s/day" or "▼ Losing 2 m 2 s/day" (read by the arrow and the word, not by colour). On the solstices it says "Shortest day of the year" or "Longest day of the year". Calculated in the page for the place on the map, with no API call
- The moon's shape, phase name and % lit, calculated on the Pi (within 2% of astronomical tables)

### Stale Data Warning
- If the weather on screen is more than 15 minutes old (three 5-minute updates missed), a small amber **⚠ 25 min old** appears at the right of the place name. After 2 hours it says hours, e.g. **⚠ 3 h old**
- It catches both cases: the Pi cannot reach Tomorrow.io (internet down, or the call budget used up, so the Pi keeps serving its last reading), or the page cannot reach the Pi
- It uses the reading time Tomorrow.io puts on every current reading, checks once a minute, and clears by itself at the first fresh reading. No extra calls
- The ⚠ and the words carry the meaning, so the colour is not needed to read it

### Temperature Trend
- A small arrow and number after the big temperature show how much it has changed in about the last hour, e.g. **62° ↓3°** or **58° ↑2°**. Under 1° of change shows nothing (steady)
- The Pi saves the temperature from each 5-minute fetch (the last 25 hours, kept in `weather-cache.json`, so a restart does not lose it; also used for [today so far](#today-at-a-glance)) and compares now with the reading closest to an hour ago (45–75 minutes old). No extra API calls
- Home only; a map tap away from home shows no arrow. After a fresh install the arrow appears once an hour of readings exists
- Same colour as the temperature, so it reads by its shape. On a PC, hover over it for e.g. "down 3° in the last 61 min"

### Temperature Colour
- The big temperature is in bold Rubik (500), larger than the rest of the panel; 100° and up (or -10° and below) is a little smaller so the stats beside it keep one line each
- Its colour follows the temperature in °F: icy blue at 20° and below, blue, white from 62° to 68°, then gold, orange, and red-orange at 110° and up (darker shades of the same in light mode)
- It goes blue to orange with no green, and gets brighter or darker along the way, so it reads with red-green colour blindness. The number always carries the meaning; the colour only adds to it
- When a number changes (the temperature, rain, clouds, wind or humidity), the new number fades in once over 0.4 seconds. Nothing moves between updates
- **Beat the forecast:** the first time in a day the temperature goes above today's forecast high (between 9 AM and 7 PM), the number glows softly three times, about 4 seconds in all, then stays still. On a PC, hover over it while it glows for "Warmer than today's forecast high". No glow with reduced motion

### Earthquakes

From the U.S. Geological Survey (USGS), free, no key: earthquakes of magnitude 2.5 and up in the past day, worldwide.

- The Pi asks USGS every 10 minutes (first check 1 minute after a restart). The list is about 35 KB; the Pi keeps only the 30 quakes nearest home, with distance and direction, so the page gets about 2 KB
- **Map:** a ring at each of the 20 nearest, sized by magnitude (8 px at M2.5, 20 px at M4.5), with the magnitude beside it. White ring with a black edge on the dark map, black with a white edge on the light map, so it reads on the radar colours and without relying on colour. In a tight cluster only the biggest is labelled. Taps pass through to the map
- **Glance line:** the biggest quake within 300 miles in the past day, e.g. *"M3.8 quake 261 mi W, 3 h ago (+3 more)"* (km when wind is set to m/s). On a busy line it comes before "so far", which is left out first. Measured in December 2026: about 28 quakes within 300 miles in a month, mostly near Ocotillo, CA (about 265 mi W), so the note shows on some days, not every day
- If USGS cannot be reached, the last list is kept and the log says `[quakes] request failed (...) - keeping the last list`
- Check: `curl -s localhost:8080/earthquakes | head -c 400`

### Sky Background
- A soft gradient behind the right-hand panel follows the sky: **dawn** (45 minutes either side of sunrise, purple into amber), **day** (blue), **dusk** (45 minutes either side of sunset, rose into orange) and **night** (deep navy)
- During the day it turns **grey** when the cloud cover is over 70%, or with fog, rain, snow, ice or storms
- Dark mode uses deep colours (3.33.0: richer blue by day, purple into orange at dawn and dusk, deep navy at night) and light mode pale ones. The colour only sets the mood; it carries no information
- Each panel is a card: slightly darker than the sky in dark mode (lighter in light mode) with rounded corners, so the sky shows round the cards and text and chart lines stay crisp on top
- It uses the sunrise and sunset times and current conditions the page already has (no extra API calls), checks once a minute, and only redraws itself. It is static, with no animation

### Radar Animation and Nightly Refresh
- ▶ animates the last radar frames; ■ stops it. The setting is remembered in the browser, so it survives reloads and reboots
- The page reloads itself every night at 3:00 AM (a few seconds of blank screen)
- The kiosk browser is restarted fully at 3:02 AM by cron ([Step 8](#step-8--kiosk-display)). A reload alone does not hand back all the memory the browser builds up; a full restart does
- The map's zoom and position are also remembered, so it reopens where you left it after the reload or a reboot. The area on screen is remembered too: in a browser window of a different size (or when you resize it) the map zooms to show that same area, e.g. Kansas stays Kansas in a smaller window. For this fit it zooms in quarter steps, so the area nearly fills the window (a narrower window still shows a little more above and below); between whole steps the map can look slightly softer, and the map and radar tiles are drawn 1 px larger so no hairline gaps show where they meet. On the kiosk (same size every time) it opens exactly as left, in whole steps
- New radar is fetched straight from RainViewer when the page loads, then on the clock at **:01, :11, :21, :31, :41 and :51**. RainViewer publishes each 10-minute image about 25–30 seconds after its stamp (measured: 8:50:29, 9:00:29, 9:10:23), so with the animation stopped the newest image is about 1 minute old just after each check. One request per 10 minutes per screen; no Tomorrow.io calls
- To watch when RainViewer publishes: `curl -s https://api.rainviewer.com/public/weather-maps.json | python3 -c 'import json,sys,datetime; d=json.load(sys.stdin); f=lambda t: datetime.datetime.fromtimestamp(t).strftime("%H:%M:%S"); print("newest image", f(d["radar"]["past"][-1]["time"]), "| list generated", f(d["generated"]))'`
- The radar time is shown top-right, e.g. "Radar 6:40 AM · 4 min ago". While animating it steps with each frame (1 second each), and the newest frame stays up for 4 seconds and says "· latest", so the current radar is on screen about a quarter of the time. It follows the 12/24-hour clock setting
- While animating, a thin timeline along the bottom of the label shows where the frame sits in the loop: a bright marker moves from the left (oldest, about 2 hours ago) to the right (newest). It is not shown when stopped, and the label keeps the same size either way
- Each page load is written to the app's log, so you can check the nightly reload ran: `journalctl -u pi-weather -b --no-pager | grep "\[page\]"` shows `[page] kiosk page loaded (nightly reload)` at 3:00 AM (`(start)` after a boot or a manual reload)

> **Note:** On a Pi Zero 2 W, the kiosk browser's memory grows about 20–30 MB a day with the radar animation running. Measured over 4 days, the nightly reload did not keep it down (238 MB on day 4); a full browser restart returned it to 143 MB.

### System Information Screen
Read-only, refreshed every 5 seconds while open:
- Machine name, uptime, CPU per core and load, temperature
- Memory, swap and disk
- Throttling and under-voltage, decoded into plain words
- IP address and Wi-Fi signal
- Logged-in users
- Weather API calls used this hour and today
- Updates waiting: Pi system packages (with how many are security updates) and newer versions of this app on GitHub. Display only; the app installs nothing (Pi updates install themselves at about 5 AM, see [Automatic Pi Updates](#automatic-pi-updates)). The Pi count is refreshed when the package list changes, but only from 3:30 to 6 AM (right after the 3:02 AM browser restart, when apt takes about 10 seconds; in the afternoon it can take minutes). The first count after an install is the one exception. A failed count is not retried every 10 minutes: the line shows the reason and "next count 3:30 AM". The last count is saved in `update-status.json`, so a server restart does not start a new one. GitHub is checked every 6 hours
- **Email** (next to Updates): **Status** says *Active* and how many emails were sent and failed today, or *Not ready* and why (e.g. `/etc/msmtprc` not readable); **Last send** gives the time, OK or FAILED with the reason, how many recipients and the size, e.g. *9:26 AM · OK · 1 recipient · 137 KB*. Taken from msmtp's own log, so it counts every email from the Pi: daily reports, screenshots, test emails and the 5 AM update emails. Read at most once a minute. The info screen and `/status` need no PIN, so they never show addresses: only how many, and any address inside an error message is replaced by "(address)". Long lines end in "…" (the full text is in `journalctl -t msmtp`)

### Daily Health Email

Once a day, at the time set in Settings → **EMAIL & UPDATES**, the Pi emails a plain-text report on itself and the app. The first line says **All OK** or lists what needs attention, followed by five sections:

- **Pi:** uptime and when it last started, temperature, throttling on its own line (*none since boot (0x0)*, or each problem in words with the code), load, RAM and swap, the kiosk page's memory, weather-app restarts and out-of-memory kills since boot
- **Weather app:** version and whether GitHub has newer changes, the last weather update, API calls (see below), active NWS alerts and failed checks in 24 hours, AQI, earthquakes
- **Updates:** how many are waiting, the last 5 AM run (times, result, packages installed), whether a reboot is waiting, and the automatic-update settings
- **Email:** active or not ready, sent and failed today, the last send (time, OK or the reason it failed, how many recipients, size) and the last failure today. From msmtp's log, as on the info screen; no addresses
- **Network and disk:** Wi-Fi network and signal, Wi-Fi driver messages since boot, IP address, disk space

**API calls** are given three ways. Tomorrow.io's day starts at midnight UTC, which is **5 PM in Arizona**, so "since 5 PM" is the day the 470-call limit applies to:

```
  API calls     223 / 470 since 5 PM (Tomorrow.io's day), this hour 7 / 22
  By kind       since 5 PM: current 203, hourly 17, daily 3, other 0 (start-ups or other places)
  Last 24 h     316 scheduled (current 288, hourly 24, daily 4), 0 skipped, budget reached 0 time(s)
```

The kinds come from the app's own `tick done (current, hourly)` log lines; a call refused by the budget is not counted. **Other** is the day's count minus the scheduled calls: fetches when the app starts with old data, and places other than home (browsing the map from a PC). A normal day is 316: current every 5 minutes, hourly every hour, daily every 6 hours.

**Needs attention** when: 75 °C or more; any throttling or under-voltage; the weather app restarted; an out-of-memory kill; under 50 MB of memory available; the disk 90% full; no weather update for 30 minutes; the call budget reached; 60 or more failed NWS checks in 24 hours (about 288 checks a day; the worst day in Dec 2026 was 29); the kiosk page over 250 MB; Wi-Fi weaker than −75 dBm; an error in the update run; a reboot waiting; security updates waiting with automatic updates off; email not ready; an email that failed today.

- One a day: a restart never sends a second one (`health-report.json` remembers the day). If the Pi was off at that time, it is sent when the app starts within 3 hours; later than that, that day is skipped. A failed send is tried again every 10 minutes within those 3 hours.
- Setting a time that passed less than 3 hours ago sends today's report within a minute.
- **Send test email** sends the same report now, marked "Test" (at most once every 30 seconds).
- Reads only: it changes nothing on the Pi. It reads the logs as the weather user (a member of the `adm` group).
- Log: `journalctl -u pi-weather --no-pager | grep -E "\[report\]|\[mail\]"`
- With **Add the latest screenshot** on (Settings → SCREENSHOTS), the email has a SCREENSHOT line and the picture attached: a fresh one when the screen is on at the report time (Settings → SCREEN), otherwise the newest saved one with its time.

### Problem Emails

With Settings → EMAIL & UPDATES → **Problem emails** on, the Pi checks itself every 10 minutes and emails as soon as something goes wrong, instead of waiting for the next daily report:

- **Lasting problems** get one email when they start and one ("OK again") when they clear: 75 °C or more; under-voltage or throttling now; under 50 MB of memory available; the disk 90% full; no weather update for 30 minutes (not in the first 20 minutes after a start); the day's weather calls used up.
- **One-off events** get one email each: a new "since boot" throttling flag; the weather app crashed and was restarted; an out-of-memory kill; an error in the automatic update run; an email that failed.
- A problem that lasts is not repeated (the daily report still lists it). Several at once come in one email.
- Only cheap readings (the info screen's data, systemctl, the kernel log since boot, the last update run), not the 24-hour log. `problem-status.json` (private) remembers what was already told, so a restart does not repeat it; the very first check only notes what is there.
- If sending fails, it tries again after an hour.
- Log: `journalctl -u pi-weather --no-pager | grep "\[problem\]"`

### Weekly Summary

On the weekday chosen in Settings → EMAIL & UPDATES → **Weekly summary**, at the daily report's time, one email about the past 7 days:

- **Weather (home):** the week's low and high and the days they came, each day's range in °F, worst AQI, and the NWS alerts in force, then the alerts with their days
- **Pi and app:** reboots, app starts, problem emails sent, updates installed (by day)
- **Weather calls:** the week's scheduled calls, the daily average (a full day is 316) and each day's count
- **Email:** sent and failed

It is built from one small record per day in `weather-history.json` (private, 14 days kept), so a reboot loses at most the last 10 minutes of counts:

- Every 10 minutes the app notes home's low and high so far, the worst AQI, the alerts in force and whether the Pi started that day, all from data it already has.
- Scheduled calls and app starts are counted as they happen, and emails every 10 minutes from msmtp's log. The Pi's log is kept in memory and a reboot clears it, so nothing is left to count at midnight. (Before 3.31.3 it was: days with a reboot show too few calls, app starts and emails.)
- Just after midnight it closes the day and adds the packages from the update log.
- A day when the app was not running at midnight shows "no record"; days before the first record show "not recorded yet". The first summaries cover only the days since this version was installed.
- Temperatures are in °F with °C in brackets: the units setting is kept in each browser, not on the Pi.
- **Weekly test** on the settings page sends this week's summary now (at most once every 30 seconds).
- Log: `journalctl -u pi-weather --no-pager | grep -E "\[days\]|\[weekly\]"`

### Scheduled Screenshots

Emails a picture of what the kiosk screen shows, as often as set in Settings → **SCREENSHOTS**.

- On the hour, every 1, 2, 3, 4, 6, 8 or 12 hours by the time of day (counted from midnight), and never while the screen sleeps (Settings → SCREEN). With the screen on 5 AM to 11 PM: every 3 hours is 6 AM, 9 AM, noon, 3 PM, 6 PM, 9 PM; every 6 hours is 6 AM, noon, 6 PM; every 12 hours is noon only. Changing the screen times or restarting does not move them.
- One email per shot to the addresses from EMAIL & UPDATES, subject e.g. "Pi-Weather screen 9:00 AM", with a JPEG attached (about 110 KB on the kiosk). A picture under 20 KB looks blank: it is taken again 10 seconds later, up to 3 times in all, because the screen gives a black picture until about 3 seconds after it wakes. If it is still blank (the screen is off, or the page is loading), it is sent and marked as blank.
- Taken with `scrot` by the weather app itself (it runs as the same user as the screen), at low CPU priority; no sudo. `scrot` must be installed (see [Screenshot of the Kiosk Screen](#screenshot-of-the-kiosk-screen)).
- Only the latest picture is kept on the Pi (`screenshot-latest.jpg`, private, git-ignored).
- Once per hour slot: a restart never sends it twice (`screenshot-status.json`). A failed send is tried again 5 minutes later, within 15 minutes of the hour; after that the slot is skipped. The reason is shown on the settings page.
- **After a restart** (Settings → SCREENSHOTS): one extra, subject e.g. "Pi-Weather rebooted 3:02 PM" or "Pi-Weather app restarted 3:02 PM". The hours above stay the same.
  - After a reboot it waits until the kiosk page has been loaded for a minute, so it arrives a few minutes later. If the page does not load, it is sent after about 5 minutes anyway.
  - Within 10 minutes before a due hour, or 15 minutes after one not sent yet, one email covers both.
  - App restarts: at most one email in 30 minutes. Reboots are not held back.
  - Not sent when screenshots are Off or while the screen is off. A failed send is tried again every 5 minutes, for about 20 minutes.
  - The first start after updating to 3.31.0 only notes the current boot and sends nothing.
- **Take & send now** sends one at any time (at most once every 30 seconds).
- Log: `journalctl -u pi-weather --no-pager | grep "\[screen\]"`

---

## Weather Call Budget

| Setting | Value | Where |
|---|---|---|
| Hourly limit | 22 calls (plan: 25) | `server/weatherCache.js`, or environment `WEATHER_HOUR_LIMIT` |
| Daily limit | 470 calls (plan: 500) | `server/weatherCache.js`, or environment `WEATHER_DAY_LIMIT` |
| Normal use | About 13 calls/hour | — |

- When a limit is reached, screens keep showing the last saved weather until the next hour (or 00:00 UTC for the daily limit)
- Each 5-minute pull logs the counts: `journalctl -u pi-weather -f`
- The information screen shows the counts live

> **Important:** Moving the map pin to another place costs 3 calls (current, hourly and daily). This is why map taps ask for confirmation first.

---

## Security

- **Settings PIN:** 4 digits on an on-screen keypad. 5 wrong tries lock the keypad for 5 minutes. Closing settings locks it again.
- **Server lock:** once a PIN is set, the Pi refuses every settings change that does not come from an unlocked keypad.
- **PIN storage:** stored only as a salted hash (scrypt) in `settings-auth.json`, never in plain text.
- **Hidden keys:** the Tomorrow.io, LocationIQ and AirNow keys are shown as dots and are never sent to a browser. Place-name lookups go through the Pi.
- **Other websites:** the server gives other websites no permission (no CORS headers) to read its answers or change settings from a browser on the home network.
- **Safe saving:** `settings.json` is written to a temporary file and then swapped in, so a power cut cannot leave half a file.
- **Private files:** `settings.json`, `settings-auth.json`, `weather-cache.json`, `mail-settings.json`, `health-report.json`, `screenshot-settings.json`, `screenshot-status.json`, `screenshot-latest.jpg`, `weather-history.json`, `problem-status.json` and `weekly-report.json` are readable only by the user running the app.
- **Email password:** `/etc/msmtprc` is readable by root and the weather user only (`640 root:weather`), so the app can send its daily report. The Settings pages never show it.
- **Update settings:** the weather user may run one root script without a password, `/usr/local/sbin/pi-weather-updates`, which only switches the automatic-update settings and checks every value. `sudo` still asks for the password for everything else.

> **Warning:** The app serves the whole home network on port 8080. Do not forward port 8080 to the internet.

> **Note:** The Mapbox token is visible to browsers. This is how Mapbox public tokens are designed to work.

---

## Updating

```bash
cd ~/pi-weather-station
git pull
npm ci --omit=dev                   # only if package-lock.json changed
sudo systemctl restart pi-weather   # if anything under server/ changed
sudo reboot                         # if the page (client/dist) changed
```

`git pull` lists the files that changed. Run `npm ci` in the morning if you can, when the Pi has the most free memory.

Pi system updates install themselves every morning at about 5 AM (see [Automatic Pi Updates](#automatic-pi-updates)). To install by hand, one at a time (`full-upgrade` already does everything `upgrade` does):
```bash
sudo apt update
```
```bash
sudo apt full-upgrade
```

> **Note:** `git pull` never touches `settings.json`, `settings-auth.json` or `weather-cache.json`. They are listed in `.gitignore`.

---

## Building the Page from Source

Only needed after changing files under `client/src`. Build on a PC, not on a Pi Zero:
```bash
cd client
npm ci
npm run prod
```
Commit everything in the rebuilt `client/dist` (the page, the map styles and the font), then update the Pi.

### Run the Tests
From the main folder, on a PC:
```bash
npm ci
npm test
```
Expected: `pass 28`, `fail 0`. The tests run a copy of the server in a temporary folder against a pretend weather service: they use no API calls and never touch your settings. GitHub runs them by itself on every push (the **Actions** tab).

---

## Troubleshooting

### Network Issues

**The kiosk shows ⚠ and "min old" next to the place name**
- The weather has not updated for over 15 minutes
- Check the Pi's internet: `ping -c 3 api.tomorrow.io`
- Check the app: `journalctl -u pi-weather -n 30 --no-pager | grep -iE "weather|429|budget"` (a 429 or "budget reached" means the call limit; it recovers at the next hour)
- Check the server is running: `systemctl status pi-weather --no-pager | head -5`
- It clears by itself within 5 minutes of the problem ending

**Other computers cannot find `pi-weather` by name after a reboot, but its IP address works**
- Avahi detected a name conflict and renamed the Pi
- Check: `journalctl -u avahi-daemon -b | grep "Host name is"` shows `Pi-Weather-2.local`
- Fix: `sudo systemctl restart avahi-daemon`

**SSH, VNC or ping fail on and off, while the screen keeps working**
- Wi-Fi power saving is on — check `iw wlan0 get power_save`
- Fix: see [Step 9](#step-9--performance-and-network-tuning)

### Display Issues

**Touchscreen is slow (1–3 seconds) after sitting idle**
- Normal on 512 MB of memory
- Swappiness 180 ([Step 9](#step-9--performance-and-network-tuning)) makes it much better

**Memory or swap nearly full (`free -m` shows little available, `swapon --show` near its size)**
- Usually the kiosk browser after several days of radar animation. The nightly 3:02 AM browser restart returns the memory
- To free it now without rebooting: `pkill -x surf` (the autostart loop opens it again)
- If the screen stays blank after that, the autostart has no loop (installed before 2026-12-07): see [Step 8](#step-8--kiosk-display), or start it by hand: `DISPLAY=:0 setsid surf -F http://localhost:8080 >/dev/null 2>&1 < /dev/null &`
- Make sure zram is doubled ([Step 9](#step-9--performance-and-network-tuning))

**`apt` takes many minutes, or the info screen says the update check failed**
- The Pi is short of memory, usually the kiosk browser after days without a full restart. apt needs about 100 MB, and it slows to a crawl when it has to swap (`vmstat 1 5` shows high `si`/`so` and `wa`)
- Measured: 21+ minutes before a browser restart, 13 seconds after
- Fix: `pkill -x surf`, wait a minute, run apt again. The nightly 3:02 AM restart prevents it
- Since 3.16.1 the app itself only counts updates from 3:30 to 6 AM, so it no longer runs apt in the afternoon

**Kiosk still shows the old version after an update**
- Reboot the Pi
- If it was installed before version 3.1.0: `pkill surf; rm -rf ~/.surf/cache; sudo reboot`

**Kiosk screen is dark**
- During the off hours (Settings → SCREEN; default 11 PM to 6 AM) that is the screen sleep: tap the screen
- During the day, turn it on: Settings → SCREEN → **Turn on now**, or `DISPLAY=:0 XAUTHORITY=$HOME/.Xauthority sh -c 'xset dpms force on; xset -dpms'`
- Check what the app did: `journalctl -u pi-weather --since today --no-pager | grep "\[screen-power\]"` (a "could not turn the screen" line gives the reason)
- If the Pi rebooted during the night, the app turns the screen off again when it starts

**Kiosk screenshot is blank (the file is only a few KB)**
- It was taken while the page was still loading, e.g. right after a reboot or `pkill -HUP surf`
- Wait about a minute and take it again ([Everyday Commands](#everyday-commands))
- If it is still blank, run the display check there: the kiosk should be on `:0`

**Place name shows coordinates instead of the town**
- No LocationIQ key is set, or the key is invalid
- Test on the Pi: `curl -s "http://localhost:8080/reverse-geo?lat=33.4484&lon=-112.0740"`

### Settings Issues

**Keypad says "Locked: try again in …"**
- 5 wrong PINs were entered. Wait out the 5 minutes
- The log shows each lockout: `journalctl -u pi-weather -b --no-pager | grep "\[settings\]"` (look for `5 wrong PINs: unlocking blocked for 300 s`)
- Forgotten PIN: set a new one over SSH with `node server/setPin.js`

**System information says throttling "Not available"**
- The app's user cannot run `vcgencmd`
- Fix: `sudo usermod -aG video weather`, then reboot

**System information shows "checking…" under UPDATES**
- Normal for about 3 minutes after the first start: the first check waits 2 minutes, then the Pi count takes 10–20 seconds (up to 3 minutes in the afternoon)
- "check failed: took over 3 min (Pi busy) · next count 3:30 AM" means the Pi was short of memory; it counts again at 3:30 AM by itself
- If it stays that way, run the update status command ([Everyday Commands](#everyday-commands)) and look at `error`
- "check failed: Permission denied (publickey)" means the Pi's SSH key no longer works with GitHub ([Step 4](#step-4--repository-access-ssh))

### Weather Data Issues

**Weather stops updating and the log says "budget reached"**
- The hourly or daily limit was reached, often from moving the map pin to other places
- Updates resume at the next hour (daily limit: 00:00 UTC, which is 5 PM in Arizona)

**No AQI badge**
- No AirNow key in Settings, or the reading is older than 3 hours
- Check: `curl -s localhost:8080/air-quality` (`null` = no key) and `journalctl -u pi-weather -b --no-pager | grep "\[aqi\]"`
- "API key not accepted (HTTP 401)": the key is wrong; copy it again from your AirNow account
- "no readings near home this hour": the nearby monitors did not report; the last reading stays for up to 3 hours

**No earthquake rings or note**
- Often there are simply none: the note needs an M2.5+ within 300 miles in the past day
- Check: `curl -s localhost:8080/earthquakes | head -c 400` (`"quakes":[]` with `"error":null` = none right now) and `journalctl -u pi-weather -b --no-pager | grep "\[quakes\]"`

**Alert full text says it will appear after the next check**
- The alert was saved before version 3.2.0. The text appears within 1–5 minutes

---

## Support

For issues or questions:
1. Review this README and the service log: `journalctl -u pi-weather -n 100`
2. Check the [CHANGELOG](CHANGELOG.md) for recent changes
3. Open an issue on the GitHub repository

---

## Credits

- **Eric Lewin** ([elewin](https://github.com/elewin)) — original Pi Weather Station
- **thicla01** — label size bug fix; **dagent23** — tile layer fixes (original project)
- **maserowik** — kiosk edition
- Weather data: [Tomorrow.io](https://www.tomorrow.io/). Alerts: [National Weather Service](https://www.weather.gov/). Radar: [RainViewer](https://www.rainviewer.com/). Maps: [Mapbox](https://www.mapbox.com/). Sunrise/sunset: [Sunrise-Sunset](https://sunrise-sunset.org/).

---

## Revision Control

All changes are recorded in [CHANGELOG.md](CHANGELOG.md).

**Last Updated:** December 2026  
**Version:** 3.34.0

---

## License

The MIT License (MIT)

Copyright (c) 2020 Eric Lewin  
Copyright (c) 2026 Michael Serowik

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
