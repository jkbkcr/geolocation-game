// LES (fantasy variant): a forest that wanders over the map like the
// contamination clouds (same routes, see contamination.js), but slower and
// bigger. From outside you can't see into it; once inside you see what's
// there. Monsters appear inside and move with the forest. Stand next to one
// with a good enough sword for `killSec` seconds to kill it: points + a
// trophy you can sell on the Tržiště. Next to a monster you can't kill you
// lose `hurtPerMinute` points a minute – unless you wear the Elfí kápě
// (effect `hidden`), which hides you from monsters.
//
// lab.json "forest": { "at": 5, "count": 1, "radius": 70, "speed": 10,
//   "spawnEvery": 2, "lifeMin": 12, "killRadius": 15, "hurtPerMinute": 30,
//   "monsters": [{ "id": "wolf", "name": "Vlk", "icon": "🐺", "power": 1, "killSec": 5, "points": 10, "loot": "pelt", "weight": 5 }, …] }
// Sword power = strongest item effect `swordPower` (Meč 1, Runový meč 2).
import { gameRng, gameMs, addPoints } from '../lab.js';
import { dist } from '../geo.js';
import { route, along } from './contamination.js';
import { effect, giveItem, itemDef } from './inventory.js';
import { safeZones } from './zonetypes.js';

const cfg = (game) => game.lab?.forest;
const on = (state) => !!state.lab?.enabled?.forest;

// Forest circles at a moment (they use routes 100+i, so they don't follow the clouds).
export function forestsAt(state, game, now) {
  const c = cfg(game), g = gameMs(state, now);
  if (!c || g == null) return { forests: [], inMs: null };
  const start = (c.at ?? 5) * 60000;
  if (g < start) return { forests: [], inMs: start - g };
  const walked = (g - start) / 60000 * (c.speed ?? 10);
  const n = Math.max(1, Math.round(c.count ?? 1));
  return { forests: Array.from({ length: n }, (_, i) => ({ ...along(route(state, game, 100 + i), walked), r: c.radius ?? 70, i, lobes: lobes(state, game, i), w: walked / 40 })), inMs: 0 };
}
// Irregular outline: a few seeded waves around the circle that slowly
// shift as the forest walks, so the edge looks ragged and keeps changing.
function lobes(state, game, i) {
  const rnd = gameRng(state, game, `forestShape:${i}`), irr = cfg(game).irregular ?? 0.3;
  return [2, 3, 5, 7].map((k, j) => ({ k, a: irr * (0.5 + rnd() * 0.5) / (j + 1), ph: rnd() * 2 * Math.PI, sp: (rnd() - 0.5) * 2 }));
}
// Edge distance of forest f in direction `ang` (radians), between 0.6 and 1.35 × r.
export function forestEdge(f, ang) {
  let m = 1;
  for (const L of f.lobes ?? []) m += L.a * Math.sin(L.k * ang + L.ph + L.sp * (f.w ?? 0));
  return f.r * Math.min(1.35, Math.max(0.6, m));
}
export const inForestOne = (f, p) => dist(f, p) <= forestEdge(f, Math.atan2(p.y - f.y, p.x - f.x));
export const inForest = (forests, p) => !!p && forests.some((f) => inForestOne(f, p));

// Monster k: born at start + k*spawnEvery in forest k % count, at a seeded
// offset; alive until killed or lifeMin is over.
function monster(state, game, k) {
  const c = cfg(game), rnd = gameRng(state, game, `monster:${k}`);
  const list = c.monsters ?? [];
  const total = list.reduce((a, m) => a + (m.weight ?? 1), 0);
  let r = rnd() * total, type = list[0];
  for (const m of list) { if ((r -= m.weight ?? 1) <= 0) { type = m; break; } }
  const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * (c.radius ?? 70) * 0.5; // always inside the ragged edge (≥ 0.6 r)
  const born = ((c.at ?? 5) + k * (c.spawnEvery ?? 2)) * 60000;
  return { k, type, dx: Math.cos(a) * d, dy: Math.sin(a) * d, born, dies: born + (c.lifeMin ?? 12) * 60000, f: k % Math.max(1, Math.round(c.count ?? 1)) };
}

// Living monsters now, with their map position.
export function monstersAt(state, game, now) {
  const c = cfg(game), g = gameMs(state, now);
  if (!c?.monsters?.length || g == null) return [];
  const { forests } = forestsAt(state, game, now);
  if (!forests.length) return [];
  const killed = state.lab?.forest?.killed ?? [];
  const every = (c.spawnEvery ?? 2) * 60000, first = (c.at ?? 5) * 60000;
  const last = Math.floor((g - first) / every);
  const out = [];
  for (let k = Math.max(0, last - Math.ceil((c.lifeMin ?? 12) * 60000 / every)); k <= last; k++) {
    const m = monster(state, game, k);
    if (g < m.born || g >= m.dies || killed.includes(k)) continue;
    const f = forests[m.f] ?? forests[0];
    out.push({ ...m, x: f.x + m.dx, y: f.y + m.dy });
  }
  return out;
}

const power = (state, game) => effect(state, game, 'swordPower') ?? 0;

// Lab tick: fight the monster next to you (or get hurt by it).
export function tickForest(state, game, t, dt) {
  const c = cfg(game), p = state.position;
  if (!c || !p) return state;
  let F = state.lab.forest ?? { killed: [], fight: null, hurtMs: 0 };
  // Lovecká zbroj (forestPays): points for every minute inside a forest
  if (effect(state, game, 'forestPays') && inForest(forestsAt(state, game, t).forests, p)) F = { ...F, payMs: (F.payMs ?? 0) + dt };
  if (F !== state.lab.forest) state = { ...state, lab: { ...state.lab, forest: F } };
  const near = monstersAt(state, game, t).filter((m) => dist(m, p) <= (c.killRadius ?? 15))
    .sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (!near) return F.fight ? { ...state, lab: { ...state.lab, forest: { ...F, fight: null } } } : state;
  if (power(state, game) >= (near.type.power ?? 1)) {
    const ms = (F.fight?.k === near.k ? F.fight.ms : 0) + dt;
    if (ms < (near.type.killSec ?? 5) * 1000) return { ...state, lab: { ...state.lab, forest: { ...F, fight: { k: near.k, ms } } } };
    let s = { ...state, lab: { ...state.lab, forest: { ...F, fight: null, killed: [...F.killed, near.k] } } };
    s = addPoints(s, 'forest', near.type.points ?? 10, `⚔ Poražen: ${near.type.icon ?? ''} ${near.type.name}`, t);
    if (near.type.loot && itemDef(game, near.type.loot)) s = giveItem(s, game, near.type.loot, t, near.type.name);
    return s;
  }
  if (effect(state, game, 'hidden')) return state; // Elfí kápě: monsters don't see you
  if (safeZones(state, game).some((z) => state.zones?.[z]?.inside)) return state; // Kaple
  return { ...state, lab: { ...state.lab, forest: { ...F, fight: null, hurtMs: (F.hurtMs ?? 0) + dt } } };
}

export function forestPoints(state, game) {
  const c = cfg(game);
  return c ? -Math.floor((state.lab?.forest?.hurtMs ?? 0) / 60000 * (c.hurtPerMinute ?? 30)) : 0;
}
export function forestPayPoints(state, game) {
  const c = cfg(game);
  return c ? Math.floor((state.lab?.forest?.payMs ?? 0) / 60000 * (c.payPerMinute ?? 8)) : 0;
}

export function forestView(state, game, now) {
  const c = cfg(game);
  if (!c) return null;
  const { forests, inMs } = forestsAt(state, game, now);
  const p = state.position, inside = inForest(forests, p);
  const monsters = monstersAt(state, game, now);
  const F = state.lab?.forest ?? {};
  const near = p ? monsters.filter((m) => dist(m, p) <= (c.killRadius ?? 15)).sort((a, b) => dist(a, p) - dist(b, p))[0] : null;
  return {
    forests, startsInMs: inMs, inside, cell: c.cell ?? 10,
    // Only from inside a forest you see what's in it
    monsters: inside ? monsters.map((m) => ({ x: m.x, y: m.y, icon: m.type.icon, name: m.type.name, k: m.k })) : [],
    near: near && { name: near.type.name, icon: near.type.icon, canKill: power(state, game) >= (near.type.power ?? 1),
      progress: F.fight?.k === near.k ? Math.min(1, F.fight.ms / ((near.type.killSec ?? 5) * 1000)) : 0, hidden: !!effect(state, game, 'hidden') },
    killed: (F.killed ?? []).length, lost: -forestPoints(state, game), hurtPerMinute: c.hurtPerMinute ?? 30,
  };
}
