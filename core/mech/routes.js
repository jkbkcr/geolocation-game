// Wandering routes for the LES forests: from one waypoint to the next (zone
// points and clue spots), built together so several forests never run into
// each other. Same seed = same routes on every phone.
import { gameRng, gameSeed } from '../lab.js';
import { toLocal, dist, signedDistance } from '../geo.js';

// Candidate waypoints: zone points (or centres) and clue spots.
export function waypoints(game) {
  if (game.lab._cloudPts) return game.lab._cloudPts;
  const pts = [];
  for (const z of game.zones) if (z.point) pts.push(toLocal(game.origin, z.point[0], z.point[1]));
  for (const p of game.points) if (!p.zoneClue) pts.push(p.shape.center);
  // The Les doesn't head for the start or the keep-out area (forest.js mask)
  const c = game.lab.forest ?? {}, away = (c.radius ?? 70) * 0.6;
  const ok = pts.filter((p) => !(c._safe && signedDistance(p, c._safe) < 15 + away) && !(c._keep && signedDistance(p, c._keep) < away));
  game.lab._cloudPts = ok.length ? ok : pts.length ? pts : [{ x: 0, y: 0 }];
  return game.lab._cloudPts;
}

// Routes of all clouds of a group, built together so they don't cross: the
// cloud that reaches its waypoint first picks the next one at random among
// waypoints at least 60 m away whose path stays at least `apart` m (default
// 2.65 × radius) from the other clouds' current paths. Only if none does, the
// one that keeps farthest. So they wander freely but never run into each
// other. 
// Shortest distance between two segments (sampled; good enough here)
function segGap(a, b, c, d) {
  let m = Infinity;
  for (let s = 0; s <= 8; s++) for (let u = 0; u <= 8; u++) {
    const p = { x: a.x + (b.x - a.x) * s / 8, y: a.y + (b.y - a.y) * s / 8 }, q = { x: c.x + (d.x - c.x) * u / 8, y: c.y + (d.y - c.y) * u / 8 };
    m = Math.min(m, dist(p, q));
  }
  return m;
}
const memo = new WeakMap();
function routes(state, game, base) {
  const m = memo.get(game) ?? new Map(); memo.set(game, m);
  const n = Math.max(1, Math.round(game.lab?.forest?.count ?? 1));
  const key = `${gameSeed(state, game)}|${base}|${n}`;
  if (!m.has(key)) {
    const pts = waypoints(game), rnd = gameRng(state, game, `clouds:${base}`), R0 = [];
    const R = Array.from({ length: n }, (_, i) => {
      // start points spread out too
      let best = null, bd = -1;
      for (let k = 0; k < 20; k++) { const p = pts[Math.floor(rnd() * pts.length)]; const d = i ? Math.min(...Array.from({ length: i }, (_, j) => dist(p, R0[j]))) : 0; if (d > bd) { bd = d; best = p; } }
      R0[i] = best; return [best];
    });
    const len = new Array(n).fill(0);
    const C = game.lab?.forest;
    const apart = C?.apart ?? 2.65 * (C?.radius ?? 40);
    while (R.some((r) => r.length < 400)) {
      let i = 0; for (let j = 1; j < n; j++) if (len[j] < len[i]) i = j; // reaches its waypoint first
      const cur = R[i][R[i].length - 1];
      // the other clouds' current legs (from their last waypoint to the next)
      const legs = R.filter((_, j) => j !== i).map((r) => [r[Math.max(0, r.length - 2)], r[r.length - 1]]);
      const cand = [];
      for (let k = 0; k < 30; k++) {
        const p = pts[Math.floor(rnd() * pts.length)];
        if (dist(p, cur) < 60) continue;
        cand.push([p, legs.length ? Math.min(...legs.map(([a, b]) => segGap(cur, p, a, b))) : Infinity]);
      }
      const ok = cand.filter(([, g]) => g >= apart);
      let best = ok.length ? ok[Math.floor(rnd() * ok.length)][0] : cand.sort((a, b) => b[1] - a[1])[0]?.[0];
      best ??= pts[Math.floor(rnd() * pts.length)];
      len[i] += dist(cur, best); R[i].push(best);
      if (R[i].length >= 400) len[i] = Infinity;
    }
    m.set(key, R);
  }
  return m.get(key);
}
export const route = (state, game, i) => routes(state, game, 100)[i % 100];

// Where cloud i is after `walked` metres along its route.
export function along(r, walked) {
  for (let k = 0; k + 1 < r.length; k++) {
    const d = dist(r[k], r[k + 1]);
    if (walked <= d) { const f = d ? walked / d : 0; return { x: r[k].x + (r[k + 1].x - r[k].x) * f, y: r[k].y + (r[k + 1].y - r[k].y) * f }; }
    walked -= d;
  }
  return r[r.length - 1];
}

