# Changelog

All notable changes to this kiosk edition of Pi Weather Station.
Versions before 3.1.0 are [elewin/pi-weather-station](https://github.com/elewin/pi-weather-station).

## [3.3.0] - 2026-11-30

### Added
- **Today at a glance:** one plain-words line under the current conditions, built from the hourly forecast. No extra API calls.
  - Daytime: e.g. *"High 78° at 3 PM · rain 2–6 PM (70%) · gusts to 40 mph"*.
  - From 5 PM: e.g. *"Tonight: low 42° · clear · no rain"*.
  - Mentions rain or snow (snow when it's at or below freezing), breezy or gusty wind, and otherwise says it's a quiet day.
  - Follows your °F/°C, mph/m/s and 12/24-hour settings. Busy days may wrap to a second line, never more.
- **Sun arc:** under the clock, an arc from sunrise to sunset shows where the sun is now, plus "4 h 40 m daylight left". After sunset it shows "Sunrise in ~11 h 6 m".
- **Moon phase:** the moon's shape (28 steps), phase name and % lit, next to the sun line.
  - Calculated on the device from sun and moon positions (no internet).
  - Checked against an astronomy library: within 2% over 2026, with phase names on the right days.

### Changed
- The 4 charts are 12 px shorter each (73 px) to make room. The clock area now sizes to its contents.

### Fixed
- Sunrise/sunset is requested for the device's own date. Without it, the service could answer with the UTC date, which in Arizona is already tomorrow from 5 PM. That made the night icon (and now the sun arc) switch early near sunset.

## [3.2.0] - 2026-11-30

### Added
- **Tap an NWS alert to read it in full.** Tapping the banner opens the alert over the map and shows:
  - event, severity, urgency and certainty
  - affected areas, start and end time
  - headline and the full NWS description
  - "What to do" instructions
  - issuing office
- With several alerts, **‹ ›** page through them ("2 of 3", most severe first). The view opens on whichever alert the banner was showing.
- Large **▲ ▼** buttons scroll long text, since drag-scrolling is unreliable on the kiosk touchscreen.
- The banner stops rotating while the view is open, and shows the same alert when it closes.
- The view closes with ✕, after 2 minutes untouched, or by itself when the alert being read expires.

### Changed
- The Pi now keeps each alert's full text (description, instructions, areas, onset, urgency, certainty) from the same NWS request. There are no extra calls.
- The alert banner now accepts taps. Before, taps went through it to the map.

## [3.1.1] - 2026-11-30

### Added
- **System info screen.** Open it with the ⓘ button next to the gear, or at `http://<pi-address>:8080/status` from any browser. It shows:
  - machine name, uptime, per-core CPU and load, temperature
  - memory, swap, disk
  - throttling and under-voltage decoded into plain words
  - IP address and Wi-Fi signal
  - logged-in users
  - weather API calls used this hour and today

  It refreshes every 5 seconds only while open, makes no weather API calls, and is read-only (no PIN).
- New read-only `/system` endpoint (`server/systemInfo.js`).
- Readme: Wi-Fi power-saving setup step, "Updating" and "Troubleshooting" sections.

### Removed
- `Docker Image` folder and its readme section. That image (`seanriggs/pi-weather-station`, Node 12) runs the original app, not this kiosk edition, so it was misleading here.
- Unused code from the original app: the old `DailyChart` and `HourlyChart` (replaced by the toggle charts), `CurrentWeather/openweathermap_index.js` (from the OpenWeatherMap days), the never-drawn OpenWeatherMap `WeatherLayer` overlay (which would have sent the Tomorrow.io key to OpenWeatherMap if switched on), and an unused settings import in the server.

### Fixed
- Logged-in users now read correctly on Debian 13. It prints SSH logins as two words (`sshd pts/0`), which shifted the columns.

## [3.1.0] - 2026-11-30

First release of the kiosk edition, built on elewin v3.0.2.

### Added
- **Pi-side weather cache.** The Pi fetches on a fixed schedule and serves every screen from the cache; browsers never call Tomorrow.io directly.
  - Current conditions every 5 minutes (:00, :05 … :55), hourly every hour, daily every 6 hours.
  - Budget guard: stops at 22 calls/hour and 470/day (Tomorrow.io free plan is 25/500). Normal use is about 13/hour.
  - Survives restarts (`weather-cache.json`); a tapped location is fetched on demand and kept for 10 minutes.
- **NWS alerts banner** (api.weather.gov, US only, no key).
  - Sorted by severity, rotating 12 s for Extreme/Severe and 5 s for others; Extreme and Severe pulse.
  - Checked every 5 minutes, and every minute while an alert is active, then back to the 5-minute schedule. Expired alerts drop off on time.
- **Four charts**, each toggling between 24 hours and 5 days (tap, or automatic every 20 s):
  - temperature/precipitation
  - dew point/humidity
  - wind/gusts
  - UV/cloud cover
- Feels-like temperature and UV index badge (Low / Mod / High / V High / Extreme).
- Radar legend (RainViewer Universal Blue) and chart legends.
- **Settings PIN.** 4-digit on-screen keypad. 5 wrong tries lock the keypad for 5 minutes, and closing settings locks it again. The PIN is stored hashed (scrypt + salt) in `settings-auth.json` and set over SSH with `node server/setPin.js`.
- "Show weather here?" confirm box on map taps: the pin moves (and API calls happen) only after ✓. It closes by itself after 5 s.
- Readme: kiosk setup guide for Raspberry Pi OS Lite (Trixie), Openbox + surf, systemd service.

### Changed
- The server listens on the whole network (port 8080) instead of `localhost` only, for kiosk and remote viewing.
- Tomorrow.io and LocationIQ keys are no longer sent to browsers: they show as `••••••••`, and saving with the dots keeps the stored key. Reverse geocoding goes through the Pi (`/reverse-geo`).
- Map tiles load more lightly (`keepBuffer: 1`, update when idle) for the Pi Zero 2 W's 512 MB of RAM.
- The app's own files are served `Cache-Control: no-store`, so the kiosk browser never shows a stale page after an update.

### Security
- The server refuses all settings changes (POST/PUT/PATCH/DELETE) without an unlock token once a PIN is set.
- `settings.json`, `settings-auth.json` and `weather-cache.json` are written readable by their owner only (mode 600).
- `.gitignore` covers the keys, the PIN hash, the weather cache and local backups.

### Fixed
- Changing the map position no longer fetches the weather twice.
- NWS alerts that expire between checks are removed on time.

## [3.0.2] - 2026-05-04 (elewin)
- Updated to use the latest [Tomorrow.io](https://www.tomorrow.io/) API, other bug fixes.

## [2.0.0] - 2021-01-22 (elewin)
- Now uses the [Tomorrow.io](https://www.tomorrow.io/) (formerly ClimaCell) API v4. For ClimaCell API v3 keys, use [Pi Weather Station v1](https://github.com/elewin/pi-weather-station/releases/tag/v1.0).

Earlier history: see the original project, [elewin/pi-weather-station](https://github.com/elewin/pi-weather-station).
