# Changelog — Pi Weather Station Kiosk Edition

All notable changes to this project are documented in this file. Entries are organized by date and component. The most recent changes appear first.

---

## [2026-12-25]

### Overview

Version 3.34.0: a line under the sun arc shows how much daylight today has gained or lost since yesterday.

---

### Daylight Gained or Lost (SunRiseSet) — 3.34.0

#### Improvements

**1. Gaining or Losing Daylight**

- New line under the sun arc: "▲ Gaining 10 s/day" from winter to summer, "▼ Losing 2 m 2 s/day" from summer to winter, and "Shortest day of the year" or "Longest day of the year" on the solstices, for that one day. It reads by the arrow and the word, not by colour.
- The sunrise/sunset service only gives today's times, so the change is calculated in the page from the date and the latitude and longitude. No API calls. It goes by the place on the map, like the sunrise and sunset times, and is worked out again once a minute with the rest of the sun and moon rows.
- Near the poles, when the sun does not rise or does not set, the line is left out.
- The line takes 15 px: the sections below move down and each of the three charts gives up 5 px (71 to 66 px at 1024 × 600). Beside the arc there was not enough room; the sunrise time wrapped onto two lines.
- New file `client/src/services/daylight.js`, with its own sun position. The one in `moon.js` is for the sky of the year 2000, which put the shortest day on Dec 22 instead of Dec 21, 2026 (found in testing). The moon phase does not need that accuracy and is unchanged.

#### Testing

- Compared with the Astral astronomy library for San Tan Valley, every day of 2027: within 0.4 s.
- 3 new tests in `test/daylight.test.js`: solstices, both halves of the year, south of the equator, near the poles. `npm test` passes (31 of 31).
- In a real browser with a pretend weather service, dark and light mode at 1024 × 600, and six other window sizes from 700 × 480 to 1920 × 1080: nothing cut off or wrapped, no page errors.
- Confirmed on the Pi on Dec 25, 2026, with a screenshot of the kiosk: "▲ Gaining 10 s/day" under the arc, the times on one line each, and all three charts clear of the buttons with the two-line frost risk note showing.

---

## [2026-12-23]

### Overview

Version 3.33.0: the right-hand panel stands out more, with a bold coloured temperature, filled chart lines, icons in the glance line, richer skies and card-style panels. Idle CPU use is the same as 3.32.0. Version 3.33.1: the warning frame no longer covers the bottom of the button row.

---

### Warning Frame and Button Row (App, AlertBanner) — 3.33.1

#### Bug Fixes

**1. Buttons Cut Off by the Warning Frame**

- Seen on Dec 23, 2026 during a Freeze Warning: the frame hid the bottom of the six buttons under the side panel. The frame is drawn over the outer 10 px of the screen (8 px colour, 2 px white line) and nothing made room for it, since 3.12.0.
- While the frame is up, the side panel now ends 10 px higher, so the whole row sits above it. Each of the three charts gives up about 4 px. The panel returns to full height when the last warning ends. With no warning the layout is unchanged.

#### Testing

- In a real browser at 1024 × 600 with a pretend Freeze Warning: icons ended at 593.5 px before, behind the frame that starts at 590 px; now 583.5 px.
- Seven window sizes from 700 × 480 to 1920 × 1080, dark and light mode, with a warning and with a watch: buttons clear of the frame, charts clear of the buttons, no page errors. Also with the two-line frost risk note.
- A warning that ends while the page is open: the panel goes back to full height by itself.
- `npm test` passes.
- Confirmed on the Pi on Dec 23, 2026, with the Freeze Warning active: the whole button row shows above the frame.

---

### Right-Hand Panel Look (CurrentWeather, Glance, Charts, Sky Background) — 3.33.0

#### Improvements

**1. Temperature Colour**

- The big temperature was tinted only a little blue when cold and a little orange when hot. It now runs icy blue (20 °F and below), blue, white (62–68 °F), gold, orange and red-orange (110 °F and up), with darker shades in light mode.
- Blue to orange with no green, and the brightness changes along the way, so it reads with red-green colour blindness.

**2. Bigger, Bolder Temperature**

- 60 px in Rubik 500 (was 52 px in Rubik 300); stat labels slightly dimmer. 100° and up uses 52 px so "SW wind" and the other stats stay on one line each (found in testing: at 101° the wind label wrapped).
- Rubik 500 is now bundled (about 11 KB). The page's body text is set to 300 so everything else looks as before. Labels that already asked for 500 (the "24 Hour" chart titles, the alert detail) now show it, since before that weight was not loaded. Chart axis text stays 300.

**3. Chart Fills**

- A soft fade of the main line's colour under it, top to bottom of the plot. Made once per chart update (the charts have no animation).

**4. Glance Line Icons**

- A small icon in front of each part: thermometer, raindrop, snowflake, wind, cloud or clear sky, raindrops (monsoon), quake. Text colour, so they carry no colour meaning.

**5. Richer Skies and Card Panels**

- Deeper sky gradients (blue day, purple into orange at dawn and dusk, navy night). Panels are now cards, a little darker than the sky (lighter in light mode) with rounded corners, so the sky shows round them and text stays crisp.

**6. Number Fade**

- A changed number (temperature, rain, clouds, wind, humidity) fades in once over 0.4 s. Nothing runs between updates.

**7. Beat-the-Forecast Glow**

- The first time each day (9 AM – 7 PM) the temperature goes above today's forecast high, the number glows softly three times (about 4 s), then stays still. No glow with reduced motion.

#### Testing

- In a real browser at 1024 × 600 with a pretend weather service: day, dusk, night and light mode, at 101 °F, 69 °F and 34 °F, before and after screenshots compared.
- Glow: on at 86 °F against an 84 °F forecast high, gone by itself within 6 s; never on when the temperature is below the forecast high.
- Idle CPU over one minute in the browser, twice each: 3.32.0 256–295 ms, 3.33.0 261–270 ms (the same within noise).
- Lint: 54 warnings before and after (all old), no errors. `npm test` passes.

---

## [2026-12-20]

### Overview

Version 3.31.3: the weekly summary's counts survive a reboot. Version 3.31.4: the radar stays in the right place in a smaller browser window. Version 3.32.0: the NWS alert banner puts alerts of the same kind together and shows when each one starts.

---

### NWS Alert Banner (AlertBanner) — 3.32.0

#### Improvements

**1. Same Alert Shown Three Times**

- The NWS issued three Freeze Watches for Northwest Pinal County on Dec 20, 2026, one for each night (Tue night, Wed night and Thu night, midnight to 9 AM). They are separate alerts (VTEC FZ.A.0005, 0006 and 0007, separate ids, no references between them), so the banner showed "Freeze Watch, Until Wed 9:00 AM" three times as "1 of 3", "2 of 3", "3 of 3".
- Alerts with the same event, issuing office and severity are now one banner entry. The full view (tap to read) still pages through each one, ‹ 1 of 3 ›.
- A merged entry pulses while any of its alerts is still within the Alert & frost pulse time, so a newly added night pulses again.

**2. Alerts in Time Order**

- Alerts of the same severity kept the NWS order, which was Wed, Fri, Thu for the three watches. They are now sorted by start time (most severe first, as before). Inside a merged entry, and in the full view, the nights run in order.

**3. Start Time on the Banner**

- The banner's second line only gave the end time, so alerts that had not started looked alike. It now gives when the alert is in force and the time to its start, or to its end once it has started:
  - Several: "Wed, Thu, Fri · 12:00 AM – 9:00 AM · starts in 2 d 4 h" (or "2 times: Wed 12:00 AM – Thu 10:00 AM · …" when the hours differ)
  - One, not started: "Wed 12:00 AM – 9:00 AM · starts in 2 d 4 h"
  - One, in force: "Until Wed 9:00 AM · ends in 6 h 0 m" (as before)
- New file `client/src/components/AlertBanner/group.js`. The server, `/alerts`, the `[nws]` log, the day log, the weekly report, the warning frame and the full view are unchanged.

#### Testing

- 12 checks of the grouping and the banner text: the three real watches (before they start, during the first night, after it), one alert not started and in force, one crossing midnight, no times, mixed severities, and different hours. All pass.
- In a real browser at 1024 × 600 with a pretend NWS feed copied from the Pi's: 3.31.4 shows "Until Wed 9:00 AM · ends in 2 d 13 h … 1 of 3"; 3.32.0 shows one entry with the line above, and the full view goes Wed, Thu, Fri. With a Wind Advisory added: "1 of 2", Freeze Watch first.
- `npm test`: pass 28, fail 0 (the README said 24; corrected).
- Confirmed on the Pi (Dec 21, 2026): v3.32.0 running, kiosk loaded the new page at 3:02 AM. Overnight the NWS reissued the three watches with new ids (logged as three NEW and three ENDED at 1:42 AM, same nights). The owner checked the kiosk: one Freeze Watch banner with no "1 of 3", and the full view pages Wed Dec 23, Thu Dec 24, Fri Dec 25, each 12:00 AM to 9:00 AM.

---

### Map (WeatherMap) — 3.31.4

#### Bug Fixes

**1. Radar in the Wrong Place in a Smaller Window**

- With the radar animation playing, making the browser window smaller put the radar in the wrong place and at the wrong size. The kiosk was not affected.
- The map is zoomed to keep the chosen area in view, which can give an in-between zoom such as 2.75. Leaflet rounds it when it places the tiles, but not when a layer gets a new address, as on every animation frame. The radar then asked for level 2.75, and RainViewer sends level 2 pictures for that (checked on the Pi: same size and checksum).
- The level is now always rounded.

**2. Chosen Area Not Shown After a Refresh**

- The fit to the window ran 0.3 seconds after the page opened. If the Pi took longer to answer, the map was not there yet, and it stayed at the zoom of the larger window. This is also why a refresh seemed to cure the radar.
- The fit now waits for the map. A refresh of a small window shows the whole chosen area.

#### Testing

- 86 checks in a real browser with pretend map and radar pictures: 5 window sizes, animation on and off, the Pi answering at once and after 0.9 and 2.5 seconds, shrink, refresh, maximize, and the saved view. All pass; 3.31.3 fails 26 of them.
- Kiosk size (1024 × 600): same map, same radar level and same number of map tiles as before.
- Confirmed on the Pi (Dec 20, 2026): the owner checked the radar in a smaller browser window on the PC. Kiosk page loaded normally. A tab left open since before the update must be refreshed once to get the fix.

---

### Weekly Summary (App) — 3.31.3

#### Bug Fixes

**1. Too Few Calls, App Starts and Emails on Days With a Reboot**

- The first weekly summary showed 316 weather calls for Thursday, but 75 for Friday and 214 for Saturday. No calls were missed: the day was counted from the log at midnight, and the Pi's log is kept in memory, so a reboot had cleared everything before it.
- Scheduled calls and app starts are now counted as they happen, and emails every 10 minutes. They are saved with the day's temperatures in `weather-history.json`, so a reboot loses 10 minutes at most.
- After an app restart without a reboot, the few counts not yet saved are read from the log, so nothing is lost or counted twice.
- The first start of this version counts the day so far from the log. The missing counts of Dec 18 and 19 cannot be recovered.

#### Testing

- 4 new tests (28 in all): reboot mid-day, app restart, first start after the update, and midnight.
- Confirmed on the Pi (Dec 20, 2026): the first start picked up the whole morning from the log (114 current calls). After a reboot the counts carried on to 116, with 3 app starts and 5 emails, while the log itself held only 2 checks.

---

## [2026-12-19]

### Overview

Version 3.31.1: scheduled screenshots go by the time of day. Version 3.31.2: no more black screenshot when the screen is just waking up.

---

### Scheduled Screenshots (App) — 3.31.2

#### Bug Fixes

**1. Black Screenshot When the Screen Had Just Come On**

- The 5:00 AM screenshot of Dec 19 was black (10 KB instead of about 110 KB): the screen came on in the same minute, and the picture was taken before it was awake.
- Measured on the Pi: 10 KB with the screen off and right after turning it on, 109 KB after 3 seconds.
- A picture that looks blank is now taken again 10 seconds later, up to 3 times in all. If the screen really is off, the black picture is sent, and the email says so.

**2. The Same Screenshot Could Be Sent Twice**

- The check that runs every minute did not wait for the one before it. With a slow email, a second one could start and send the screenshot again. Only one check runs at a time now.

#### Testing

- 2 new tests (24 in all): screen waking up, and screen really off. They also fail if a screenshot is sent twice.
- On the Pi, Dec 19–25, 2026: the screenshots checked (scheduled, after a restart, and Take & send now) all showed the full screen. None came out black, so the retake itself has only been seen in the automatic tests.

---

### Scheduled Screenshots (App) — 3.31.1

#### Bug Fixes

**1. Screenshot Times Moved With the Screen's On Time**

- The hours were counted from the time the screen comes on. With the screen on at 5 AM, every 6 hours gave 5 AM, 11 AM and 5 PM.
- They are now counted from midnight: every 6 hours is 6 AM, noon and 6 PM, whatever the screen times are. Hours with the screen off are still skipped.
- Other choices move too: every 4 hours is now 8 AM, noon, 4 PM, 8 PM; every 8 hours 8 AM, 4 PM; every 12 hours noon only (midnight too with Always on).

#### Testing

- New test for all the choices; it fails with the old rule. All 22 tests pass.
- Confirmed on the Pi on Dec 19–20, 2026: sent at noon, 6 PM and 6 AM, with none at 5 AM, 11 AM or 5 PM.

---

## [2026-12-18]

### Overview

Version 3.29.1: the radar legend stays in view in a short browser window. Version 3.29.2 removes unused code and packages. Version 3.30.0 is a best-practice review: a stuck weather call no longer stops the updates, a damaged settings file no longer crashes the server, server packages updated, map files and font served from the Pi, and automatic tests. Version 3.31.0 can email a screenshot after a Pi reboot or app restart. Also the first night with all of yesterday's changes: checked in the morning; Node.js updated by hand; README: how to update Node.js.

---

### Scheduled Screenshots (App) — 3.31.0

#### New Features

**1. A Screenshot After a Restart**

- Settings → SCREENSHOTS has a new choice, **Also send one after a restart**: Off, Pi reboot (default), or Pi reboot or app restart. The subject says which it was and when. The scheduled hours do not move.
- It waits until the kiosk page has been loaded for a minute, sends one email when a due hour is close, and sends nothing while the screen is off or screenshots are Off. App restarts send at most one email in 30 minutes.
- A reboot is recognized by the boot ID that Linux makes at every start.

#### Bug Fixes

- A scheduled screenshot due right after a reboot did not wait for the page and could show it half loaded. It now waits for the restart screenshot, when that is on.

#### Testing

- 8 new tests (21 in all) with a pretend camera and mail program: reboot, app restart, page not loading, 30-minute limit, screen off, crash before the email, failed send, due hour close by.
- Settings page checked at 1024 × 600: the new row fits.
- Confirmed on the Pi on Dec 19–20, 2026: one screenshot sent after a Pi reboot and one after an app restart, both showing the full weather screen.

---

### Server (App) — 3.30.0

#### Bug Fixes

**1. One Weather Call That Never Answered Stopped Everything**

- The Tomorrow.io request had no time limit. If a call was accepted but never answered, the weather updates and the 5-minute NWS alert checks stopped until a restart.
- Tomorrow.io and the location lookup (ipapi.co) now give up after 20 seconds, and the next update runs as usual.

**2. A Damaged settings.json Crashed the Server**

- `settings.json` was written in place, so a power cut during a save could leave half a file, and the next settings change then crashed the server.
- It is now written to a temporary file and swapped in. A file that cannot be read gives an error instead of a crash.

#### Changes

- **Other websites:** removed the `cors` package, which let any web page open on the home network read `/settings` (home location, Mapbox token). The app's own page does not need it.
- **Packages:** axios 0.19.2 to 1.22.0, express 4.17.1 to 4.22.3, body-parser 1.19.0 to 1.20.9. `npm audit` on the server went from 10 known problems to 0. The Pi needs `npm ci --omit=dev` once.
- **Removed `open`:** it tried to open a browser when the server started; the kiosk starts its own.

---

### Page (App) — 3.30.0

#### Changes

- The map styles and the Rubik font are now part of the page. Before, they came from unpkg.com and Google Fonts, with an old Leaflet 1.6.0 that the page did not use (it has 1.9.4 built in). Without those sites the map tiles and home pin did not draw correctly.
- Leaflet 1.9's blending of map tiles is turned off, to spare the Pi the extra drawing.

---

### Tests, Service and README — 3.30.0

#### Changes

- **Tests:** `npm test` runs 13 tests (weather schedule, settings, PIN, hidden keys, every address, email list, screen hours and more). GitHub runs them on every push.
- **Service:** `RestartSec=5`, so a fault cannot cause a rapid restart loop. README: how to add it to an existing install.
- **README:** `npm ci` instead of `npm install`; the introduction now says the Mapbox token is the one key that browsers see.

#### Testing

- All 13 tests pass on Node.js 26.15.1 (the Pi's version) and 22. With the old faults put back, the matching tests fail.
- Page at 1024 × 600, old and new compared: the same apart from the map credit line (about 1 px taller) and the "Show weather here?" box (about 2 px shorter). With outside map and font sites blocked, the new page still draws its map layout, pin and font.
- Confirmed on the Pi: updated Dec 18 at 11:06 AM, started with no errors, normal weather update at 11:10; kiosk screen and settings checked.

---

### Page and Server (clean-up) — 3.29.2

#### Changes

- Removed code, styles and packages that nothing used: `convertLength`, `capitalizeFirstLetter`, `getCoordsFromBrowser`, `RAIN_GROUPS`, the old legend, stat and chart error styles, the commented-out livereload block, and the `livereload`, `connect-livereload` and `@iconify/icons-bx` packages. No change on screen.

#### Testing

- The built page differs from 3.29.1 only by the removed styles; same layout at nine window sizes; the server starts from a clean install.

---

### Page (App) — 3.29.1

#### Bug Fixes

**1. Radar Legend Cut Off in a Short Browser Window**

- In a window less than about 600 px tall, the scaled-down side panel still took up its full 600 px in the layout. This stretched the map past the bottom of the window and cut off the radar legend.
- The map now stops at the window edge.

#### Testing

- 958 × 496, 1024 × 500, 700 × 480 and 600 × 480: legend cut off before, in view now. 860 × 780, 1200 × 1100, 1920 × 950, 1920 × 1080 and the kiosk's 1024 × 600: same layout as before.
- Confirmed in Chrome on the PC.

---

### Findings and Pi Setup

#### Confirmed on the Pi

- **Screen:** the app switched it off at 11:00 PM and on at 6:00 AM (`[screen-power]`). The two old crontab `xset` lines were still there and also ran; removed this morning (backup in `~/crontab.backup`), leaving `MAILTO=` and the 3:02 AM browser restart.
- **First day record:** Dec 17 closed at 12:01 AM: low 3.1 °C, high 21.6 °C, 316 scheduled calls (a full day), 16 emails sent and 5 failed (the tests of Dec 17).
- **Problem emails:** one real one: memory available fell to 49 MB at 1:11 AM (limit 50 MB) and was back at 1:21; both emails arrived. Left as is; to be watched over the next nights before changing the limit or the browser restart time.
- **Automatic updates:** the 5:12–5:19 AM run installed bluez, cups-browsed, cups-filters, cups-filters-core-drivers, gstreamer1.0-plugins-bad, libbluetooth3, libcupsfilters1t64, libfontembed1t64, libgstreamer-plugins-bad1.0-0, libtalloc2 and libwbclient0, and emailed the report at 5:19; no reboot needed.
- **Scheduled screenshot:** the 6:00 AM email was the day's first screenshot (107 KB), sent 2 seconds after the screen came on.
- **Printing and Bluetooth:** `cups` and `cups-browsed` are inactive; `bluetoothd` is active but used 0 MB of RAM (all in swap). Not worth turning off for memory.

#### Changes

**1. Node.js Updated by Hand**

- One update was left waiting: `nodejs` 26.15.0 to 26.15.1 from NodeSource, which is left out of automatic updates on purpose. Installed with `sudo apt install nodejs`, then `sudo systemctl restart pi-weather`; `node -v` gave v26.15.1 and the app started at 6:54:40 with no errors.
- README (Automatic Pi Updates): how to spot a new Node.js, update it and check it.

---

## [2026-12-17]

### Overview

Versions 3.23.0 to 3.29.0. The Pi emails a daily health report at a time set in Settings, and the automatic-update settings can be changed from Settings too. In 3.24.0 both emails can go to up to 5 addresses. In 3.25.0 the Pi can email a screenshot of the kiosk screen every few hours, and add the latest one to the daily report. In 3.26.0 the info screen and /status show whether email is active and the last send. In 3.27.0 the daily report gets a throttling line, the API calls by kind, and an email section. In 3.28.0 the Pi emails a problem as soon as it starts (and when it clears), and a weekly summary. In 3.29.0 the screen's off and on times are set in Settings instead of the crontab. Also confirmed this morning: the first automatic update run worked (5:05:51–5:06:21 AM, 30 seconds, all five origins, nothing to install, no reboot, no email as expected).

---

### Page and Server (ScreenPage, screenPower, screenshots) — 3.29.0

#### Changes

**1. Screen Off and On From Settings**

- New Settings → SCREEN page: Schedule or Always on; off and on times in half-hour steps (may cross midnight; default 11:00 PM and 6:00 AM); Turn off now / Turn on now (until the next switch time).
- New `server/screenPower.js` runs the same `xset` commands the crontab did, as the weather user on `:0` (no sudo). It checks once a minute but only acts at the switch times, so a tap at night is not undone; if the app starts inside the off hours it turns the screen off then (before, a night reboot left it on until 11 PM). Saving new times applies them at once if the screen should change.
- The two crontab `xset` lines are no longer needed: the README shows how to remove them with a backup.

**2. Screenshots Follow the Screen Hours**

- The fixed 6 AM to 11 PM in `screenshots.js` is gone: shots run every N hours from the on time while the screen is on (Always on: from 6 AM round the clock), and the SCREENSHOTS page lists the times worked out on the Pi. With the default hours nothing changes (every 1 to 12 hours: the same hours as before).

#### Testing

- Before building: on the Pi, `env -i DISPLAY=:0 XAUTHORITY=/home/weather/.Xauthority /usr/bin/xset q` worked (DPMS block, "Disabled" in the day, "Off: 120" from the night command).
- With a stand-in xset recording each call: nothing at a start in the on hours or between switch times; at the off time `+dpms`, `dpms 0 0 120`, `dpms force off`; at the on time `dpms force on`, `-dpms`; Always on never switched off; a fresh start inside the off hours switched it off. 22:59 on, 23:00 off, 05:59 off, 06:00 on.
- Settings: times not on the half hour, an unknown mode and equal times refused; off 8 PM / on 7:30 AM moved screenshots every 3 h to 8, 11, 14, 17 and the SCREENSHOTS page got them; saving right after a start in the on hours touched nothing. Turn off/on now worked; an xset failure showed its reason on the page (HTTP 502).
- Page at 1024 × 600: the main Settings row (HIDE MOUSE, EMAIL & UPDATES, SCREENSHOTS, SCREEN, SAVE) and the SCREEN page fit; no page errors.

---

### Page (MailPage) — 3.28.1

#### Bug Fixes

- Settings → EMAIL & UPDATES: Daily health email showed OFF · ON while every other on/off row shows ON · OFF. Now ON · OFF like the rest (display only; the setting is unchanged). Rows with more than two choices keep OFF first.

---

### Page and Server (problemAlerts, dayLog, weeklyReport, MailPage, mailSettings) — 3.28.0

#### Changes

**1. Problem Emails**

- New `server/problemAlerts.js`: a check every 10 minutes using only cheap readings. Lasting problems (75 °C, throttling now, under 50 MB free, disk 90%, weather 30 min old, the day's calls used up) get one email when they start and one when they clear; one-off events (a new since-boot throttling flag, a crash restart, an out-of-memory kill, an update-run error, a failed email) one each. Several at once in one email. `problem-status.json` remembers what was told; the first check only notes the counters. A failed send is tried again after an hour.

**2. Weekly Summary**

- New `server/dayLog.js`: one record per day in `weather-history.json` (14 kept). Samples every 10 minutes what the app already has (home's low and high so far, worst AQI, alerts in force, a start that day); closes the day just after midnight with one read of that day's app log, msmtp's log and the update log. Saved after every sample, so restarts and reboots keep it. Not relying on the week-long system log: it only reaches back to the last boot, and automatic updates can now reboot.
- New `server/weeklyReport.js`: on the chosen weekday at the daily report's time, the week's weather (°F with °C), alerts, reboots, app starts, problem emails, updates, scheduled calls by day, and emails. Missing days say why.

**3. Settings**

- EMAIL & UPDATES gets Problem emails (On/Off) and Weekly summary (Off, SU to SA), and a Weekly test button. Stored in `mail-settings.json`; an older page that does not send them keeps what is saved.
- `weatherCache` gives `homeTrend()` and `activeAlertNames()` (no extra calls); `healthReport` exports `lastUpdateRun()`.

#### Bug Fixes

- The weekday row ran 50 px past the settings panel during testing: a minimum width is measured inside the padding and border. The weekday buttons now size to their text; the other ON/OFF rows keep their width.

#### Testing

- Before building: on the Pi the system log reached back to the Dec 9 boot (5 MB) and held 2015 ticks, 6 new alerts and 22 starts for the past 7 days.
- Settings: saved and read back; an old page body keeps them; a bad weekday and turning them on without an address refused.
- Problem emails: throttling (0x50005) gave one email with the problem and the new since-boot flags; two more checks while it lasted sent nothing; clearing it sent "OK again"; a failed email gave one email; each counted in the day record; a restart sent nothing again.
- Day close: the day in progress closed with its low and high, alert, worst AQI, 288/24/4 calls and emails; journalctl asked for exactly midnight to midnight, including Dec 31 to Jan 1.
- Weekly summary from a seeded week with one missing day: low 31°F (-1.1 °C → 30.9 °F) on the right day, alerts with their days, a reboot and its update, 1855 calls = 5 × 316 + 275 (average 309), 28 sent and 1 failed; days before the first record say "not recorded yet".
- Page at 1024 × 600: both Settings pages fit; no page errors.

---

### Server (healthReport, mailStatus) — 3.27.0

#### Changes

**1. Throttling on Its Own Line**

- Was part of the Temperature line. Now `Throttling   none since boot (0x0)`, or each problem in words with the code, e.g. `Under-voltage now, Throttled now, Under-voltage since boot, Throttled since boot (0x50005)`. Still listed under "needs attention".

**2. API Calls by Kind**

- `API calls` now says the count is since 5 PM (Tomorrow.io's day starts at midnight UTC) and adds this hour.
- `By kind`: since 5 PM, current, hourly, daily and other (start-ups or other places), from the app's `tick done (...)` lines; a call refused by the budget is not counted. Other = the day's count minus the scheduled calls (start-up fetches are not logged as ticks).
- `Last 24 h`: scheduled calls by kind, skipped calls, budget reached.

**3. Email Section**

- Status (active, sent and failed today), last send, and the last failure today when it is not the last send. From msmtp's log via `mailStatus.js` (now also gives the last failure); no addresses.
- "Needs attention" when email is not ready or an email failed today.

#### Testing

- Before building: on the Pi, the last 24 h of the app log held 264 `tick done (current)`, 20 `(current, hourly)`, 4 `(current, hourly, daily)` and 0 skipped.
- Counter on a synthetic day built the same way (Arizona time): current 288, hourly 24, daily 4 over 24 h; since 5 PM 203, 17, 3 = 223, the same as the Pi's day count at 9:50 AM. A budget skip lowers the count by one, a timed-out call does not (it was made); an unreadable log gives no rows.
- Full report with throttling 0x50005 and a failed email today: both under "needs attention", the throttling flags in words, the email failure with the address removed; the duplicate "Last failure" line left out when it is the last send. All-OK case: "none since boot (0x0)", no failure line.

---

### Pi Setup (msmtp, sudo, cron)

#### Changes

**1. Mail for Local Users Reaches the Owner**

- The new info screen block showed 1 failed send today. Cause: at 8:30:23 `sudo` mailed `root` about the `sudo -n` check that failed before the sudoers rule was installed; Verizon refused `root` as an address (`553`). Before msmtp, such mail went nowhere.
- `/etc/aliases` (`root:` and `default:` to the owner) with `aliases /etc/aliases` in `/etc/msmtprc`: the address was then right, but Verizon still refused the message (`554 6.6.0`).
- Tested header by header: `To: root` refused, a real `To:` accepted; then `From: root` refused (`550 Mailbox unavailable`), no `From:` accepted.
- Fixed at the source: `/etc/sudoers.d/mailto` (`Defaults mailto=...`, checked with `visudo -cf` before installing) and `MAILTO=` as the first crontab line (backup `~/crontab.backup`, the other three lines unchanged). And `set_from_header on` in `/etc/msmtprc`, so msmtp always writes the account address as the sender; the app's emails already used it.
- Checked: the `From: root` test then sent (9:47, `250`); a failed `sudo -n` sent its notice to the owner (9:48, `250`, `EX_OK`).
- README: these steps added to the email setup, with placeholder addresses.

---

### Page and Server (InfoScreen, mailStatus, systemInfo, info.sh) — 3.26.0

#### Changes

**1. Email Block on the Info Screen and /status**

- New EMAIL block beside UPDATES (both now half width, so the screen is no taller): **Status** "Active · 3 sent today, 0 failed" or "Not ready: <reason>"; **Last send** "9:26 AM · OK · 1 recipient · 137 KB" or "9:40 AM · FAILED: <reason>".
- New `server/mailStatus.js` reads msmtp's own log (`journalctl -t msmtp`, as the weather user in the adm group), so it covers every email: daily reports, screenshots, tests and the 5 AM update emails. Read at most once a minute (the screen asks every 5 s). `/system` gets an `email` field.
- No PIN on these pages, so no addresses: only how many recipients, and any address inside an error message becomes "(address)".
- `info.sh`: new Email line, in the Pi's local time.

#### Bug Fixes

- The info screen's two columns could grow past the screen when one line was very long (seen with a long email error): the whole grid slid off the right edge. The columns now stay half width and long lines end in "…".

#### Testing

- Before building: on the Pi, `journalctl -t msmtp -n 3 -o short-iso` worked without sudo and showed the line format (time with `-07:00`, recipients, mailsize, exitcode).
- With those three real lines plus one from the day before: "3 sent today, 0 failed", last send 9:26 AM, 1 recipient, 137 KB. With a failure whose message held an address: "3 sent today, 1 failed", "FAILED: recipient address (address) not accepted by the server", no "@" anywhere in `/system`. 10 requests read the log once.
- Info screen at 1024 × 600 with the Pi's four logged-in sessions: 22 px to spare, the same as before the block; the long failure text ends in "…" and nothing moves. `/status` at 1024 px: no sideways scrolling. `info.sh` shows 9:40 AM local time (first version showed UTC; fixed). No page errors.

---

### Page and Server (ScreenshotPage, screenshots, mailer, healthReport) — 3.25.0

#### Changes

**1. Scheduled Screenshots**

- New Settings → SCREENSHOTS page (its own button next to EMAIL & UPDATES): email a screenshot every 1, 2, 3, 4, 6, 8 or 12 hours, or Off; add the latest one to the daily health email; Take & send now. Behind the PIN, like the other settings pages.
- On the hour from 6 AM; none from 11 PM to 6 AM while the screen sleeps. Once per hour slot (`screenshot-status.json`), so a restart never sends it twice; a failed send is tried again after 5 minutes, within 15 minutes of the hour.
- New `server/screenshots.js`: `scrot` as the weather user (same user as the screen, `DISPLAY=:0`), at `nice 10`, JPEG quality 80. Only the latest picture is kept (`screenshot-latest.jpg`, mode 600, git-ignored). Under 20 KB is marked as looking blank.

**2. Daily Report With the Screenshot**

- With that option on, the daily health email gets a SCREENSHOT line and the picture: a fresh one in screen hours, otherwise the newest saved one with its time.

**3. One Mailer**

- New `server/mailer.js` sends every email (plain text, or multipart/mixed with base64 attachments in 76-character lines). The daily health email now uses it too; its own send code was removed.

#### Testing

- Before building: on the Pi, `env -i DISPLAY=:0 XAUTHORITY=/home/weather/.Xauthority /usr/bin/scrot -o -q 80 /tmp/kiosk-test.jpg` wrote a 113,854-byte JPEG, so the service can take shots without sudo.
- With a stand-in scrot: settings saved and refused correctly (missing field, 5 hours not a choice); every choice gives only hours from 6 AM to 10 PM. Take & send now: the email parsed with no defects, `To:` both addresses, the attached JPEG identical to the picture taken; a second one within 30 s refused.
- Schedule at 9:11 AM with every 3 h: the 9 AM shot sent once; not again after a restart. Blank picture: marked in the email. scrot failing: the reason shown on the page and saved; the next good one clears it.
- Daily report: SCREENSHOT line and the picture attached; at 11:30 PM the saved picture is used and no new shot is taken.
- Page at 1024 × 600: main Settings (now HIDE MOUSE, EMAIL & UPDATES, SCREENSHOTS, SAVE) and the SCREENSHOTS page fit; Save, Take & send now, Back work; EMAIL & UPDATES still opens; no page errors.

---

### Page and Server (MailPage, mailSettings, healthReport, pi-weather-updates) — 3.24.0

#### Changes

**1. Up to 5 Email Addresses**

- Settings → EMAIL & UPDATES takes a list separated by commas, e.g. `you@example.com, other@example.net`. Every address gets the daily health email and the Pi's update emails (one list for both, as with one address before).
- Each address is checked on its own (the same strict pattern as before), so only addresses and commas get through; more than 5, an empty part or anything that is not an address is refused with "Use up to 5 email addresses, separated by commas". Extra spaces and repeated addresses are tidied up when saved.
- `scripts/pi-weather-updates` accepts the same list (no spaces) for the `Mail` line. The installed copy must be installed again after this update.

#### Testing

- Before building: bsd-mailx (8.1.2-0.20220412cvs, the Pi's version) given `a@example.com,b@example.net` as one argument, the way unattended-upgrades calls it, wrote `To: a@example.com,b@example.net` and called `sendmail -i -t`, so msmtp sends to every address on that line. The daily report uses the same `sendmail -t` path.
- Helper: 1, 2 and 5 addresses written and read back by `apt-config`; 6 addresses, a trailing, leading or double comma, spaces, an injected command and a non-address refused.
- Server: a list with extra spaces and a repeat saved as `mike@example.net, WIFE@example.com`; 6 addresses and a bad one refused; the test email's `To:` line lists both addresses. Page at 1024 × 600 fits; no page errors.

#### Confirmed on the Pi (Dec 17)

- Updated, helper installed again, service restarted. Two addresses saved on the page; Send test email reached both.
- The update-email path (`sudo mail` with both addresses as one comma list, as unattended-upgrades sends) reached both.

---

### Page and Server (Settings, MailPage, mailSettings, healthReport, systemInfo, weatherCache, earthquakes) — 3.23.0

#### Changes

**1. Daily Health Email**

- New `server/healthReport.js`: once a day at the set time, a plain-text email with a status line (All OK, or what needs attention) and four sections: Pi, Weather app, Updates, Network and disk. It reads what the info screen shows plus log counts (restarts, out-of-memory kills, Wi-Fi driver messages, failed NWS checks, budget reached) and the result of the 5 AM update run.
- One a day: `health-report.json` remembers the day, so a restart never sends a second. If the Pi was off at that time it is sent within 3 hours of the set time, otherwise skipped. A failed send is tried again every 10 minutes; the reason is logged and shown on the settings page.
- Sent with sendmail (msmtp). Needs `/etc/msmtprc` readable by the weather user (`640 root:weather`).

**2. Settings → EMAIL & UPDATES**

- A button at the bottom of Settings opens a second page (the main page was full at 600 px): email address, daily health email on/off and time (half-hour steps), Pi update email (Off / When installed / Every run), automatic updates on/off, reboot after an update on/off, Send test email, Save. Behind the same PIN; every new route refuses without the unlock token.
- The address and time are kept in `mail-settings.json` (private, git-ignored), not `settings.json`: the main Save replaces that whole file, which would have wiped them.
- The update settings are changed through `scripts/pi-weather-updates`, installed root-owned at `/usr/local/sbin/pi-weather-updates`, with a sudoers rule that lets the weather user run only that script without a password. It accepts only fixed words and a checked address and writes only `20auto-upgrades` and `52unattended-upgrades-local` (via a temporary file, so apt never reads a half-written one). Without it the update choices are shown read-only with the reason.

**3. Small Server Additions**

- `systemInfo.collect()` (the `/system` data, unchanged reply), `weatherCache.lastUpdate()`, `earthquakes.getStatus()`.

#### Testing

- Helper as an ordinary user against a test folder: valid settings written and parsed by `apt-config`; bad words, bad and injected addresses, extra arguments refused; no temporary files left. Sudoers file: `visudo -c` parsed OK.
- Settings saves: bad address, missing address, bad time, bad mode and a header-injection address refused; an unchanged save does not run the helper; `mail-settings.json` mode 600.
- Schedule: sent once at the first check after the set time; not again after a restart the same day; a time more than 3 hours past skipped; a failing send logged with the retry time and shown on the page; a good test email clears the old failure note.
- Report with sample logs: run times "Dec 17 5:05 AM-5:06 AM: nothing to install"; with problems added (2 restarts, an out-of-memory kill, budget reached, 75 failed NWS checks, an update error, a reboot waiting) the subject reads "6 item(s) need attention" and each one is listed.
- Page at 1024 × 600: both pages fit; Save, Send test email and Back work; read-only state before setup shows the reasons; `/system` and `info.sh` unchanged; no page errors.

#### Confirmed on the Pi (Dec 17)

- One-time setup done: `/etc/msmtprc` `640 root:weather`, helper installed, sudoers rule `parsed OK`, and `sudo -k; sudo -n /usr/local/sbin/pi-weather-updates check` printed `ok`. The first check said "a password is required" because the sudoers step had been skipped; installing it fixed that.
- Test email at 8:35 AM arrived with real values: up 8 days, 55.3 °C, `0x0`, kiosk page 143 MB, 207/470 calls, 10 failed NWS checks in 24 h, last update run 5:05–5:06 AM with nothing to install, Wi-Fi −55 dBm, disk 20%. Log: `[report] test email sent (All OK)`.
- Daily report set to 7:00 AM; update email When installed (already set the night before); automatic updates and reboot on.

---

## [2026-12-16]

### Overview

No program change (still 3.22.1). A health check found the Pi and the app healthy. The Pi now installs its own system updates every morning, with an email report, and apt loads half as many package lists.

---

### Pi Setup (apt)

#### Changes

**1. 32-bit Package Lists Turned Off**

- Every repository was listed twice, arm64 and armhf (the Raspberry Pi OS 64-bit default), but 0 armhf packages were installed. `sudo dpkg --remove-architecture armhf`; `apt update` now fetches only the arm64 lists. Undo: `sudo dpkg --add-architecture armhf`.

**2. Waiting Updates Installed**

- 16 updates (8 security), among them network-manager and gstreamer; no reboot needed. The running kernel (6.18.65) was already the newest installed. Weather service, network and kiosk browser all running afterwards.

**3. Automatic Updates (unattended-upgrades)**

- Installed and switched on (`20auto-upgrades`). `52unattended-upgrades-local` adds the Raspberry Pi Foundation and trixie-updates origins (Debian's defaults leave out the Pi kernel, firmware and Pi packages), reboots right away only when an update asks for it (in the 5:00–5:20 AM run, screen off) and removes unused kernels. NodeSource (Node.js) is not included. Dry run confirmed all five origins.
- The dry run kept going over 15 minutes after printing the origins (state `D`, swap rising), and Ctrl+C did not stop it; it finished on its own. The first real run is to be checked the next morning.

**4. Email Reports**

- msmtp (sendmail) and bsd-mailx installed; `/etc/msmtprc` root-only (600). Report on change only. Test email delivered.

---

### Findings (no change made)

**1. Health Check (Dec 16, 1:56 PM)**

- Up 7 days, load 0.4–0.6, 49–51 °C, `0x0`, browser 165 MB (RAM + swap, restarted 3:02 AM), disk 17%, no failed services, no OOM kills, budget 277/470, 23 Wi-Fi driver messages (21 the day before). apt jobs at 4:25 AM (1 min) and 5:04 AM (5 min). A one-shot `top` showed the browser at 92%, but that is one very short sample (load 0.5).

**2. NWS Alert Checks Failing**

- Failed checks per day, Dec 9–16: 1, 6, 11, 29, 27, 24, 17, 7 (by 2 PM). Timeouts and 500/502/503 from the NWS; the last list is kept each time. Rising and falling with nothing changed on the Pi, so on the NWS side. Left as is.

---

## [2026-12-14]

### Overview

No program change (still 3.20.3). The Pi's own apt jobs now run at night, and what was learned from three days of watching the kiosk is written into the README: memory, temperature, the load from pulsing alerts, the Wi-Fi driver messages, and how accurate Tomorrow.io is against the nearest airport.

---

### Pi Setup (systemd timers)

#### Changes

**1. apt Jobs Moved to the Night**

- `apt-daily` (Debian's package-list download) ran 8:45–9:44 AM on Dec 12, load up to 5.7, and the NWS alerts request timed out at 9:21. Override `/etc/systemd/system/apt-daily.timer.d/night.conf`: daily 4:00 AM + up to 30 min. Ran 4:06 AM Dec 13 (32 s) and 4:25 AM Dec 14 (16 min).
- `apt-daily-upgrade` ran 6:28–7:40 AM on Dec 14, load 4.7 with `kswapd0` at 75%. It installs nothing here (`unattended-upgrades` is not installed), it only cleans up. Override `/etc/systemd/system/apt-daily-upgrade.timer.d/night.conf`: daily 5:00 AM + up to 20 min.
- Both after the update count (3:30–6 AM) and before the screen comes on at 6 AM. Undo: `sudo systemctl revert apt-daily.timer apt-daily-upgrade.timer`.

---

### Findings (no change made)

**1. Browser Memory Is Stable**

- Logged hourly Dec 11–12: the page process settles at 150–175 MB (RAM + swap) and does not keep growing. The 281 MB and load of about 2.8 seen on Dec 11 came from about 7 page reloads during that day's updates; the nightly 3:02 AM browser restart is enough.

**2. Pulsing Alert Banner Keeps the Load at About 2**

- A Freeze Watch (Severe) appeared at 12:15 AM Dec 12 (for Monday 2–9 AM; upgraded to a Freeze Warning on Dec 13). Load went from 0.4 to about 1.7–2 within the hour and stayed there until the alert ended, screen on or off: the banner's colour pulse makes surf and Xorg redraw continuously (surf: 205 min of CPU in 4 h). Memory stayed flat, the SD card was not involved (I/O wait 0–1%).
- Kept as is by choice ("I like it"); temperature watched instead. A "pulse 30 s, then solid; Watches never pulse" change is ready to build if summer heat warnings push the temperature up.

**3. Temperature**

- Hourly Dec 12–14: 54–73 °C, never throttled (`0x0`), always below the 80 °C limit.
- Correction (first written as "it follows the room more than the load"): the pulsing banner was the bigger factor. After the Freeze Warning ended at 9 AM Dec 14 the temperature fell from 62.3 °C (9 AM) to 51.0 °C (10 AM) and 47.8–48.9 °C through the afternoon, against about 70 °C at the same time on Dec 12–13 with the banner. The room adds a few degrees (Dec 12 night: 54 °C with the banner still on).

**After the Alert Ended (Dec 14, 1:45 PM)**

- Load 0.72–0.93 (about 2 during the alert), 48.9 °C, `0x0`. The rest of the load is zram swapping: swap 295 MB (277 MB stored in 43 MB of RAM with zstd, swappiness 180, zram only, nothing on the SD card). `kswapd0` showed 80% in `top` for a moment, but measured over a minute it used 5% of one core. Left as is; a lower swappiness or lz4 would only be worth trying if it were consistently 30% or more.

**4. Wi-Fi Driver Messages**

- `mmc1: Controller never released inhibit bit(s)` with `brcmfmac` errors are the Wi-Fi chip's internal link, not the SD card. 14 in 4½ days, 18 by Dec 14 morning (about 3 a day), no disconnects since boot, Wi-Fi power saving already off, signal 65. Normal for the Pi Zero 2 W.

**5. Tomorrow.io Against the Airport (KIWA, Phoenix-Mesa Gateway, about 8 mi NNW)**

- 15 matching hours Dec 11–12: average difference −0.3 °F, 14 of 15 within 2 °F, largest 3.4 °F (6:53 AM). Over 301 readings 5 min apart, 11 changes of 3 °F or more, biggest 5.1 °F (Dec 11 afternoon up to 7.7 °F). Accurate overall with occasional short jumps; the trend arrow already averages (3.18.0). The airport cannot replace Tomorrow.io: it reports about hourly and posts 1–2 h late.

**6. CPU Speed Mode**

- `ondemand` (Raspberry Pi default). Already runs at 1000 MHz when busy; `performance` would only add heat. Left as is.

---

## [2026-12-11]

### Overview

Versions 3.17.0, 3.17.1, 3.18.0, 3.18.1, 3.19.0, 3.20.0, 3.20.1, 3.20.2, 3.20.3, 3.20.4, 3.21.0, 3.21.1, 3.21.2, 3.22.0 and 3.22.1. Easier reading from across the room: the dew point / humidity chart is gone so the other three charts are taller, the 5-day charts name the days (Tue, Wed, Thu), and the stat labels and radar legend text are bigger. In 3.17.1 the temperature trend moved under the temperature, so the stats always fit, now at 12 px. In 3.18.0 the newest radar frame stays up longer, "Feels" shows only when it differs, the trend arrow is steadier and the home pin is smaller (smaller again in 3.18.1). In 3.19.0 the clock shows seconds. In 3.20.0 earthquakes appear on the map and in the glance line, and the side panel sizes itself on PC browsers (fixed for smaller windows in 3.20.1); in 3.20.2 the map keeps the chosen area at any window size (a closer fit in 3.20.3; in 3.20.4 no hairline lines, and the panel fits windows down to 600 px). In 3.21.0 the 5-day temperature chart shows the daily low as well as the high (the 24-hour chart too in 3.21.2), and in 3.21.1 mouse-over shows every value at that time. 3.22.0 adds a setting for how long alerts and the frost note pulse, and the place name and sunrise times now try again after a failed lookup; in 3.22.1 saving Settings no longer moves the map unless the home changed. Also confirmed on the Pi this morning: the 3.16.1 update count ran at 3:37 AM, and 3.17.0 was checked on the kiosk at 1:03 PM.

---

### Page (AppContext) — 3.22.1

#### Bug Fixes

**1. Saving Settings Moved the Map**

- Save always moved the map to the home location (as the arrow button does), even when the home had not changed, e.g. after only setting the pulse slider (Dec 15, 5:11 PM: the USA view slid so Arizona was centred). The map then saved that as the chosen area (3.20.2).
- Now Save moves the map only when the starting latitude or longitude changed.

#### Testing

- 1920 × 1080 with a USA view saved: Save with nothing changed: home pin and saved view unchanged. Save with latitude 34.5: map centred on the new home and saved. No page errors.

---

### Page and Server (Settings, AlertBanner, Glance, LocationName, WeatherInfo, settingsAuth) — 3.22.0

#### Changes

**1. Alert & Frost Pulse Setting**

- New Settings slider next to Radar Overlay: how long a Severe or Extreme alert banner and the glance line's "frost risk" note pulse after they first appear: Off, 30 sec, 1 min, 5 min, 15 min, 1 hour, Constant. Then they stay solid (banner in its colour, frost note light blue). Default Constant, as before. Stored per screen, like Radar Overlay: set the kiosk's on the kiosk.
- Why: a constant pulse keeps the browser redrawing on the Pi Zero, screen on or off. Freeze Watch/Warning banner Dec 12–14: load about 2, about 20 °C warmer. Frost note overnight Dec 14–15: surf 85% CPU with the radar stopped.
- Settings screen: the two sliders now sit side by side (one row each pushed "Hide Mouse" off the 600 px screen).

**2. Place Name and Sunrise/Sunset Try Again**

- The page looked these up once at load; if that failed (e.g. Dec 11, 4:14 PM, a slow minute right after a restart) the location line showed coordinates until the next reload, and the sunrise row disappeared for an hour.
- Now both try again after 2 min, then every 10 min, until they work. A failed hourly sunrise refresh keeps the last times instead of hiding the row.
- Server: a failed place-name lookup is logged, never with the key: `[geo] place name lookup failed (HTTP 503)`.

#### Testing

- Severe alert plus a frost morning ("frost risk this morning (low 31°)"): default and Constant pulse after 40 s and 2 h; Off never pulses; 30 sec pulses at start and is solid after 40 s (frost note stays light blue #b5d4f4).
- Slider: 7 steps with their names, saved; Settings screen 600/600 at kiosk size.
- Place-name lookup failing once: coordinates, then "San Tan Valley, Arizona" 2 min later; sunrise failing at load: row back 2 min later; a failed hourly refresh: row stays. Log line present. No page errors.

---

### Page (ToggleChart) — 3.21.2

#### Changes

**1. Low Line on the 24-Hour Temperature Chart Too**

- To match the 5-day chart: a flat dotted Low line at the lowest temperature in the 24-hour forecast. Legend "24 Hour — Temp ··· Low -- Precip". From the hourly data already shown, no extra calls. Hover box: "5a: Temp 40° · Low 37° · Precip 0%".

#### Testing

- Kiosk size, dark and light: 24 h Low flat at the lowest hour (37° in the test), 5 day unchanged; legends fit, panel 600/600. Hover, pause while hovering and touch taps as in 3.21.1. Saved data without daily lows: 24 h Low still shown, 5 day falls back to High and Precip. No page errors.

---

### Page (ToggleChart, WeatherInfo) — 3.21.1

#### Bug Fixes

**1. Chart Values on Mouse-Over Were Hard to Get**

- The hover box only opened exactly on a data point (no dots drawn, about a 1 px target), showed one line's value, and the charts could switch under the mouse every 20 s. The original `hoverMode: "index"` setting is not a Chart.js 2 option, so it never took effect.
- Now: point anywhere in a column for one line with every value at that time ("5a: Temp 40° · Precip 0%", "Thu: High 71° · Low 39° · Precip 0%"). One line because the charts are about 70 px tall on the kiosk layout; a 3–4 line box was cut off.
- The 24 h / 5 day switching pauses while a mouse is over a chart.
- Mouse only: a touchscreen tap also sends compatibility mouse events, which opened a box in testing; the chart now ignores those, so on the kiosk a tap only switches the chart.

#### Testing

- Kiosk size and 1920 × 1080, 24 h and 5 day: box shown with all values; at kiosk size it fits on every chart at left, middle and right (longest, wind: 255 of 265 px).
- Hovering 45 s: no switch; switched 21 s after the mouse left. Touch tap: switched, no box, timer kept running. No page errors.

---

### Page and Server (ToggleChart, weatherCache) — 3.21.0

#### Changes

**1. Daily Low on the 5-Day Temperature Chart**

- The 5-day chart showed only the daily high. It now has two lines: High (solid orange) and Low (dotted orange), plus Precip (dashed blue). Legend: "5 Day — High ··· Low -- Precip". The 24-hour chart keeps one line.
- Server: `temperatureMin` added to the 5-day request (same request, no extra call). Checked on the Pi first with one test request (HTTP 200 on the free plan): Dec 14–18 highs 57/65/71/69/67 °F, lows 33/35/39/38/41 °F; the existing daily "temperature" equals `temperatureMax`, so "High" is right.
- The left axis covers both lines (e.g. 30–80 °F instead of 55–75). Saved 5-day data from before the update has no lows: the chart then shows High and Precip only, until the next 5-day fetch (every 6 h).

#### Testing

- Kiosk size, dark and light, 24 hour and 5 day, with the Pi's real Dec 14 forecast: lines and dash styles right, legend fits the 265 px panel, panel 600/600, no page errors. Without lows (old saved data): as before.

---

### Page (App, WeatherMap) — 3.20.4

#### Bug Fixes

**1. Side Panel Cut Off in Windows Narrower Than 800 px**

- The page had a minimum width of 800 px (from the original layout), so in a narrower window its right side, the panel, went off screen; since 3.20.1 without a scrollbar (a 720 px window showed 160 of 240 px of the panel).
- Minimum width now 600 px; the panel already shrinks to fit (down to 75%).

**2. Hairline Lines Across the Map in a Smaller Window**

- Caused by 3.20.3: at quarter zoom steps the tiles are scaled and rounding left gaps where they meet, on the base map and the radar.
- At an in-between zoom only, each 512 px tile is drawn 1 px larger so neighbours overlap. At whole zoom steps (always on the kiosk) nothing changes.
- First version never switched on (the map is created after load); now uses the map's own zoom event.

#### Testing

- Width: 720, 640 and 600 px show the whole panel; 1024 × 600 (kiosk) unchanged.
- Strongest line across the map at a quarter step, brightness levels of 255: base map 2.1 (seams before); solid-colour radar at 50% and 100%: 0.8–1.4. Worst case, radar with see-through pixels: 4.3 (50%) and 8.3 (100%) where tiles overlap, so a faint hint is possible at soft rain edges in a smaller window. Full size: tiles stay 512 px, no change.
- Area test (Kansas corners) and kiosk views as before; no page errors.

---

### Page (WeatherMap) — 3.20.3

#### Changes

**1. Closer Fit in a Smaller Window**

- With whole zoom steps the fit could zoom out up to twice as far as needed (Mike's maximized Pennsylvania view went out 2 steps where about 1.2 were needed, showing Michigan to the Carolinas).
- Fitting the chosen area to another window size now uses quarter steps. Back at the size it was chosen at (and always on the kiosk), whole steps as before.

#### Testing

- Area chosen at 1920 × 1080 around Kansas: at 860 × 780 Kansas is 238 px wide (168 px with whole steps), all 4 corners in view, centred; back at 1920 × 1080 exactly as chosen. A drag in the small window is saved (zoom 5.5). Kiosk 1024 × 600: zoom 5, same positions after reload. No page errors.

---

### Page (WeatherMap) — 3.20.2

#### Changes

**1. The Map Keeps the Chosen Area at Any Window Size**

- The map remembered only its centre and zoom, so in a smaller browser window a full-USA view became Kansas, Nebraska and Oklahoma.
- It now also remembers the area on screen and the window size. When the window is a different size (on load or while resizing), it zooms to show that same area, centred. Whole zoom steps, so a smaller window may show some extra around it.
- At the same window size (always on the kiosk) the saved centre and zoom are used as before.
- The map's own moves for 1.5 s after loading or a resize are not saved, so resizing never replaces the area you chose. Found while testing: the map's resize event was being saved as a choice, so the first version never fitted.

#### Testing

- Area around Kansas chosen at 1920 × 1080 (markers at its 4 corners): all 4 in view at 860 × 780 (centred; before, half of Kansas was cut off), at 1200 × 1100, and back at 1920 × 1080 in exactly the first position (no drift). Saved view unchanged by resizing; a real drag afterwards is saved. Reloads at both sizes show the area.
- Kiosk 1024 × 600, old-style and new-style saved views: same zoom and positions after reload. No page errors.

---

### Page (App) — 3.20.1

#### Bug Fixes

**1. Charts Stretched Again in a Smaller Browser Window**

- In 3.20.0 the panel only grew; when a third of the window width was less than 300 px (e.g. an 860 × 780 window) it stayed at kiosk size but still filled the full height, so the charts stretched tall again.
- The panel now always keeps the kiosk's shape: scaled to the window height, at most a third of the width, at least 75%. Space under it is left plain.

**2. Horizontal Scrollbar on PC Browsers**

- When enlarged, the panel's 1 px border made the page 1–2 px too wide. The border is now inside the panel, and the scaled panel can no longer add scrollbars.

#### Testing

- 1024 × 600 (kiosk): unchanged, no extra styling. 860 × 780, 1200 × 1100, 1024 × 500, 1920 × 1080, 2560 × 1300: charts all about 3.75× wider than tall (same as the kiosk), page exactly the window size (no scrollbars), theme button taps land, no page errors.
- Resizing an open window from 1920 × 1080 to 860 × 780: the panel follows at once.

---

### Server and Page (earthquakes.js, QuakeMarkers, Glance, App, ToggleChart) — 3.20.0

#### Changes

**1. Earthquakes (USGS)**

- New `server/earthquakes.js`: fetches the USGS M2.5+ past-day list (free, no key, about 35 KB) every 10 min, keeps the 30 nearest home with distance and direction, and serves them at `/earthquakes` (about 2 KB). Keeps the last list if USGS cannot be reached, logged once.
- Map: a ring per quake (up to 20 nearest), sized by magnitude, magnitude written beside it; white/black so it reads on the radar and without colour; in a tight cluster only the biggest is labelled. Drawn only when the list changes, not on every radar frame.
- Glance line: the biggest M2.5+ within 300 mi in the past day, e.g. "M3.8 quake 261 mi W, 3 h ago (+3 more)"; km with m/s wind.
- Measured before building (Pi, Dec 11): past-day file 33,805 bytes; 28 quakes within 300 mi in 30 days, nearest 201 mi.

**2. Side Panel Sizes Itself on Other Screens**

- On a PC browser the panel was always 300 px wide but stretched to the window height, so on a tall window the charts were about 3× taller than on the kiosk and looked stretched.
- The panel is now the kiosk layout enlarged to the window height (at most a third of the width); charts keep the kiosk's shape and are drawn at the enlarged size, so they stay sharp. Follows resizing and browser zoom.
- On the 1024 × 600 kiosk the scale is exactly 1 and nothing changes.

#### Testing

- Quakes (sample at real places from the month list): glance note right (+3 = Ocotillo M2.8, Many Farms M2.6, Pinehill NM M3.3; Ridgecrest at about 330 mi left out); 13 rings with correct sizes; nothing within 300 mi → no note; USGS down → no note, one log line; a quake without magnitude is skipped (found and fixed: it showed as M0.0). Memory: about 5 page elements per quake, page memory unchanged.
- Sizes: 1024 × 600 panel 300 px with no extra styling, charts 265 × 84; 1920 × 1080 panel 542 px (1.8×), charts 479 × 151 drawn at full resolution; 2560 × 1300 panel 650 px (2.16×). Panel fits at all three; theme button taps land at all three. No page errors.

---

### Page (Clock) — 3.19.0

#### Changes

**1. Seconds on the Clock**

- Hours and minutes stay 45 px; the seconds are 26 px on the same baseline, then AM/PM at full size, e.g. "12:59:59 PM". 24-hour: "23:59:59".
- The clock now ticks just after each whole second instead of on a plain 1-second timer, so the seconds never skip or repeat. Still one update per second, as before.
- The time comes from the Pi's own clock (checked: `System clock synchronized: yes`, `NTP service: active`, MST). No extra calls.

#### Testing

- Widest 12-hour time 12:59:59 PM fits with 43 px to spare; 23:59:59 with 123 px. Clock row 48 px tall as before; panel 600/600.
- Seconds sampled for 6 s: :53 through :59 with none skipped or repeated. No page errors.

---

### Page (WeatherMap) — 3.18.1

#### Changes

**1. Home Pin Smaller Again**

- 11 × 18 px (44% of Leaflet's 25 × 41), down from 15 × 25 in 3.18.0. Same image and shape; the tip still marks home.

#### Testing

- Sandbox: pin 11 × 18 px, shadow 18 × 18, image loaded, no page errors.

---

### Page and Server (WeatherMap, CurrentWeather, weatherCache) — 3.18.0

#### Changes

**1. Newest Radar Frame Held for 4 Seconds**

- Each frame showed for 1 second, so the current radar was on screen only 1 second in 13. Three kiosk screenshots in a row caught frames 1 h 24 m, 48 min and 2 h 1 m old.
- The newest frame (labelled "· latest") now stays for 4 seconds; older frames still 1 second. The loop is 16 s instead of 13, and the current radar shows about 25% of the time instead of 8%.

**2. "Feels" Only When It Differs**

- "Clear · Feels 67°" next to a 67° temperature added nothing. Feels-like now shows only when it is 3°F (1.67°C) or more away from the temperature (wind chill or heat).

**3. Steadier Trend Arrow**

- Tomorrow.io readings jump 2–3° now and then (e.g. 61.8, 64.5, 61.8°F at 11:55, 12:00, 12:05). The arrow compared two single readings, so it showed ↑1° at 1:03 PM and ↑6° at 1:08 PM.
- It now compares the average of the readings 50–70 min before the newest with the average of the last 10 min. Same data, no extra calls.

**4. Smaller Home Pin**

- 15 × 25 px instead of Leaflet's 25 × 41, so it covers less of the radar over home. Same image and shape.

#### Testing

- Radar label timed over two loops: older frames 0.9–1.0 s, newest 3.9–4.0 s with "· latest".
- Feels: same temperature and 2°F away → "Clear"; 6°F colder → "Clear · Feels 68°".
- Trend on the Pi's real readings of Dec 11: 1:00 PM ↑3° (was ↑1°), 1:05 PM ↑5° (was ↑6°), 1:10 PM ↑6° (same).
- Pin 15 × 25 px with its shadow, image loaded; no page errors.

---

### Page (CurrentWeather) — 3.17.1

#### Bug Fixes

**1. Stats Ran Past the Frame With a 3-Digit Temperature and a Trend (3.17.1)**

- With e.g. "111° ↑12°", "SE wind 17 mph" and "Humid 100%", the stats ran 12 px past the right edge and "SE wind" wrapped (8 px before 3.17.0). Measured: the row is 265 px; icon 45 + temperature with trend 135 + stats 92 + gaps 12 = 284 px.
- The trend now sits under the temperature, right-aligned, same size and colour. The temperature column is 100 px instead of 135.
- Stat labels are back to 12 px (11 px in 3.17.0).

#### Testing

- Sandbox, worst case above, 24-hour and 5-day, dark and light: stats end at 1007 px (frame edge 1014), "SE wind" on one line, charts 71 px, panel fits (600/600), no page errors.
- Normal day (77°, no trend): stats fit, layout as before apart from the bigger labels.

---

### Page (WeatherInfo, weatherCharts, CurrentWeather, RadarLegend)

#### Changes

**1. Dew Point / Humidity Chart Removed (3.17.0)**

- The panel had four charts at about 50 px each, which was dense on the 7" screen. The other three are now 66 px each.
- Humidity is still shown in the stats. The dew point is still fetched, because the glance line's monsoon note uses it.

**2. 5-Day Day Labels (3.17.0)**

- Single letters (T, W, T, F, S) were hard to tell apart. The 5-day charts now show Tue, Wed, Thu, Fri, Sat.

**3. Bigger Small Text (3.17.0)**

- Stat labels (Rain, Clouds, wind, Humid): 10 → 11 px. 12 px was tried and dropped (see Known Issue); back to 12 px in 3.17.1.
- Radar legend names and "light … extreme": 10 / 9 → 11 px.

#### Known Issue (fixed in 3.17.1)

- In an extreme case (3-digit temperature with a large trend, e.g. "111° ↑12°", with "SE wind 17 mph" and "Humid 100%") the stats run about 12 px past the right edge of the frame, and "SE wind" wraps. This was already the case before 3.17.0 (8 px at 10 px labels). Cause, measured: the row is 265 px; icon 45 + temperature with trend 135 + stats 92 + gaps 12 = 284 px. Next step under consideration: move the trend under the temperature.

#### Testing

- Sandbox, 24-hour and 5-day, dark and light, worst case above: 3 charts at 66 px, panel fits (600/600), 5-day labels Tue–Sat, 24-hour labels unchanged, no page errors.

---

## [2026-12-10]

### Overview

Versions 3.16.0 to 3.16.8. The glance line now shows today's low–high so far and how today compares with yesterday. The Pi update count now runs only in the early morning and reports the real reason when it fails. The radar now refreshes on the clock, 1 minute after each round 10 minutes. The radar overlay is stronger by default (50%) and adjustable in Settings, and each key field says where to get a free key. The radar legend is now a compact strip, and the radar time label shows where the animation is in its loop. Chart text is bigger, and the glance line puts what needs action first. Also a kiosk setup change: the screen now sleeps at night, from 11 PM to 6 AM, with tap to wake. The temperature trend from 3.14.0 was confirmed on the Pi.

---

### Page (weatherCharts, AppContext, RadarTime)

#### Bug Fixes

**1. Temperature Chart Stretched to 0–100 °F (3.16.8)**

- After 3.16.6/3.16.7 the kiosk's 24-hour temperature chart ran from 0 to 100 °F for a 43–68 °F day, so the line was flat. With few labels allowed, Chart.js 2.9.4 picks big round steps: for 42–82 °F, steps of 20 would need 4 labels, so it used 50, which gives 0–100.
- The left axis now gets its own range (`niceBounds`) from the values drawn on it, wind and gusts together. It rounds outward to steps of 1, 5 or 10 depending on the spread, with a minimum spread per kind (temperature 10°, wind 10, UV 2). When widening it uses round steps of 5 or more and widens the side with less room.
- Results: 43–68 °F gives 40–70; 42–82 gives 40–90; a flat 76–77 gives 70–80; dew point 35–36 gives 30–40; wind 3–15 mph gives 0–15; UV 0–4 gives 0–4; −5 to 12 °F gives −5 to 15; 105–117 °F gives 105–120. Still only bottom and top labels. The right (percent) axes are unchanged.

**2. AQI Badge Missing for Minutes After a Restart (3.16.8)**

- After a server restart, the Pi's first AirNow check runs 90 s in, but the page asked at load and then only every 5 minutes. On the Pi the badge was missing for up to 5 minutes (server reading 12:29:51, badge back by 12:34).
- The page now also asks once 2 minutes after loading.

**3. Timeline Marker Touched the Radar Time Text (3.16.8)**

- On the Pi's screen the 4 px marker reached the bottom of the text. The track now sits on the label's bottom edge and the marker is 3 px tall. The label size is unchanged.

#### Testing

- Charts, sandbox, 24-hour and 5-day, dark and light, with the axis ranges read from Chart.js: 40–90 °F, 70–80 °F, 30–40 °F, 5–15 mph, UV 0–3 and 2–4, each with exactly 2 labels. The panel fits, no page errors. `niceBounds` was also checked for the eight ranges above.
- AQI: page loaded 9 s after a server start; no badge at 9 s or 100 s; the badge showed at 130 s (the 2-minute re-check).
- Marker: 1 px below the text; label 236 × 24 px.

### Page (client/src/components/weatherCharts)

#### Bug Fixes

**1. Three Crowded Y-Labels on the Pi (3.16.7)**

- After 3.16.6, the kiosk still showed 3 labels on the temperature and dew point charts ("80 F / 60 F / 40 F"), squeezed together at 12 px. Chart.js 2.9.4 treats `maxTicksLimit` as a hint and picked 3 "nice" values.
- Both y-axes now keep only the bottom and top label (`afterBuildTicks`), on every chart.

#### Testing

- Sandbox, 24-hour and 5-day, dark and light: the label count per chart was 2+2 (left+right) on temperature, dew point and UV, and 2 on wind (left axis only). The panel still fits, no page errors.

### Page (client/src/components/weatherCharts, Glance)

#### Changes

**1. Bigger Chart Text (3.16.6)**

- Axis labels go from 10 to 12 px and the title rows from 11 to 13 px (17 px tall). The axis widths go from 48/38 to 54/44 px, so "20 mph" and "100%" still fit.
- Each y-axis now shows 2 labels (bottom and top) instead of 3, because three 12 px labels touched each other in a 52 px chart. Chart.js picks round values, so the top can be above the data (e.g. 50 mph). The temperature chart may keep a middle label when it fits.
- The panel does not overflow, and the four charts are still 52 px each.

**2. Glance Line Order (3.16.6)**

- Daytime: frost first, then rain or snow timing, then wind ("gusts to ..." or "breezy ..."), then "High ...", then quiet items, monsoon and "so far". For example: "frost risk tonight (low 33°) · rain 2–6 PM (70%) · gusts to 40 mph · High 72° at 3 PM".
- Evening: "Tonight: low ..." stays first, followed by frost, rain and wind.
- Which parts appear, the busy-day rule, the frost blink and the two-row limit are unchanged.

#### Testing

- Glance, with the forecast data and browser clock set: a quiet day (unchanged), rain with gusts, frost with rain and gusts, frost on a quiet day, an evening with frost and a breezy evening. All in the expected order and within their rows.
- Charts at 1024×600, 24-hour and 5-day, dark and light: the panel's scroll and client height were both 600, all title rows fit, no page errors. A side-by-side image compared 3 and 2 y-labels.

### Page (client/src/components/RadarTime, WeatherMap)

#### Features Added

**1. Radar Timeline Bar (3.16.5)**

- While the animation plays, a 2 px track runs along the bottom edge inside the radar time label, with a bright 14 px marker at the frame's place in the loop: oldest on the left, newest on the right.
- Not shown when stopped, because the map then always shows the newest image.
- Drawn inside the label, so the label stays 236 × 24 px and the alert banner and zoom buttons do not move.
- Only the track is dimmed (via `::before`), so the marker stays at full brightness. It reads by brightness, not colour.
- `WeatherMap` passes the frame number and the frame count. No extra redraws: the label already updates with each frame.

#### Testing

- Sandbox, 13 frames: the oldest frame put the marker at 0%, the middle at 50% and the newest ("· latest") at 100%, in dark and light mode.
- When stopped there was no track. The label was 236 × 24 px in every case. No page errors.

### Page (client/src/components/RadarLegend)

#### Changes

**1. Compact Radar Legend (3.16.4)**

- The legend goes from about 230 × 95 px (two headings, two bars, six labels) to 216 × 43 px: a **Rain** bar and a **Snow** bar, each named in front, with "light … extreme" under them.
- The right end says "extreme", not "heavy", because the top of the rain scale is extreme rain or hail.
- The bars still follow the Radar overlay setting, and taps still pass through to the map.

#### Testing

- Sandbox at 1024×600: before and after screenshots in dark and light mode.
- A tap on the legend's centre reached the map (`leaflet-container`). No page errors.

### Page (Settings, RadarLegend, WeatherMap, services/radar.js)

#### Changes

**1. Radar Overlay 50% and Adjustable (3.16.3)**

- The default radar opacity goes from 30% to 50%. Over the dark map, the Universal Blue bands now separate more by brightness, especially orange against red (moderate against heavy).
- RainViewer serves only Universal Blue (scheme 2) since Jan 1, 2026, so the colours themselves cannot be changed.
- New Settings row RADAR OVERLAY: a slider from 0 to 100% in 5% steps, with the value shown. The map radar and the legend swatches follow as you drag. 0% hides the radar.
- It is stored per browser (`radarOpacity` in localStorage), like the units, and survives reloads, the 3:02 AM restart and reboots. Saved values are checked and rounded to 2 decimals.

**2. Where to Get Each Key**

- Each key field names its site: mapbox.com, tomorrow.io, locationiq.com and docs.airnowapi.org/account/request, the same sites as the README.
- Plain text, not links: on the kiosk a link would replace the weather page, with no way back.

#### Testing

- Sandbox, with a fake radar tile in Universal Blue's colours over the dark map: a 30% against 50% comparison image.
- With nothing saved, layer and legend were at 50%. The slider at 0, 15, 25, 100 and 50% gave the matching layer, legend and saved value; 70% was still set after a reload.
- All four key notes were present, with no links. No PIN prompt for display settings. No page errors.

### Page (client/src/components/WeatherMap)

#### Changes

**1. Radar Refresh on the Clock (3.16.2)**

- Before, the page fetched RainViewer's radar list at page load and then every 10 minutes counted from the load, so on the kiosk the checks fell at about :02, :12 and so on after the 3:02 AM restart, and other screens at random minutes.
- Now it fetches at page load, then at :01, :11, :21, :31, :41 and :51 on the clock. The time to the next check is worked out from the clock each time, so it never drifts.
- Why 1 minute after the round 10: measured on the Pi, RainViewer publishes each 10-minute image 23–29 seconds after its stamp (images 8:50, 9:00 and 9:10 appeared at 8:50:29, 9:00:29 and 9:10:23). A check at exactly :00 would always be too early.
- The same number of requests as before: one per 10 minutes per screen.

#### Testing

- Sandbox with a fake clock:
  - Loaded at 8:53:20: one request at load and none by 9:00:59, then 9:01, 9:11:00 and 9:21:00.
  - Reloaded at 9:24: one request at load, then exactly one each at 9:31:00 and 9:41:00, so no doubled timers.

### Server (server/updateCheck.js)

#### Bug Fixes

**1. Update Count Retried All Afternoon (3.16.1)**

- Seen on the Pi at 1:20 PM: `apt list --upgradable` was still running after 2 min 59 s in `D` state, with swapping in `vmstat`. The info screen said "check failed: WARNING: apt does not have a stable CLI interface…".
- Cause 1: the error text was the first stderr line, and apt always prints that notice first. The real reason was the 3-minute time limit.
- Cause 2: a failed count was not remembered, so every 10-minute check ran apt again for up to 3 minutes. The count after this morning's server restart kept failing at midday.

#### Changes

**1. Count Window and Saved Status (3.16.1)**

- When the package lists or installed packages change, the count waits for the 3:30–6 AM window, after the 3:02 AM browser restart, when apt takes about 10 seconds.
- The exception is the very first count, which may run at any time, once.
- After a failure there is no retry until the window, or 10 minutes later if the failure happened inside the window.
- A timeout reads "took over 3 min (Pi busy)". Other errors skip apt's "stable CLI" notice.
- The last count, the apt stamp and any error are saved in `update-status.json` (git-ignored), so a server restart neither loses the count nor starts a new one.
- The info screen and `info.sh` show "last check failed: …" and "next count 3:30 AM".
- Test-only environment overrides (`UPDATE_APT_CMD`, `UPDATE_APT_LISTS_DIR`, `UPDATE_DPKG_STATUS`, `UPDATE_APT_STAMP`, `UPDATE_STATUS_FILE`, `UPDATE_APT_TIMEOUT_MS`). They are unset on the Pi.

#### Testing

- A fake `apt` (slow, failing or working) with a fake clock:
  - The first count at 1 PM timed out, then no retry at 1:10 PM or 5 PM. apt ran once.
  - It counted at 3:35 AM: 2 waiting, 1 security. No run at 3:45 AM with nothing changed.
  - With the lists changed at 2 PM, it waited for 3:30 AM. After a restart the saved count was loaded and it still waited.
  - An apt error at 3:30 AM showed "E: Could not open lock file…" and retried at 3:40 AM.
  - Window edges: 3:29 no, 3:30 yes, 5:59 yes, 6:00 no.
- Sandbox server: the info screen showed "check failed: took over … min (Pi busy) · next count 3:30 AM".

### Server (server/weatherCache.js)

#### Changes

**1. 25 Hours of Temperature History (3.16.0)**

- `tempHistory` now keeps 25 hours instead of 2: about 300 readings, about 12 KB more in `weather-cache.json`. No extra calls.
- The home `trend` answer adds `latestC`, `todayLowC`/`todayHighC` (readings since local midnight), `todayComplete` (the readings reach back to within 30 minutes of midnight) and `yesterdayC` (the reading closest to 24 hours ago, within 15 minutes).

#### Bug Fixes

**1. Trend Answer Empty Without a Reading an Hour Ago**

- `trend` was `null` whenever no reading was 45–75 minutes old. It is now sent whenever the newest reading is fresh, with `changeC`/`minutes` set to `null` in that case, so the new fields do not depend on the hourly arrow.

### Page (client/src/components/Glance)

#### Features Added

**1. Today So Far and vs Yesterday (3.16.0)**

- Daytime: "so far 41–57° (5° cooler than yesterday)". From 5 PM: "today 41–57° (5° warmer than yesterday)". From midnight to 3 AM: only "5° warmer than yesterday".
- The comparison is shown from 3° of difference in the chosen unit. The range is shown only when the readings go back to midnight.
- It is left out when the line already has 4 items, so rain, gusts and frost always fit. Home only. Plain text.
- The range is glued with a word joiner, so it never splits as "41–" / "57°" across the two rows.

#### Testing

- Sandbox on Arizona time with a seeded 25-hour history:
  - 5° warmer, 2° different (no comparison) and 5° cooler at 2 PM.
  - "today …" at 9 PM. Only the comparison at 1 AM.
  - Nothing with only 2 hours of history.
  - Left out on a busy day with rain, gusts and frost.
  - No `trend` for a place away from home.
  - After a restart, 303 readings were kept and the one 26 hours old was dropped at the next fetch.
  - The trend arrow still shows. Dark and light mode, no page errors.

### Kiosk Display (crontab)

#### Features Added

**1. Screen Sleep at Night**

- 11:00 PM: screen blanking (DPMS) is switched on with a 2-minute idle timer and the screen turns off: `xset +dpms; xset dpms 0 0 120; xset dpms force off`.
- During the night a tap wakes it; it goes dark again 2 minutes after the last touch.
- 6:00 AM: the screen turns on and blanking is switched off again, so it stays on all day: `xset dpms force on; xset -dpms`.
- Tested on the Pi with the Waveshare 7" screen: `xset dpms force off` turns it fully dark, and a tap brings the page back.
- The 3:00 AM page reload and the 3:02 AM browser restart still run while the screen is off and do not wake it. A reboot during the night leaves the screen on until the next 11 PM.
- No extra memory or CPU: two cron lines, no app change.

#### Existing Kiosks

- Optional: add the two lines to the `weather` user's crontab (see README Step 8). They take effect at the next 11 PM; no reboot is needed.

### Page

#### Confirmed

- Temperature trend (3.14.0) on the Pi: 24 readings kept (2 hours), trend `changeC 2.74` over 60 minutes, and the kiosk showed "48° ↑5°" at 8:51 AM.

#### Documentation

- README Step 8 (optional screen sleep lines), Everyday Commands (screen off, screen on, overnight check) and Troubleshooting ("Kiosk screen is dark").

---

## [2026-12-09]

### Overview

Versions 3.12.0 to 3.15.1. A Warning now puts a frame around the whole kiosk screen, so it stands apart from a Watch or an advisory. The Wind row now shows the wind direction. The right-hand panel now sits on a sky-coloured background that follows dawn, day, dusk, night and cloudy weather. The big temperature now shows whether it has risen or fallen in the last hour. In monsoon season, the glance line notes monsoon moisture. A small warning now appears when the weather on screen is over 15 minutes old. The glance line warns of frost, and the monsoon note is limited to the Southwest. Also confirmed: the nightly 3:02 AM browser restart from 2026-12-07 ran on two nights in a row, and apt now takes about 10 seconds instead of over 20 minutes.

---

### Page (client/src/components/Glance)

#### Features Added

**1. Frost Risk (3.15.1)**

- When the lowest forecast temperature from now until 10 AM is 35 °F (1.67 °C) or below, the glance line ends with "frost risk tonight (low 33°)", or "frost risk this morning (low 32°)" before 10 AM.
- In the evening wording, which already starts "Tonight: low 33°" (5 PM to 5 AM), it adds just "frost risk", so the low is not repeated.
- The frost words get a soft light-blue background that pulses every 2 seconds. The rest of the line stays still. No pulse with reduced motion.
- It uses the hourly forecast the page already has, so there are no extra calls.

#### Bug Fixes

**1. Monsoon Note Outside the Southwest (3.15.1)**

- In 3.14.1 the monsoon note checked only the date and the dew point, so a humid summer day in, say, Pittsburgh or Miami (as a home or a map tap) would have said "monsoon moisture".
- It now also needs the forecast location inside the North American monsoon area: 31–38° N, 103–116° W. That covers Arizona, New Mexico, southern Nevada (Las Vegas), Utah and Colorado, west Texas and the border.

#### Testing

- Frost, with the forecast data and browser clock set to the test time:
  - 2 PM with a 33 °F low tonight: "frost risk tonight (low 33°)".
  - 2 PM with a 40 °F low: no note.
  - 9 PM and 4 AM: "Tonight: low 33° · … · frost risk".
  - 6 AM with a 32 °F low ahead: "frost risk this morning (low 32°)".
  - A busy day with rain, gusts and frost fits two rows.
  - The pulse runs at 2 s. No page errors.
- Monsoon, July 15 with dew point 61 °F: shown for San Tan Valley, Phoenix, Albuquerque and Las Vegas; not shown for Pittsburgh or Miami.

---

### Page (client/src/components/StaleNote, new; LocationName)

#### Features Added

**1. Stale Data Warning (3.15.0)**

- When the current reading on screen is over 15 minutes old, "⚠ 20 min old" appears at the right of the place name. It switches to hours after 2 hours.
- The age comes from the reading time Tomorrow.io stamps on each current reading (checked on the Pi: 03:35:00Z at 03:37:19Z, so 2 minutes old). That one check catches both cases: the Pi cannot reach Tomorrow.io and keeps serving its saved reading, or the page cannot reach the Pi.
- Its own small component: it checks once a minute, only redraws itself, and clears at the first fresh reading. No server change and no extra calls.
- Amber text with ⚠ and words, so the colour is not needed. Hover text: "Weather has not updated; showing the last reading".
- `LocationName` is now a flex row, so the place name keeps its room and the note sits at the right.

#### Testing

- Sandbox, two clean runs: a reading 5 minutes old gave no note; 20 minutes old gave "⚠ 20 min old"; stale and then a fresh fetch cleared it at the next 5-minute read; with the Pi server stopped for 20 minutes the note appeared, and it cleared when the server came back. Dark and light mode.

#### Documentation

- README: Stale Data Warning section, and a Troubleshooting entry with checks for internet, call budget and server.

---

### Page (client/src/components/Glance)

#### Features Added

**1. Monsoon Moisture (3.14.1)**

- From June 15 to September 30, when the dew point for this hour is 55 °F (12.78 °C) or higher, the glance line ends with "monsoon moisture (dew pt 61°)", in the chosen unit.
- Outside the season, nothing is added, whatever the dew point.
- It uses the dew point already in the hourly forecast, so there is no server change and no extra calls.

#### Testing

- Sandbox, with the forecast data and the browser clock set to the test day:
  - July 15 with dew point 61 °F: shown.
  - July 15 with 50 °F: not shown.
  - December 15 with 60 °F: not shown.
  - June 14: not shown. September 30: shown.
  - A busy July day with rain, gusts and monsoon moisture fits the line's two rows with nothing cut off.
  - No page errors.
- The dew point shows without decimals, like every temperature in the app (61.0 °F shows as 60°).

---

### Server (server/weatherCache.js)

#### Features Added

**1. Temperature History and Trend (3.14.0)**

- Each current-conditions fetch saves its temperature with the time (`tempHistory`, the last 2 hours, in `weather-cache.json`, so it survives a restart).
- The home current-conditions answer gains `trend: { changeC, minutes }`: now compared with the reading closest to an hour ago (45–75 minutes old). It is `null` without such a reading, or when the newest is over 15 minutes old.
- Home only. No extra API calls: it reuses the 5-minute fetches.

### Page (client/src/components/CurrentWeather)

#### Features Added

**1. Temperature Trend Mark (3.14.0)**

- After the big temperature: ↑ or ↓ and the change in the chosen unit, e.g. "74° ↓3°". A change under 1° shows nothing.
- Same colour as the temperature, so it reads by its shape. Hover text: "down 3° in the last 61 min".

#### Testing

- Sandbox with a seeded history: 1.7 °C cooler 61 min earlier gave `changeC -1.7` and "↓3°"; 1.7 °C warmer gave "↑3°"; a 0.2 °C change showed no mark; a location away from home got no `trend`.
- The history was read back after a server restart. With a 10-second schedule, each fetch added a reading and readings over 2 hours old were dropped. Dark and light mode, no page errors.

---

### Page (client/src/components/SkyBackground, new)

#### Features Added

**1. Sky Background (3.13.0)**

- A soft top-to-bottom gradient behind the right-hand panel: dawn (sunrise ± 45 min, purple into amber), day (blue), dusk (sunset ± 45 min, rose into orange), night (deep navy).
- During the day it turns grey when cloud cover is over 70%, or the weather code is cloudy, mostly cloudy, fog, rain, snow, ice or thunderstorm.
- Dark mode uses deep, muted colours about as dark as the old plain grey; light mode uses pale pastels. Text contrast is unchanged, and the colour carries no information.
- Uses the sunrise/sunset times and current conditions the page already has, so there are no new API calls.
- Its own small component: it checks the time once a minute and only redraws itself, not the whole page. Static, with no animation.
- `App` places it behind the panel; the panel sits on top (`z-index`), so taps and buttons are unchanged.

#### Testing

- Sandbox at 1024×600 with the clock set to 7:20 AM (dawn), 12:00 PM clear (day), 12:00 PM with 90% cloud (grey), 5:10 PM (dusk) and 9:00 PM (night), each in dark and light mode. The right phase and gradient every time, and no page errors.

---

### Page (client/src/components/CurrentWeather)

#### Features Added

**1. Wind Direction (3.12.1)**

- The Wind row shows an arrow pointing the way the wind is blowing, in place of the generic wind icon, and the label says where it comes from on 8 compass points, e.g. "SW wind". The direction is in words as well as the arrow, so it can be read without judging the angle.
- Calm (under 1 mph) shows the normal icon and "Wind", as before.
- The arrow only changes when new weather arrives. It does not animate.

#### Testing

- Sandbox at 1024×600, dark and light: wind from N (arrow down), SW (arrow up-right), E at 17 mph (arrow left), and calm at 0.2 m/s (no arrow). The stats block stays 4 rows and at most 8 px wider. No page errors.

---

### Server (server/weatherCache.js)

#### Changes

**1. Wind Direction Requested (3.12.1)**

- `windDirection` was added to the current-conditions request: the same request with one more field, so no extra calls.
- After updating, the cached current conditions count as stale once (the field list changed), so one extra call is made at the first restart.

---

### Page (client/src/components/AlertBanner)

#### Features Added

**1. Warning Frame (3.12.0)**

- While any active alert's name ends in "Warning" or "Emergency" (Dust Storm, Flash Flood, Severe Thunderstorm, Extreme Heat, Tornado and so on), an 8 px frame with a thin white inner line goes around the whole screen.
- The frame takes the colour of the most severe warning: purple for Extreme, orange for Severe. The white line and its thickness make it stand out without relying on colour.
- Watches, advisories and statements get no frame. NWS often rates a Watch "Severe" too, so before this a Flash Flood Watch looked exactly like a Warning.
- Static, with no animation of its own, so the Pi's CPU stays flat. Only the banner pulses, as before.
- Taps pass through it to the map, banner, charts and buttons. It covers the outer 8 px of the screen while a warning is active.
- It leaves within 5 seconds of the last warning ending, the same check the banner uses.

#### Testing

- Sandbox at 1024×600 with fake NWS alerts: a Dust Storm Warning with a Flash Flood Watch (frame, orange), the Watch alone (no frame), a Wind Advisory (no frame), a Tornado Warning (frame, purple), and a warning set to end after 25 seconds (frame gone 20 seconds after the page loaded). No page errors.

### Kiosk Display

#### Confirmed

- Nightly browser restart: 03:00 page reload, 03:02:01 `pkill -x surf` from cron, 03:02:2x page loaded again, on Dec 8 and Dec 9.
- The kiosk page measured 153–171 MB in the mornings after the restart (238 MB after 4 days without one).
- `apt list --upgradable` took 10.5 seconds on the morning of Dec 9.

---

## [2026-12-07]

### Overview

Kiosk setup change, no app code changed (still version 3.11.0). After 4 days of uptime the kiosk browser held 238 MB, and `apt list --upgradable` could not finish in 21 minutes. The nightly page reload was not handing the memory back; a full browser restart does. The browser now restarts itself every night at 3:02 AM, and comes back on its own if it ever closes.

---

### Kiosk Display (~/.config/openbox/autostart, crontab)

#### Bug Fixes

**1. Kiosk Browser Memory Grows for Days**

- Measured on the Pi after 4 days 16 hours: the kiosk page (WebKitWebProcess) was 81 MB in RAM plus 157 MB in swap, 238 MB in total, about 20 MB more each day. On day 2 it was 183 MB.
- `pkill -HUP surf` (a reload) did not shrink it: the same process stays running and keeps its memory.
- A full restart of surf brought it to 143 MB and swap use from 343 MB to 220 MB.
- The swap itself was not the problem: zram stored 341 MB of swapped data in 33 MB of real memory.

**2. apt Slow, Update Check Failed**

- With the browser at full size, `apt list --upgradable` was stuck waiting for memory (`D` state, `folio_wait_bit_common`), with heavy swapping (`si`/`so` up to 15/32 MB/s) and 30–42% I/O wait. Killed after 21 minutes 40 seconds.
- Right after the browser restart, the same command took 13 seconds.
- This is why the info screen's UPDATES section showed "check failed": the app gives apt 3 minutes.

#### Changes

**1. Browser Restarts Itself**

- The autostart now runs surf in a loop: `while true; do surf -F http://localhost:8080; sleep 5; done &`
- If surf closes for any reason, it opens again 5 seconds later. Before, the screen stayed blank until a reboot.

**2. Nightly Browser Restart at 3:02 AM**

- New cron line for the `weather` user: `2 3 * * * pkill -x surf`
- Runs 2 minutes after the page's own 3:00 AM reload. The log shows `[page] kiosk page loaded (start)` at about 3:02.

#### Existing Kiosks

- Apply both changes by hand (see README Step 8), then reboot once. The autostart file is only read at login.

#### Documentation

- README Step 8, Everyday Commands (Kiosk Display) and Troubleshooting updated: full restart with `pkill -x surf`, a loop check, and a new entry for slow apt.

---

## [2026-12-01]

### Overview

Versions 3.5.0 to 3.11.0. Overnight testing on the Pi Zero 2 W showed the radar animation makes the kiosk browser's memory grow slowly. The page now reloads itself nightly, and the animation setting and the map view are remembered across reloads. The info screen now shows waiting updates, and the right-hand panel has a new framed look. The sunrise/sunset date fix from 2026-11-30 was confirmed on the real service.

---

### Page (client/src)

#### Features Added

**1. Nightly Page Reload**

- The page reloads itself every night at 3:00 AM local time (a few seconds of blank screen).
- Measured on the Pi: a reload returned the kiosk page from 190 MB to 146 MB (RAM plus swap) after a night of radar animation. That's the same size as a fresh start.

**2. Radar Animation Remembered**

- The ▶/■ setting is saved in the browser, like the unit and clock settings. The animation keeps running after the nightly reload or a reboot. Before, a reload always turned it off.

**3. Map View Remembered**

- The map's centre and zoom are saved whenever it stops moving. A reload or reboot opens the map exactly where it was left, e.g. a whole-USA view. Before, it always returned to zoom 9 around home.
- The home arrow still pans back to home and keeps the current zoom.

**4. Updates on the Info Screen**

- New UPDATES section: Pi system packages waiting (and how many are security updates, with the date of the package list), and whether GitHub has a newer version of this app (version and number of commits).
- Display only. Nothing is installed or pulled.

**6. Radar Time on the Map (3.9.0)**

- Top-right of the map: "Radar 6:40 AM · 4 min ago", from the time RainViewer gives each frame (13 frames, 10 minutes apart).
- While the radar animates, the time steps with each frame and the newest says "· latest". Follows the 12/24-hour clock setting.
- Fixed width, so the banner beside it does not change size with every frame. Taps go through it to the map.

**7. Alert Banner Beside the Radar Time, Three Lines (3.9.0)**

- The banner stops short of the radar time instead of covering the top of the map edge to edge.
- Three lines: the alert, "Until … · ends in …", and the issuing office ("· 1 of 2" with several). Each line stays one line ("…" if very long), so the banner is always the same height.
- Zoom buttons moved down to 74 px while an alert shows, to stay clear of the taller banner.

**8. Page Loads Written to the Log (3.9.0)**

- On each load the page tells the app, which logs `[page] kiosk page loaded (start)` or `(nightly reload)` for the 3:00 AM reload. Other computers show their IP address instead of "kiosk".
- Repeats of the same line within 5 seconds are dropped.

**5. Framed Panel Look (3.8.0)**

- Every section of the right-hand panel sits in its own square frame: clock and sun/moon, current weather, today at a glance, and each chart. Works in dark and light mode.
- The big temperature is tinted by value: blue below 50 °F, plain from 50 to 60 °F, warming to orange by 90 °F.
- The sun icon is yellow on clear days.
- Rain, clouds, wind and humidity have small labels next to their icons. UV moved to a badge on the conditions line.
- Charts: solid orange main line and dashed blue second line (no red or green, and told apart by line style too), and 3 axis labels instead of 4.
- The four charts share the space left over, so a two-line glance still fits. Charts are about 59–63 px tall instead of 73.

#### Bugs Fixed

**1. Gap Between the Temperature and the ° (3.8.1)**

- The ° after the big temperature was an icon whose drawing starts 43% of the way across its box, so there was a 23 px empty gap before it, and the ring was only 6 px. It is now a typed °, right next to the number, like "Feels 73°".

**2. Wind Chart Not Lined Up With the Others (3.8.2)**

- Each chart sized its axes to fit its own labels, and the wind chart has no right axis (wind and gusts share mph), so its plot started and ended in a different place from the other three.
- All charts now use fixed axis widths (48 px left, 30 px right; the wind chart keeps an empty right axis), so all four plots start and end at the same place.
- Axis labels are whole numbers only, so they always fit (no "12.5 mph" cut off to ".5 mph").

**4. Radar Time Made the Pi Work Much Harder (3.10.1)**

- In 3.9.0 the radar frame went through the app-wide state, so during the animation the whole page re-rendered every second, and the label re-set its width each time. On the Pi Zero 2 W the load went from about 0.5 to about 3, with all four charts redrawn every second.
- The map now hands the frame straight to the label, the label sets its width once, and "… min ago" updates every 15 seconds.
- Measured over 10 s while animating: 0.16 s CPU and 40 chart redraws before, 0.05–0.07 s and none after (3.8.2, before the radar time: 0.06 s and none). The label and banner look and behave the same.

**3. "100%" Cut Off on the Right Axis (3.9.1)**

- The 30 px right axis from 3.8.2 left "100%" only about 1 px of room, and on the Pi's screen the % was clipped. It is now 38 px. All four charts still line up; each plot is 8 px narrower.

---

### server/updateCheck.js (new)

#### Features Added

**1. Background Update Check**

- Pi system: counts `apt list --upgradable` at the lowest CPU priority. It takes about 20 seconds on a Pi Zero 2 W, so it only runs when the package list or the installed packages change (checked every 10 minutes by file date).
- Weather app: `git fetch` every 6 hours, then counts commits on GitHub this copy doesn't have. SSH runs in batch mode, so it never waits for a password.
- First check 2 minutes after start, to leave the Pi alone while it boots. A failed check keeps the last answer and reports the error.
- `/system` (info screen data) now includes the update status.

#### Changes

**2. Pi List Date Shows When the Pi Last Checked (3.7.1)**

- The date is now the newer of the daily apt job's marker (`/var/lib/apt/periodic/update-stamp`) and the newest list file, so a manual `sudo apt update` counts too. Before, it was the date Debian or Raspberry Pi published the newest list, which can be days old even right after a check.
- If the daily job finds no new lists, the date still moves forward without re-running the slow count.
- Info screen wording: "list from Dec 1" is now "checked Dec 1".

---

### Documentation

**README.md — Version 3.11.0**

- Step 9: double the zram swap (`RamMultiplier=2` in a drop-in file).
- New Memory Check under Verify Installation.
- New Features section: Radar Animation and Nightly Refresh.
- New troubleshooting entry: memory or swap nearly full.
- Step 9: let the daily apt timer refresh the package list (`APT::Periodic::Update-Package-Lists "1"`). It was off on Raspberry Pi OS, so the list was days old.
- System Information Screen and Updating: waiting updates, and how to install Pi system updates.
- New Everyday Commands section: kiosk screenshot and copying it to a PC, checking a reboot, crash and out-of-memory check, memory and swap (including the kiosk page size), Pi health, reloading the kiosk, app logs and version, update status, network checks, and restart/shut down.
- New troubleshooting entries: blank kiosk screenshot, and "checking…" under UPDATES on the info screen.
- Kiosk Screen Layout describes the framed panel.
- Everyday Commands: new Quick Health Check at the top (one line for uptime, memory, power, temperature, crashes, the weather-call limit and the biggest programs).
- Everyday Commands: new Info Screen as Text section.
- Radar time, the three-line banner, and the `[page]` log line (with the command to check the nightly reload).
- NWS Alerts commands: the full `[nws]` alert log, and alerts for your location over the last 24 hours straight from the NWS.
- Air Quality (AQI): AirNow key in API Keys and Configuration, a Features section, and a troubleshooting entry.
- Everyday Commands: new Air Quality (AQI) section: the current reading, the `[aqi]` log, a check that each key is hidden, and a direct AirNow test that asks for the key without showing or saving it. Notes the 90-second first check and that a newly typed key stays on that page until it reloads.

### server/airQuality.js (new) — Air Quality Index (3.11.0)

#### Features Added

**1. AQI From AirNow**

- Measured U.S. AQI near home from AirNow (U.S. EPA), using the 2026 service `/aq/observation/current/ziplatlong/` (the old latLong service was retired on 2026-09-30). It returns one row per pollutant; the AQI shown is the worst.
- Asked once an hour at 35 minutes past, and right after Settings are saved. A failed check keeps the last reading; a reading older than 3 hours is not shown. The key is never written to the log.
- New `GET /air-quality`; `/system` (info screen) includes it. Log lines tagged `[aqi]` when the AQI changes or a check fails.
- Optional: without an AirNow key, nothing is fetched and nothing changes on screen.

**2. Badge, Settings and Info Screen**

- Badge beside UV on the conditions line: number and word (Good, Moderate, USG, Unhealthy, V. Unhealthy, Hazardous) on the EPA colours. UV and AQI stay together and move to the next line together when the condition text is long.
- Unhealthy and worse blink like the NWS banner (background only, text steady): Unhealthy once every 2 s, Very Unhealthy and Hazardous once a second. Off when the system asks for reduced motion.
- The UV badge blinks the same way: High (6–7) once every 2 s, Very High and Extreme once a second, with white text.
- Settings: new AIR QUALITY API KEY (AIRNOW) field, masked like the other keys.
- Info screen and `info.sh`: AQI, category, pollutant, monitor and hour.

---

### server/weatherCache.js — Alerts in the Log (3.10.0)

#### Features Added

**1. Every NWS Alert Written to the Log in Full**

- Each new alert is written once, tagged `[nws]`: event, severity/urgency/certainty, start and end in local time, sender, headline, areas, the full description and "what to do".
- `[nws] ENDED …` when an alert ends or the NWS drops it (within 1 minute while alerts are active, otherwise within 5).
- After a restart, alerts still active are written again, so the log matches the screen. Uses the data already downloaded: no extra NWS requests.
- Read with `journalctl -u pi-weather -b --no-pager | grep "\[nws\]"`.

---

### health.sh and info.sh (new)

#### Features Added

**1. Two Check Scripts in the App Folder**

- `health.sh`: the Quick Health Check as a script.
- `info.sh`: the info screen as text, read from `/system`. Prints a clear message if the app is not running.
- Both are read-only and come down with `git pull`. Run as `~/pi-weather-station/health.sh` or `~/pi-weather-station/info.sh`.
- Everyday Commands: new Weather API Calls and NWS Alerts sections (counts, log lines, live watch, current alerts), and more ways to read the app's log, including PIN lockouts.

---

### Testing Notes

**Memory on the Pi Zero 2 W (kiosk page = WebKitWebProcess, RAM plus swap)**

- Radar animation off: flat at 147 MB over 2 hours.
- Radar animation on overnight: 152 MB → 190 MB over about 13.5 hours (fastest in the first hours). No crashes or out-of-memory kills, but swap reached 82% full.
- zram compresses this memory about 5.6 to 1: 328 MB of swapped data used only 59 MB of RAM. That is why doubling zram is cheap.

**Sunrise/Sunset Date Fix Confirmed**

- After 5 PM Arizona time, the request without a date returned the next day's sunset (`2026-12-02T00:20 UTC`). The request with the local date returned today's (`2026-12-01T00:20 UTC`). The bug was real and the fix works.

---

## [2026-11-30]

### Overview

First release of the kiosk edition, built on elewin's Pi Weather Station v3.0.2. It covers versions 3.1.0 to 3.4.0, all released on this date. The app now runs as an unattended kiosk on a Raspberry Pi Zero 2 W with a 7" 1024×600 touchscreen. Weather is fetched once on the Pi and shared by every screen within the Tomorrow.io free plan, settings are protected by a PIN, and API keys stay on the Pi.

---

### server/weatherCache.js (new)

#### Features Added

**1. Pi-Side Weather Cache**

- The Pi fetches weather on a fixed schedule, and every screen reads from it. Browsers no longer call Tomorrow.io.
- Current conditions every 5 minutes (:00, :05 … :55), hourly forecast every hour, daily forecast every 6 hours.
- The cache is saved to `weather-cache.json` (written atomically) and survives restarts. A change to the requested fields triggers a fresh fetch.
- A place tapped on the map is fetched on demand and kept for 10 minutes.

**2. Weather Call Budget Guard**

- Stops at 22 calls per hour and 470 per day, inside the free plan's 25 and 500, with a reserve kept for scheduled calls.
- A 429 response from Tomorrow.io pauses calls until the next hour. Screens keep showing the last saved weather.
- Each 5-minute pull logs the hour and day counts. Normal use is about 13 calls per hour.

**3. Adaptive NWS Alert Checks**

- Alerts come from `api.weather.gov` (no key, separate from the Tomorrow.io budget).
- Checked every 5 minutes, and every minute while an alert is active, then back to the 5-minute schedule.

**4. Full Alert Text**

- Each alert now keeps its description, instructions, affected areas, onset, urgency and certainty from the same NWS request. There are no extra calls.

**5. Call Counts for the Information Screen**

- New read-only `getBudget()` export with the hour and day counts, limits and the active alert count.

#### Bug Fixes

**6. Expired Alerts Between Checks**

- An alert that expired between two checks stayed on screen until the next check. Alerts are now filtered by their end time when they are served.

---

### server/settingsAuth.js and server/setPin.js (new)

#### Features Added

**1. Settings PIN**

- 4-digit PIN, stored only as a salted scrypt hash in `settings-auth.json`. Set, changed or removed over SSH with `node server/setPin.js` (`--remove` to turn it off).
- Unlocking issues a token valid for 10 minutes. 5 wrong PINs lock unlocking for 5 minutes.
- Every settings write (POST/PUT/PATCH/DELETE) is refused without a valid token once a PIN is set. Until a PIN is set, settings behave as before.

**2. Hidden API Keys**

- `GET /settings` returns the Tomorrow.io and LocationIQ keys as `••••••••`. Saving with the dots keeps the stored key, and write replies are masked too.

**3. Place-Name Lookups Through the Pi**

- New `/reverse-geo` route calls LocationIQ on the Pi and returns only the address, so the key never reaches a browser.

**4. Private Files**

- `settings.json`, `settings-auth.json` and `weather-cache.json` are written readable by their owner only (mode 600), and existing files are corrected at start-up.

---

### server/systemInfo.js (new)

#### Features Added

**1. System Information Endpoint**

- New read-only `/system` route:
  - hostname, uptime, per-core CPU and load, temperature
  - memory, swap and disk
  - `vcgencmd` throttle flags decoded into plain words
  - IP address and Wi-Fi signal
  - logged-in users
  - weather call counts

#### Bug Fixes

**2. Logged-In Users on Debian 13**

- Debian 13 prints SSH logins in `who` as two words (`sshd pts/0`), which shifted the columns. The parser now anchors on the date, so both the old and new formats are read correctly.

---

### server/index.js

#### Features Added

**1. Network Access**

- The server listens on the whole network (port 8080) instead of `localhost` only, for the kiosk and for viewing from other computers.

**2. New Routes**

- `/weather` and `/alerts` (served from the cache), `/settings/auth-status`, `/settings/unlock`, `/settings/lock`, `/reverse-geo`, `/system`, and `/status` (the information screen as a page of its own).

**3. No Stale Pages**

- The app's own files are served with `Cache-Control: no-store`, so the kiosk browser (surf/WebKit) never shows an old version after an update.

#### Cleanup

**4. Removed Unused Import**

- Removed the unused `getSettings` import. Settings are served by the masked version in `settingsAuth.js`.

---

### Page (client/src)

#### Features Added

**1. Four Toggle Charts**

- Temperature/precipitation, dew point/humidity, wind/gusts, and UV/cloud cover. Each switches between 24 hours and 5 days on a tap, or automatically every 20 seconds, with a legend row.

**2. Feels-Like Temperature and UV Badge**

- Feels-like next to the conditions. The UV badge shows the number and a word (Low, Mod, High, V High, Extreme), so the level is never shown by colour alone.

**3. Radar Legend**

- Rain and snow scales for RainViewer's Universal Blue scheme, at radar opacity 0.3.

**4. NWS Alert Banner**

- Sorted by severity; several alerts take turns (Extreme/Severe 12 s, others 5 s). Extreme and Severe pulse, and reduced-motion settings are honoured.

**5. Tap to Read the Full Alert**

- Opens over the map with severity, urgency, certainty, areas, times, description, "what to do" and issuing office.
- ‹ › page through several alerts, and ▲ ▼ scroll long text.
- The banner pauses while the view is open. The view closes with ✕, after 2 minutes untouched, or when its alert expires.

**6. Alert Countdowns**

- The banner and the full view show how long each alert has left, e.g. "ends in 31 h 6 m" (minutes only under an hour, days and hours from 2 days).
- The full view shows its auto-close timer, "Closes in 1:55", counting down from 2:00. Tapping ‹ › ▲ ▼ restarts it.

**7. Settings PIN Keypad**

- On-screen 4-digit keypad over the settings page. It shows tries left and the lockout countdown.

**8. "Show Weather Here?" on Map Taps**

- A tap shows a confirm box. The pin moves, and API calls happen, only after ✓. The box closes by itself after 5 seconds. This stops stray touches from using calls.

**9. System Information Screen**

- ⓘ button next to the gear, and a page at `/status`. Refreshes every 5 seconds only while open. Warnings use ⚠ and words.

**10. Today at a Glance**

- One plain-words line from the hourly forecast, e.g. *"High 78° at 3 PM · rain 2–6 PM (70%) · gusts to 40 mph"*. From 5 PM it describes the night, e.g. *"Tonight: low 42° · clear · no rain"*. It follows the unit and clock settings.

**11. Sun Arc**

- Under the clock: where the sun is between sunrise and sunset, with daylight left or time to sunrise.

**12. Moon Phase**

- 28-step moon icon, phase name and % lit, calculated on the device from sun and moon positions. Within 2% of astronomical tables over 2026.

#### Changed

**13. Lighter Map Tiles**

- Leaflet `keepBuffer: 1`, `updateWhenIdle`, and no updates while zooming, for the Pi Zero 2 W's 512 MB.

**14. Layout**

- The clock area sizes to its contents. Charts are 73 px tall, so the panel fits 600 px even when the glance line wraps to two lines.

#### Bug Fixes

**15. Double Fetch on Map Moves**

- Moving the map position fetched the weather twice. It now fetches once.

**16. Glance High Uses the Measured Temperature**

- The glance line used only the hourly forecast, so it could say "High 74° at 3 PM" while it was already 77°. When the measured temperature is at or above the forecast high, it now says "High 77° now".

**17. Sunrise/Sunset Date**

- Sunrise/sunset is requested for the device's own date. Without it, the service could answer for the UTC date, which in Arizona is already tomorrow from 5 PM. That switched the night icon early near sunset.

**18. Alert Banner Accepts Taps**

- Taps on the banner went through to the map. The banner now handles them.

#### Cleanup

**19. Removed Unused Code From the Original App**

- `DailyChart` and `HourlyChart` (replaced by the toggle charts).
- `CurrentWeather/openweathermap_index.js` (from the OpenWeatherMap days).
- The never-drawn OpenWeatherMap `WeatherLayer` overlay, which would have sent the Tomorrow.io key to OpenWeatherMap if switched on.

---

### Repository

#### Cleanup

**1. Docker Image Folder Removed**

- The `Docker Image` folder ran the original app (Node 12), not this edition, so it was misleading here.

**2. .gitignore**

- Now also covers `settings-auth.json` (PIN hash), `weather-cache.json`, and local backup files (`*.bak*`, `*.stock`).

---

### Documentation

**README.md — Version 3.4.0**

- Rewritten in a single logical flow: Purpose, Scope, Prerequisites, Installation (9 steps), Verify Installation, Configuration, Usage, Features, Weather Call Budget, Security, Updating, Building, Troubleshooting, Support, Credits, Revision Control, License.
- Kiosk installation for Raspberry Pi OS Lite (Trixie), including SSH deploy keys, the systemd service, Openbox/surf, swappiness and Wi-Fi power saving.
- Troubleshooting consolidated into one section by area: network, display, settings, weather data.
- Elewin's version notes moved from the readme into this changelog.

**CHANGELOG.md**

- Organized by date and component.

---

### Known Limitations

- The touchscreen reports drags as several separate touches, so dragging the map is unreliable on the kiosk. Panning and zooming work best from another computer, or with the + / − buttons.
- After sunset, "Sunrise in" is estimated from today's sunrise plus 24 hours, which can be off by a minute or two.
- Expired alerts are not kept. An alert that ended while nobody was looking cannot be reopened.
- After a quick reboot, avahi may rename the Pi to `Pi-Weather-2.local`. Run `sudo systemctl restart avahi-daemon` to fix it.
- Sunrise/sunset comes from the version 1 sunrise-sunset.org API. The local-date fix was confirmed on 2026-12-01.
- A running radar animation makes the kiosk page's memory grow slowly. See 2026-12-01 for the nightly reload.

---

## [2026-05-04]

### Overview

Pi Weather Station v3.0.2 by elewin.

- Updated to use the latest [Tomorrow.io](https://www.tomorrow.io/) API, other bug fixes.

---

## [2021-01-22]

### Overview

Pi Weather Station v2.0.0 by elewin.

- Now uses the [Tomorrow.io](https://www.tomorrow.io/) (formerly ClimaCell) API v4. For ClimaCell API v3 keys, use [Pi Weather Station v1](https://github.com/elewin/pi-weather-station/releases/tag/v1.0).

Earlier history: see the original project, [elewin/pi-weather-station](https://github.com/elewin/pi-weather-station).
