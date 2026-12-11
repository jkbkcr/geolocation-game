Build an MVP of a location-based night game for a scout event
(about 12 teams, town center of Horažďovice, Czechia). 
Read this whole brief first, then propose a plan before coding.

GOAL (MVP): a PWA that works fully offline on my phone. Shows my
GPS position and trail, a few hard-coded zones that highlight when
I'm inside, and an "Investigate" button that only unlocks when I'm
inside a hidden radius at a real-world point, then reveals text
after a short delay. Progress saved on the phone.

FUTURE: the same code must expand to an online multiplayer
version (server + live shared state), so structure matters:
- core/      pure game logic, no browser code (zones, geofence
             checks, investigate rules, game state)
- location/  GPS provider interface: real GPS + simulated walker
             for desk testing
- transport/ interface with sendAction()/onState(); now a
             LocalTransport, later a WebSocketTransport
- ui/        map/canvas, position dot, trail, investigate button
- data/      zones and investigation points as JSON

CONSTRAINTS:
- Plain HTML/JS (no heavy framework), installable PWA with
  service worker
- No basemap for now: draw zones and position on a canvas in
  local coordinates around a fixed origin
- Allow GPS wobble (no flickering lock/unlock), 20-30 m radii
- Dark, low-brightness UI for night use
- Init a Git repo and commit after each working step

Start with a plan and the file structure, then build step by step.