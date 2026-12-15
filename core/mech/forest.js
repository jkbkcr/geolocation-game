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

// Forests at a moment (they use routes 100+i, so they don't follow the clouds).
// Each forest is a "living" bitmap on a fixed world grid (cell m): a noise
// field that slowly changes with game time (domain-warped value noise), held
// together around the wandering centre, then smoothed by a few steps of a
// cellular automaton so the edge looks like growing woods (outcrops, small
// clearings) rather than a blur. Same seed + same time = same shape on every
// phone. Grids are cached per 2 s of game time.
export function forestsAt(state, game, now) {
  const c = cfg(game), g = gameMs(state, now);
  if (!c || g == null) return { forests: [], inMs: null };
  const start = (c.at ?? 5) * 60000;
  if (g < start) return { forests: [], inMs: start - g };
  const walked = (g - start) / 60000 * (c.speed ?? 10);
  const n = Math.max(1, Math.round(c.count ?? 1));
  const tq = Math.floor(g / 2000) * 2000; // shape changes in 2 s steps
  return { forests: Array.from({ length: n }, (_, i) => {
    const at = along(route(state, game, 100 + i), walked);
    return { ...at, r: c.radius ?? 70, i, grid: forestGrid(state, game, i, at, tq) };
  }), inMs: 0 };
}

// --- living shape -----------------------------------------------------------
function hash3(x, y, z, s) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v),
    L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
function fbm(x, y, z, s) { // 3 octaves, 0..1
  return (vnoise(x, y, z, s) * 4 + vnoise(x * 2.03, y * 2.03, z * 1.7, s + 11) * 2 + vnoise(x * 4.1, y * 4.1, z * 2.9, s + 23)) / 7;
}
// Forest "density" at world point (x, y): high in the middle, noisy outward.
export function forestValue(c, seed, f, x, y, tMin) {
  const sc = c.noiseScale ?? 40, warp = c.warp ?? 0.8, rough = c.rough ?? 0.5;
  const u = x / sc, v = y / sc, t = tMin * (c.flow ?? 0.3);
  const qx = fbm(u + 5.2, v + 1.3, t, seed), qy = fbm(u + 1.7, v + 9.2, t, seed + 7);
  const n = fbm(u + warp * 2 * qx, v + warp * 2 * qy, t * 0.7, seed + 31);
  const d = Math.hypot(x - f.x, y - f.y) / f.r;
  return 1 - 0.5 * d * d + rough * (n - 0.5) * 2.4 * Math.pow(d, 1.2);
}
const cache = new Map();
function forestGrid(state, game, i, at, g) {
  const c = cfg(game), cell = c.cell ?? 8, r = c.radius ?? 70;
  const seed = Math.floor(gameRng(state, game, `forestNoise:${i}`)() * 1e6);
  const key = `${seed}|${i}|${g}|${cell}|${r}|${c.noiseScale}|${c.warp}|${c.rough}|${c.flow}|${c.smooth}|${c.speed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const R = r * 1.6, x0 = Math.floor((at.x - R) / cell), y0 = Math.floor((at.y - R) / cell);
  const cols = Math.ceil(2 * R / cell) + 1, rows = cols, f = { x: at.x, y: at.y, r };
  let bits = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++)
    bits[j * cols + k] = forestValue(c, seed, f, (x0 + k + 0.5) * cell, (y0 + j + 0.5) * cell, g / 60000) > 0.5 ? 1 : 0;
  for (let it = 0; it < (c.smooth ?? 2); it++) { // cellular automaton: majority of the 3×3 block
    const nb = new Uint8Array(bits.length);
    for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) {
      let sum = 0;
      for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
        const jj = j + dj, kk = k + dk;
        if (jj >= 0 && jj < rows && kk >= 0 && kk < cols) sum += bits[jj * cols + kk];
      }
      nb[j * cols + k] = sum >= 5 ? 1 : 0;
    }
    bits = nb;
  }
  const grid = { x0, y0, cols, rows, cell, bits: Array.from(bits) };
  if (cache.size > 40) cache.clear();
  cache.set(key, grid);
  return grid;
}
export function inForestOne(f, p) {
  const G = f.grid;
  if (!G) return dist(f, p) <= f.r;
  const k = Math.floor(p.x / G.cell) - G.x0, j = Math.floor(p.y / G.cell) - G.y0;
  return k >= 0 && j >= 0 && k < G.cols && j < G.rows && G.bits[j * G.cols + k] === 1;
}
export const inForest = (forests, p) => !!p && forests.some((f) => inForestOne(f, p));

// Monster k: born at start + k*spawnEvery in forest k % count, at a seeded
// offset; alive until killed or lifeMin is over.
function monster(state, game, k) {
  const c = cfg(game), rnd = gameRng(state, game, `monster:${k}`);
  const list = c.monsters ?? [];
  const total = list.reduce((a, m) => a + (m.weight ?? 1), 0);
  let r = rnd() * total, type = list[0];
  for (const m of list) { if ((r -= m.weight ?? 1) <= 0) { type = m; break; } }
  const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * (c.radius ?? 70) * 0.45; // in the solid middle of the forest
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
    forests, startsInMs: inMs, inside, cell: c.cell ?? 8,
    // Only from inside a forest you see what's in it
    monsters: inside ? monsters.map((m) => ({ x: m.x, y: m.y, icon: m.type.icon, name: m.type.name, k: m.k })) : [],
    near: near && { name: near.type.name, icon: near.type.icon, canKill: power(state, game) >= (near.type.power ?? 1),
      progress: F.fight?.k === near.k ? Math.min(1, F.fight.ms / ((near.type.killSec ?? 5) * 1000)) : 0, hidden: !!effect(state, game, 'hidden') },
    killed: (F.killed ?? []).length, lost: -forestPoints(state, game), hurtPerMinute: c.hurtPerMinute ?? 30,
  };
}
