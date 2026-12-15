// Zone clues: every zone with a `point` also gets a clue there, shown only in
// games where that zone sits out (zonetypes.js zoneLayout, mechanic zoneclues).
import { toLocal } from '../geo.js';
import { hintArea } from '../game.js';
import { isZoneActive } from './zonetypes.js';

// Every zone with a `point` also gets a clue there (id zp-<zone>). It is
// shown only in games where that zone sits out (zonetypes.js zoneLayout).
export function attachZoneClues(game) {
  game.points = game.points.filter((p) => !p.zoneClue);
  const loc = (ll) => toLocal(game.origin, ll[0], ll[1]);
  const S = game.settings;
  for (const z of game.zones) {
    if (!z.point) continue;
    const r = S.pointFence?.radius ?? game.points[0]?.radius ?? 8;
    const raw = { id: `zp-${z.id}`, title: z.name, text: z.name, radius: game.points[0]?.radius ?? r, zoneClue: z.id };
    const center = loc(z.point);
    game.points.push({ ...raw, at: z.point, shape: { type: 'circle', center, radius: raw.radius }, fence: { ...S.pointFence }, hintArea: hintArea(raw, center, S, loc) });
  }
  return game;
}

// A zone clue is hidden unless its zone sits out this game.
export function isPointHidden(state, game, p) {
  return p.zoneClue ? isZoneActive(state, game, p.zoneClue) : false;
}
