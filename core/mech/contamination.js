// Zamoření (contamination) as moving clouds: from `at` (game minutes) on,
// `count` clouds drift slowly over the map, from one waypoint to the next
// (zone points and clue spots – street corners and squares Jakub drew), at
// `speed` m per minute. A cloud is drawn as grid cells (`cell` m) within
// `radius` m of its centre. Inside a cloud without protection you lose
// `perMinute` points a minute; it also wipes painted squares it passes over
// (painting them again gives the points back). Plynová maska: no loss.
// Ochranný oblek (contamPays): `suitPerMinute` points a minute inside.
// Kaple (zone type) is safe: a cloud over it doesn't hurt you there.
// Same seed = same clouds on every phone.
//
// lab.json  "contamination": { "at": 8, "count": 2, "radius": 40, "speed": 20,
//                              "cell": 10, "perMinute": 60, "suitPerMinute": 8 }
import { gameRng, gameSeed, gameMs } from '../lab.js';
import { toLocal, dist } from '../geo.js';
import { effect } from './inventory.js';
import { safeZones } from './zonetypes.js';

const cfg = (game) => game.lab?.contamination;

// Candidate waypoints: zone points (or centres) and clue spots.
export function waypoints(game) {
  if (game.lab._cloudPts) return game.lab._cloudPts;
  const pts = [];
  for (const z of game.zones) if (z.point) pts.push(toLocal(game.origin, z.point[0], z.point[1]));
  for (const p of game.points) if (!p.zoneClue) pts.push(p.shape.center);
  game.lab._cloudPts = pts.length ? pts : [{ x: 0, y: 0 }];
  return game.lab._cloudPts;
}

// Routes of all clouds of a group, built together so they keep apart: the
// cloud that reaches its waypoint first picks the next one, out of 20 random
// waypoints at least 60 m away, the one farthest from where the other clouds
// are heading. Group 0 = contamination clouds, group 100 = LES forests.
const memo = new WeakMap();
function routes(state, game, base) {
  const m = memo.get(game) ?? new Map(); memo.set(game, m);
  const n = Math.max(1, Math.round((base >= 100 ? game.lab?.forest?.count : cfg(game)?.count) ?? 1));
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
    while (R.some((r) => r.length < 400)) {
      let i = 0; for (let j = 1; j < n; j++) if (len[j] < len[i]) i = j; // reaches its waypoint first
      const cur = R[i][R[i].length - 1];
      let best = null, bd = -1;
      for (let k = 0; k < 20; k++) {
        const p = pts[Math.floor(rnd() * pts.length)];
        if (dist(p, cur) < 60) continue;
        const d = n > 1 ? Math.min(...R.filter((_, j) => j !== i).map((r) => dist(p, r[r.length - 1]))) : 0;
        if (d > bd) { bd = d; best = p; }
      }
      best ??= pts[Math.floor(rnd() * pts.length)];
      len[i] += dist(cur, best); R[i].push(best);
      if (R[i].length >= 400) len[i] = Infinity;
    }
    m.set(key, R);
  }
  return m.get(key);
}
export const route = (state, game, i) => routes(state, game, i >= 100 ? 100 : 0)[i % 100];

// Where cloud i is after `walked` metres along its route.
function along(r, walked) {
  for (let k = 0; k + 1 < r.length; k++) {
    const d = dist(r[k], r[k + 1]);
    if (walked <= d) { const f = d ? walked / d : 0; return { x: r[k].x + (r[k + 1].x - r[k].x) * f, y: r[k].y + (r[k + 1].y - r[k].y) * f }; }
    walked -= d;
  }
  return r[r.length - 1];
}

// Clouds at a moment: [{ x, y, r }] (empty before `at`), plus when they come.
export function cloudsAt(state, game, now) {
  const c = cfg(game), g = gameMs(state, now);
  if (!c || g == null) return { clouds: [], inMs: null };
  const start = (c.at ?? 8) * 60000;
  if (g < start) return { clouds: [], inMs: start - g };
  const walked = (g - start) / 60000 * (c.speed ?? 20);
  const n = Math.max(1, Math.round(c.count ?? 2));
  return { clouds: Array.from({ length: n }, (_, i) => ({ ...along(route(state, game, i), walked), r: c.radius ?? 40 })), inMs: 0 };
}

export const inCloud = (clouds, p) => !!p && clouds.some((c) => dist(c, p) <= c.r);
const inSafeZone = (state, game) => safeZones(state, game).some((z) => state.zones?.[z]?.inside);


// Lab tick: time inside a cloud (loss or, with the suit, gain) and wiping
// painted squares under the clouds.
export function tickContamination(state, game, t, dt) {
  const { clouds } = cloudsAt(state, game, t);
  if (!clouds.length) return state;
  let lab = state.lab;
  if (inCloud(clouds, state.position) && !inSafeZone(state, game)) {
    if (effect(state, game, 'contamPays')) lab = { ...lab, suitMs: (lab.suitMs ?? 0) + dt };
    else if (!effect(state, game, 'noContamination')) lab = { ...lab, contamMs: { ...(lab.contamMs ?? {}), cloud: (lab.contamMs?.cloud ?? 0) + dt } };
  }
  // Wipe paint under the clouds
  const cells = game.lab?.paintCells, painted = lab.painted;
  if (cells && painted) {
    let np = null;
    for (const [z, idx] of Object.entries(painted)) {
      const list = cells[z]; if (!list || !idx.length) continue;
      const keep = idx.filter((i) => !inCloud(clouds, list[i]));
      if (keep.length !== idx.length) (np ??= { ...painted })[z] = keep;
    }
    if (np) lab = { ...lab, painted: np };
  }
  return lab === state.lab ? state : { ...state, lab };
}

// Points from clouds so far: minus for time inside, plus with the suit.
export function contaminationPoints(state, game) {
  const c = cfg(game);
  if (!c) return 0;
  const min = Object.values(state.lab?.contamMs ?? {}).reduce((a, b) => a + b, 0) / 60000;
  return -Math.floor(min * (c.perMinute ?? 60));
}
export function suitPoints(state, game) {
  const c = cfg(game);
  return c ? Math.floor((state.lab?.suitMs ?? 0) / 60000 * (c.suitPerMinute ?? 8)) : 0;
}

export function contaminationView(state, game, now) {
  const c = cfg(game);
  if (!c) return null;
  const { clouds, inMs } = cloudsAt(state, game, now);
  const inside = inCloud(clouds, state.position) && !inSafeZone(state, game);
  return {
    clouds, cell: c.cell ?? 10, startsInMs: inMs,
    inside, protected: !!effect(state, game, 'noContamination') || !!effect(state, game, 'contamPays'),
    suit: !!effect(state, game, 'contamPays'),
    nearM: state.position && clouds.length ? Math.round(Math.max(0, Math.min(...clouds.map((k) => dist(k, state.position) - k.r)))) : null,
    perMinute: c.perMinute ?? 60, suitPerMinute: c.suitPerMinute ?? 8,
    lost: -contaminationPoints(state, game),
  };
}
