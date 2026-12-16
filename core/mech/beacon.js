// Maják (LES v28): not shown to everyone on a timer any more. When you walk
// into the Oltář it shows you one beacon: a spot on a street at least
// beacon.minDist m away. Reach it within beacon.windowMin minutes: points and
// a material. Then the Oltář shows the next one. Places come from the seed in
// order (1st, 2nd, … beacon), so they are the same on every phone.
//
// lab.json "beacon": { radius, points, windowMin, minDist, areaRadius, itemChance }
// state.lab.mb = { k, x, y, until } (the one you are after) | null; state.lab.mbK = how many so far
import { gameRng, addPoints, areaSpot } from '../lab.js';
import { dist } from '../geo.js';
import { insideType } from './zonetypes.js';
import { giveRandom } from './inventory.js';

const cfg = (game) => game.lab?.beacon;

function spotFor(state, game, k, from) {
  const b = cfg(game);
  let best = null, bd = -1;
  for (let j = 0; j < 30; j++) {
    const p = areaSpot(game, b.areaRadius ?? 600, gameRng(state, game, `beacon:${k}:${j}`));
    if (!p) continue;
    const d = from ? dist(p, from) : Infinity;
    if (d >= (b.minDist ?? 150)) return p;
    if (d > bd) { bd = d; best = p; }
  }
  return best;
}

export function tickAltarBeacon(state, game, t) {
  const b = cfg(game), p = state.position;
  if (!b || !p) return state;
  let s = state, B = s.lab.mb;
  if (B) {
    if (s.lab.dead == null && dist(B, p) <= (b.radius ?? 30) + 5) {
      s = { ...s, lab: { ...s.lab, mb: null, mbK: (s.lab.mbK ?? 0) + 1, beaconHits: (s.lab.beaconHits ?? 0) + 1 } };
      s = addPoints(s, 'beacon', b.points ?? 20, 'Chycený maják', t);
      if (gameRng(state, game, `beaconDrop:${B.k}`)() * 100 < (b.itemChance ?? 100)) s = giveRandom(s, game, 'base', `beaconItem:${B.k}`, t, 'maják');
    } else if (t > B.until) {
      s = addPoints({ ...s, lab: { ...s.lab, mb: null, mbK: (s.lab.mbK ?? 0) + 1 } }, 'beacon', 0, '✦ Maják zhasl – nový ti ukáže Oltář', t);
    }
  }
  if (!s.lab.mb && s.lab.dead == null && insideType(s, game, 'chapel')) {
    const k = s.lab.mbK ?? 0, at = spotFor(s, game, k, p);
    if (at) {
      s = { ...s, lab: { ...s.lab, mb: { k, x: at.x, y: at.y, until: t + (b.windowMin ?? 5) * 60000 } } };
      s = addPoints(s, 'beacon', 0, `✦ Oltář ti ukázal maják – máš ${b.windowMin ?? 5} min`, t);
    }
  }
  return s;
}

export function altarBeaconView(state, game, now) {
  const b = cfg(game), B = state.lab?.mb;
  if (!b || !B) return { active: false };
  return { active: true, x: B.x, y: B.y, radius: b.radius ?? 30, points: b.points ?? 20, endsInMs: Math.max(0, B.until - now),
    dist: state.position ? Math.round(dist(B, state.position)) : null };
}
