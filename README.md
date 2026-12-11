# Noční hra (night geolocation game) – MVP

Offline PWA for a scout night game in the centre of Horažďovice. Plain HTML/JS, no build step, no dependencies.

## Run it

```sh
python3 -m http.server 8080     # or: npm run serve
```

- Desk testing: open `http://localhost:8080/?sim` (walks the route from `data/game.json`).
  `?sim&speed=5` walks 5× faster. In sim mode, **tap the map to walk there**.
- Real GPS: open without `?sim`. On a phone, GPS and the service worker need **HTTPS**
  (localhost is the only exception), so host it somewhere with HTTPS, open it once
  online in Chrome on Android, then "Add to Home screen". After that it runs offline.
- Tests: `npm test` (Node 20+, pure core/transport tests).

## Structure

| Folder | What | Browser code? |
|---|---|---|
| `core/` | geo math (lat/lon → metres around origin), hysteresis geofence, reducer `reduce(state, action, game)`, investigate rules, `view()` selector | no – runs in Node too |
| `location/` | `GeolocationProvider` (real GPS), `SimulatedWalker` | yes |
| `transport/` | `sendAction()` / `onState()` / `getState()`; `LocalTransport` runs the reducer locally and saves to localStorage | Local: yes |
| `ui/` | canvas map, panel, CSS, icons | yes |
| `data/game.json` | origin, zones (circle or polygon), hidden investigation points, sim route | – |

Multiplayer later: add `transport/websocket.js` with the same three methods; the server imports `core/` and runs the same reducer.

## Rules that handle GPS wobble (tunable per zone/point via `"fence": {...}`)

- Geofences use the **mean of the last 3 fixes** (≤15 s old), which halves jitter when standing still.
- Enter after **2 fixes in a row** inside the radius (clues: radius + 3 m, `settings.pointFence`).
- Leave only after 2 fixes more than **10 m outside** the edge.
- Fixes with accuracy worse than **40 m** (clues: **20 m**) are ignored. Clue radius is 10 m.
- When standing still, the last GPS fix is repeated every 3 s (for up to 30 s) so the lock still happens.

Investigate: unlocks inside a point's hidden radius → press → countdown (`revealDelaySec`, default 10 s) → text shown and saved. A started investigation finishes even if you walk away.

## Basemap

`data/basemap.json` holds OpenStreetMap streets, buildings, water and parks in local metres, drawn dimly under the game.
Build it once with `node tools/fetch-basemap.mjs` (needs internet, Node 18+), commit it, bump `VERSION` in `sw.js`.
Data © OpenStreetMap contributors (ODbL); the attribution is drawn on the map.

## Importing zones and clues from QGIS

Draw in QGIS in **WGS84 (EPSG:4326)**, export the layer as GeoJSON into `data/zones/`, then:

```sh
node tools/import-geojson.mjs data/zones/namesti.geojson --name "Náměstí"
```

Polygons become zones, points become clues. Optional attribute fields: `zone_id`, `name`, `color` (zones); `zone_id`, `name`, `text`, `radius` (clues). Re-importing a feature with the same id replaces it. Bump `VERSION` in `sw.js` afterwards.

## Clue search areas

Each unfound clue shows a dashed circle (default 40 m, `settings.hintRadius`) that contains the whole unlock radius but is shifted off-centre, so the middle isn't the answer. Per point: `"hint": false` to hide it, or `"hint": {"radius": 80, "center": [lat, lon]}` to place it by hand.

## Lab: test version with experimental mechanics

Open with `?lab` (e.g. `https://…/geolocation-game/?lab`). The normal address is unchanged.
⋯ menu › Lab: one switch per mechanic and **Spustit testovací hru**; all timings count from that button.
Config: `data/lab.json` (placeholders). Logic: `core/lab.js` (pure, tested), UI: `ui/lab.js`.

| Mechanic | What it does | Config |
|---|---|---|
| Zhasínání zón | every 20 min the next zone goes dark for 10 min, then comes back; dark zones give no points, their clues lock | `dark: {at, every, duration, zones}` |
| Mlha | map black except 80 m around you and 40 m around your trail | – |
| Body | 1 point per minute inside a zone, 10 per clue, 15 per riddle | `points` |
| Maják | bonus circle moves every N min; inside it when it moves = points | `beacon` |
| Typy indicií | riddle with answer box, fake clue, code word into the Deník | `clues: {pointId: …}` |
| Kódy | typed codes from judges / glow tokens, once each | `codes: [{hash, label, points, message}]`, hash via `node tools/lab-code.mjs WORD` |
| Zprávy | pre-written messages pop up at set times | `messages: [{at, text}]` |
| Hodiny | start code from the briefing starts the clock on each phone; hard end time with countdown | `startCode` (hash), `end: {at, place, text}` |

Schedules `{at, every?, duration?}`: `at` = a number or `"+45"` (minutes of game time; shifts with start and pause) or `"21:30"` (fixed phone clock time, before 12:00 = after midnight); `every` repeats, `duration` = how long each lasts. Game control (start / pause / end / restart) is in ⋯ › Lab.

## Editing the game

Edit `data/game.json`: `origin`, `zones[]` (`center`+`radius` or `polygon` of `[lat, lon]`), `points[]` (`at`, `radius`, `title`, `text`, optional `revealDelaySec`).
**Then bump `VERSION` in `sw.js`**, or installed phones keep the old cached files.

All coordinates and texts in the current file are **placeholders**.
