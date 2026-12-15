// Zone clues: every zone with a `point` also gets a clue there, shown only in
// games where that zone sits out (zonetypes.js zoneLayout, mechanic zoneclues).
import { toLocal } from '../geo.js';
import { hintArea } from '../game.js';
import { isZoneActive, inactiveZones } from './zonetypes.js';
import { gameRng, gameSeed } from '../lab.js';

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

// A zone clue is hidden unless its zone sits out this game. With the
// mechanic on, only lab.clueCount of the possible clues (places + zones that
// sit out) take part, picked by the game seed: the map differs every game.
const memo = new WeakMap();
function usedClues(state, game) {
  const n = game.lab?.clueCount ?? 0;
  if (!state.lab?.enabled?.zoneclues || !n) return null;
  const m = memo.get(game) ?? new Map(); memo.set(game, m);
  const key = `${gameSeed(state, game)}|${inactiveZones(state, game).join()}|${n}`;
  if (!m.has(key)) {
    const pool = game.points.filter((p) => !p.zoneClue || !isZoneActive(state, game, p.zoneClue)).map((p) => p.id);
    const rnd = gameRng(state, game, 'clueSet');
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    m.set(key, new Set(pool.slice(0, n)));
  }
  return m.get(key);
}
export function isPointHidden(state, game, p) {
  if (p.zoneClue && isZoneActive(state, game, p.zoneClue)) return true;
  const used = usedClues(state, game);
  return used ? !used.has(p.id) : false;
}
