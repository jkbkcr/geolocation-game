// Places unlocked by codes: entering a code from a judge makes a new place
// appear on the map. Go there and explore it like a clue (+ its points).
//
// lab.json  "codes": [{ "hash": "...", "label": "...", "points": 5,
//   "place": { "title": "Stará studna", "at": [lat, lon], "radius": 10,
//              "text": "Zápis do deníku…", "points": 15 } }]
// Places are added to game.points (with `unlock` = the code's hash), so
// geofences and investigating work as for any clue; they stay hidden until
// their code was entered.
import { toLocal } from '../geo.js';

export function attachPlaces(game, codes = []) {
  game.points = game.points.filter((p) => !p.unlock);
  const loc = (ll) => toLocal(game.origin, ll[0], ll[1]);
  codes.forEach((c, i) => {
    if (!c.place?.at || !c.hash) return;
    const pl = c.place;
    const center = loc(pl.at);
    const p = {
      id: `place-${i + 1}`, title: pl.title || `Místo ${i + 1}`, text: pl.text ?? '',
      radius: pl.radius ?? 10, points: pl.points ?? 0, unlock: c.hash, at: pl.at,
    };
    game.points.push({
      ...p,
      shape: { type: 'circle', center, radius: p.radius },
      fence: { ...game.settings.pointFence },
      // Unlocked places show their area straight away (no hidden offset)
      hintArea: { type: 'circle', center, radius: Math.max(p.radius + 5, pl.hintRadius ?? game.settings.hintRadius) },
    });
  });
  return game;
}

// A place is hidden until its code was entered (and while codes are off).
export function isPointHidden(state, game, p) {
  if (!p.unlock) return false;
  if (!state.lab?.enabled?.codes) return true;
  return !(state.lab.codesUsed ?? []).includes(p.unlock);
}

export function placePoints(state, game, now) {
  return game.points
    .filter((p) => p.unlock && !isPointHidden(state, game, p) && state.investigations[p.id] && now >= state.investigations[p.id].revealAt)
    .reduce((a, p) => a + (p.points ?? 0), 0);
}
