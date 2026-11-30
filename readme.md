
# Pi Weather Station — kiosk edition

A fork of [elewin/pi-weather-station](https://github.com/elewin/pi-weather-station) (MIT license, credit and license below), set up as a stand-alone touchscreen kiosk on a **Raspberry Pi Zero 2 W** with a **Waveshare 7" HDMI touchscreen (1024×600)**. It also runs fine on bigger Pis and any browser on your network.

See [CHANGELOG.md](CHANGELOG.md) for what changed and when.

## What this fork adds

**Weather data and API budget**
- **Pi-side weather cache.** The Pi fetches weather on a fixed schedule and every screen (the kiosk and any browser on your network) is served from that cache. Screens never call Tomorrow.io themselves.
  - Current conditions every 5 minutes (:00, :05 … :55), hourly forecast every hour, daily forecast every 6 hours.
  - Budget guard keeps you inside the Tomorrow.io free plan (stops at 22 calls/hour and 470/day). Normal use is about 13 calls/hour.
  - The cache survives restarts (`weather-cache.json`).
- **NWS alerts banner** (US only, from api.weather.gov, no key needed). Alerts are sorted by severity, rotate when there are several, and Extreme/Severe ones pulse. **Tap the banner to read the full alert** (description and what to do), with ‹ › to page through several. The Pi checks every 5 minutes, and every minute while an alert is active.

**Display**
- **4 charts**, each switching between 24 hours and 5 days (tap a chart, or let them change by themselves):
  - temperature/precipitation
  - dew point/humidity
  - wind/gusts
  - UV/cloud cover
- **Feels-like temperature and UV index badge** in the current conditions.
- **Today at a glance** line (e.g. *"High 78° at 3 PM · rain 2–6 PM (70%)"*, or *"Tonight: low 42° · clear"* from 5 PM), a **sun arc** showing daylight left or time to sunrise, and the **moon phase** with % lit. None of these use API calls.
- **Radar legend** and chart legends.
- **"Show weather here?" confirm box** on map taps, so stray touches don't move the pin or use API calls.
- **System info screen** (ⓘ button, or `http://<pi-address>:8080/status` from any browser): CPU per core and load, temperature, memory, swap, disk, uptime, throttling/under-voltage decoded, IP and Wi-Fi signal, logged-in users, and weather API calls used. Refreshes every 5 s while open. Read-only, no PIN.

**Security**
- **Settings PIN.** A 4-digit PIN is entered on an on-screen keypad. 5 wrong tries lock the keypad for 5 minutes, and closing settings locks it again.
  - The server refuses any settings change without the PIN.
  - The PIN is stored hashed, never in plain text.
- **API keys stay on the Pi.** The Tomorrow.io and LocationIQ keys are shown as dots and never sent to a browser. Place-name lookups go through the Pi.
- **Private files.** `settings.json`, `settings-auth.json` and `weather-cache.json` are readable only by the user running the app.

**Kiosk**
- Built for the Pi Zero 2 W's 512 MB of RAM: lighter map tile loading.
- The app's own files are served `no-store`, so the kiosk browser never shows an old version after an update.

> The app serves your whole network on port 8080 (`http://<pi-address>:8080`). The PIN and hidden keys are what protect settings, but don't expose port 8080 to the internet.

## Setup on a Raspberry Pi (kiosk)

Tested on **Raspberry Pi OS Lite 64-bit (Debian 13 "Trixie")** with Node.js 26.

1. **User and login.** Create a user (this guide uses `weather`). Set the Pi to boot to the console with auto-login:
   ```
   sudo raspi-config nonint do_boot_behaviour B2
   ```
2. **Node.js** from NodeSource:
   ```
   curl -fsSL https://deb.nodesource.com/setup_26.x | sudo -E bash -
   sudo apt install -y nodejs git
   ```
3. **Get the app:**
   ```
   cd ~ && git clone https://github.com/maserowik/Pi-Weather.git pi-weather-station
   cd pi-weather-station && npm install
   ```
   The built page (`client/dist`) is included, so there's no need to build on the Pi.
4. **Settings.** Copy `settings.example.json` to `settings.json` and fill in your keys and home latitude/longitude, or enter them on the settings screen the first time it opens.
   - [Mapbox](https://www.mapbox.com/) key: required
   - [Tomorrow.io](https://www.tomorrow.io/) key: required
   - [LocationIQ](https://locationiq.com/) key: optional, for the place name
5. **Set the settings PIN** (over SSH; asked twice, hidden):
   ```
   node server/setPin.js            # set or change
   node server/setPin.js --remove   # turn the PIN off
   ```
   Until a PIN is set, settings open without one.
6. **Run it as a service.** Create `/etc/systemd/system/pi-weather.service`:
   ```
   [Unit]
   Description=Pi Weather Station
   After=network-online.target
   Wants=network-online.target

   [Service]
   User=weather
   WorkingDirectory=/home/weather/pi-weather-station
   ExecStart=/usr/bin/node /home/weather/pi-weather-station/server/index.js
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```
   then
   ```
   sudo systemctl daemon-reload && sudo systemctl enable --now pi-weather
   ```
7. **Kiosk display** (X, Openbox and the surf browser):
   ```
   sudo apt install -y xserver-xorg xinit openbox surf x11-xserver-utils
   echo "exec openbox-session" > ~/.xinitrc
   mkdir -p ~/.config/openbox
   ```
   `~/.config/openbox/autostart`:
   ```
   xset -dpms
   xset s off
   xset s noblank
   sleep 10
   surf -F http://localhost:8080 &
   ```
   Add to the end of `~/.bashrc`, to start the display on the screen's console only:
   ```
   if [ -z "$DISPLAY" ] && [ "$(tty)" = "/dev/tty1" ]; then
     startx -- -nocursor
   fi
   ```
8. **Pi Zero 2 W memory tip:** raising swappiness makes the touchscreen much more responsive after idle:
   ```
   echo "vm.swappiness=180" | sudo tee /etc/sysctl.d/99-swappiness.conf && sudo sysctl --system
   ```

9. **Keep Wi-Fi awake.** With Wi-Fi power saving on, the Pi can drop off the network for other devices (no SSH or VNC) while the screen keeps working. Turn it off for good:
   ```
   printf '[connection]\nwifi.powersave = 2\n' | sudo tee /etc/NetworkManager/conf.d/wifi-powersave-off.conf
   ```
   After the next reboot, `iw wlan0 get power_save` should say `off`.

Logs: `journalctl -u pi-weather -f`. Each 5-minute pull logs the hour and day call counts.

## Updating

```
cd ~/pi-weather-station && git pull
sudo systemctl restart pi-weather   # if anything under server/ changed
sudo reboot                         # if the page (client/dist) changed, so the kiosk loads it
```
Your `settings.json`, `settings-auth.json` (PIN) and `weather-cache.json` are never touched by `git pull`: they're listed in `.gitignore`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Other computers can't find `pi-weather` by name after a reboot, but its IP address works | Avahi saw a name conflict and renamed the Pi (check `journalctl -u avahi-daemon -b \| grep "Host name is"`, which shows `Pi-Weather-2.local`). Fix: `sudo systemctl restart avahi-daemon` |
| Can't SSH, VNC or ping the Pi on and off, while the screen keeps working | Wi-Fi power saving. See setup step 9 |
| Touchscreen is slow (1–3 s) after sitting idle | Normal on 512 MB. Swappiness 180 (setup step 8) makes it much better |
| Kiosk still shows an old version after an update | Reboot. If it was installed before the `no-store` change: `pkill surf; rm -rf ~/.surf/cache; sudo reboot` |
| Info screen says throttling "Not available" | The app's user can't run `vcgencmd`. Add it to the `video` group: `sudo usermod -aG video weather`, then reboot |
| Settings keypad says "Locked: try again in …" | 5 wrong PINs. Wait out the 5 minutes, or reset the PIN over SSH with `node server/setPin.js` |
| Weather stops updating, log says "budget reached" | The hourly or daily Tomorrow.io limit was hit, often from map taps on other places. It resumes at the next hour (or at 00:00 UTC for the daily limit) |

## Building the page yourself

Only needed if you change the code under `client/src` (use a PC, not a Pi Zero):
```
cd client && npm install && npm run prod
```
Then copy `client/dist/bundle.min.js` to the Pi.

---

The original project's readme follows. Some of it doesn't apply to this edition: the app already serves your whole network (no need to edit `server/index.js`), API keys are no longer readable from the settings page, and setup on the Pi is covered above.


# Pi Weather Station

This is a weather station designed to be used with a Raspberry Pi on the official 7" 800x480 touchscreen.

![pws-screenshot3](https://user-images.githubusercontent.com/15202038/91359998-4625bb80-e7bb-11ea-937e-c87eede41f35.JPG)

The weather station will require you to have API keys from [Mapbox](https://www.mapbox.com/) and [Tomorrow.io (v4)](https://www.tomorrow.io/). Optionally, you can use an API key from [LocationIQ](https://locationiq.com/) to preform reverse geocoding.

Weather maps are provided by the [RainViewer](https://www.rainviewer.com/) API, which generously does not require an [API key](https://www.rainviewer.com/api.html).

Sunrise and Sunset times are provided by [Sunrise-Sunset](https://sunrise-sunset.org/), which generously does not require an [API key](https://sunrise-sunset.org/api).

See it in action [here](https://www.youtube.com/watch?v=dvM6cyqYSw8).

> Be mindful of the plan limits for your API keys and understand the terms of each provider, as scrolling around the map and selecting different locations will incur API calls for every location. Additionally, the weather station will periodically make additional api calls to get weather updates throughout the day.

# v3.0.2

05-04-2026: Updated to use latest [Tomorrow.io](https://www.tomorrow.io/) API, other bug fixes

# v2.0.0

1-22-2021: Now uses the [Tomorrow.io](https://www.tomorrow.io/) (formerly ClimaCell) API v4. For ClimaCell API v3 keys, use [Pi Weather Station v1](https://github.com/elewin/pi-weather-station/releases/tag/v1.0).

# Setup

> You will need to have [Node.js](https://nodejs.org/) installed.

To install, clone the repo and run

    $ npm install

Start the server with

    $ npm start

Now set point your browser to `http://localhost:8080` and put it in full screen mode (`F11` in Chromium).

## Access from another machine

It's possible to access the app from another machine, but beware that by doing so you'll be exposing the app to your entire network, and someone else could potentially access the app and retreive your API keys from the settings page. By default the app is only accessible to `localhost`, but if you would like to open it up to your network (at your own risk!), open `/server/index.js` and remove `"localhost"` from the line that contains:

```js
app.listen(PORT, "localhost", async () => {
```

so that it becomes:

```js
app.listen(PORT, async () => {
```

The server will now serve the app across your network.

# Settings

- Your API keys are saved locally (in plain text) to `settings.json`.
- The server will attempt to get your default location, but if it cannot or you wish to choose a different default location, enter the latitude and longitude under `Custom Latitude` and `Custom Longitude` in settings, which can be accessed by tapping the gear button in the lower right hand corner.
- To hide the mouse cursor when using a touch screen, set `Hide Mouse` to `On`.

# Thanks

Thanks to thicla01 for the label size bug fix, and dagent23 for tile layer fixes

# License

The MIT License (MIT)

Copyright (c) 2020 Eric Lewin

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
