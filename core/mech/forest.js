// LES: a forest that wanders over the map (routes.js). From outside you can't
// see into it and from inside you can't see out. Trolls appear in it at set
// minutes (forest.spawn) and move with it. Stand next to one with a sharp,
// strong enough sword for `killSec` seconds: a trophy you sell on the Tržiště
// and the sword is dull after it (it sharpens itself when you walk into the
// Kovárna). Meet one without such a sword and you die: nothing works until
// you reach the Oltář. An Amulet saves you once: it breaks, the troll flees.
//
// lab.json "forest": { "at": 0, "count": 1, "radius": 100, "speed": 15, "lifeMin": 5, "killRadius": 15,
//   "spawn": [{ "at": 5, "level": 1 }, …],
//   "monsters": [{ "level": 1, "id": "troll1", "name": "Troll", "icon": "🧌", "power": 1, "killSec": 5, "loot": "trolltooth" }, …] }
// Sword power = strongest item effect `swordPower` (Meč 1, Runový meč 2).
import { gameRng, gameMs, addPoints } from '../lab.js';
import { dist, toLocal, signedDistance } from '../geo.js';
import { route, along } from './routes.js';
import { effect, giveItem, itemDef } from './inventory.js';
import { safeZones, insideType, zoneOfType } from './zonetypes.js';

const cfg = (game) => game.lab?.forest;
const on = (state) => !!state.lab?.enabled?.forest;

// Forests at a moment (routes 100+i).
// Each forest is a "living" bitmap on a fixed world grid (cell m): a noise
// field that slowly changes with game time (domain-warped value noise), held
// together around the wandering centre, then smoothed by a few steps of a
// cellular automaton so the edge looks like growing woods (outcrops, small
// clearings) rather than a blur. Same seed + same time = same shape on every
// phone. Grids are cached per 2 s of game time.
export function forestsAt(state, game, now) {
  const c = cfg(game);
  // Before the start (seed already drawn): preview of where the forest starts
  const g = gameMs(state, now) ?? (state.lab?.seed != null && state.lab?.startedAt == null ? (c?.at ?? 0) * 60000 : null);
  if (!c || g == null) return { forests: [], inMs: null };
  const start = (c.at ?? 0) * 60000;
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
  const grid = forestBits(c, seed, at, g);
  if (cache.size > 40) cache.clear();
  cache.set(key, grid);
  return grid;
}
// The forest's cells around centre `at` at game time g (ms). Pure: also used
// by the settings preview (ui/mechsettings.js).
export function forestBits(c, seed, at, g) {
  const cell = c.cell ?? 8, r = c.radius ?? 70;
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
  // Never in the keep-out area (the start side of the water) or near the start
  if (c._keep || c._safe) for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) {
    const q = { x: (x0 + k + 0.5) * cell, y: (y0 + j + 0.5) * cell };
    if ((c._safe && signedDistance(q, c._safe) <= 15) || (c._keep && signedDistance(q, c._keep) <= 0)) bits[j * cols + k] = 0;
  }
  return { x0, y0, cols, rows, cell, bits: Array.from(bits) };
}

// Called once at load: the start zone's shape (15 m around it stay free) and
// the keep-out polygon in local coordinates (lab.json start, forest.keepOut).
export function attachForest(game) {
  const c = cfg(game), S = game.lab?.start;
  if (!c) return game;
  const z = S?.zone && game.zones.find((x) => x.id === S.zone);
  if (z) c._safe = z.shape;
  if (c.keepOut?.polygon?.length) c._keep = { type: 'polygon', points: c.keepOut.polygon.map(([lat, lon]) => toLocal(game.origin, lat, lon)) };
  return game;
}
export function inForestOne(f, p) {
  const G = f.grid;
  if (!G) return dist(f, p) <= f.r;
  const k = Math.floor(p.x / G.cell) - G.x0, j = Math.floor(p.y / G.cell) - G.y0;
  return k >= 0 && j >= 0 && k < G.cols && j < G.rows && G.bits[j * G.cols + k] === 1;
}
export const inForest = (forests, p) => !!p && forests.some((f) => inForestOne(f, p));

// Trolls: one per entry of forest.spawn ({ at: game minute, level }), in a
// seeded spot of the forest's solid middle; it lives lifeMin minutes or until
// killed. Its type = forest.monsters entry with that level.
export function spawnList(game) {
  const c = cfg(game);
  return (c?.spawn ?? []).map((x, k) => ({ ...x, k, type: (c.monsters ?? []).find((m) => m.level === x.level) ?? c.monsters?.[0] })).filter((x) => x.type);
}
function monster(state, game, sp) {
  const c = cfg(game), rnd = gameRng(state, game, `monster:${sp.k}`);
  const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * (c.radius ?? 70) * 0.45; // in the solid middle of the forest
  const born = sp.at * 60000;
  return { k: sp.k, type: sp.type, dx: Math.cos(a) * d, dy: Math.sin(a) * d, born, dies: born + (c.lifeMin ?? 5) * 60000, f: sp.k % Math.max(1, Math.round(c.count ?? 1)) };
}

// Living monsters now, with their map position.
export function monstersAt(state, game, now) {
  const g = gameMs(state, now);
  if (g == null) return [];
  const { forests } = forestsAt(state, game, now);
  if (!forests.length) return [];
  const killed = [...(state.lab?.forest?.killed ?? []), ...(state.lab?.forest?.fled ?? [])];
  const out = [];
  for (const sp of spawnList(game)) {
    const m = monster(state, game, sp);
    if (g < m.born || g >= m.dies || killed.includes(m.k)) continue;
    const f = forests[m.f] ?? forests[0];
    out.push({ ...m, x: f.x + m.dx, y: f.y + m.dy });
  }
  return out;
}
// Next troll to come: { at (game ms), type } or null
export function nextMonster(state, game, now) {
  const g = gameMs(state, now) ?? 0;
  const sp = spawnList(game).find((x) => x.at * 60000 > g);
  return sp ? { inMs: sp.at * 60000 - g, type: sp.type } : null;
}

// Sword power = strongest `swordPower` among your items; 0 while the sword is
// dull (after every kill, until you walk into the Kovárna).
const power = (state, game) => (state.lab?.forest?.dull ? 0 : effect(state, game, 'swordPower') ?? 0);
const inChapel = (state, game) => safeZones(state, game).some((z) => state.zones?.[z]?.inside);

// Lab tick: fight the troll next to you, or die. Dead = revived in the Oltář.
export function tickForest(state, game, t, dt) {
  const c = cfg(game), p = state.position;
  if (!c || !p) return state;
  let F = state.lab.forest ?? { killed: [], fight: null };
  // Kovárna sharpens a dull sword by itself (Jakub)
  if (F.dull && inForgeZone(state, game)) {
    F = { ...F, dull: false };
    state = addPoints({ ...state, lab: { ...state.lab, forest: F } }, 'item', 0, '⚒ Kovárna ti naostřila meč', t);
  }
  if (state.lab.dead != null) {
    if (!inChapel(state, game)) return state;
    const s = { ...state, lab: { ...state.lab, dead: null, deadBy: null } };
    return addPoints(s, 'forest', 0, '🕯 Ožil jsi u Oltáře', t);
  }
  const near = monstersAt(state, game, t).filter((m) => dist(m, p) <= (c.killRadius ?? 15))
    .sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (!near) return F.fight ? { ...state, lab: { ...state.lab, forest: { ...F, fight: null } } } : state;
  if (inChapel(state, game)) return state; // Oltář: safe
  if (power(state, game) >= (near.type.power ?? 1)) {
    const ms = (F.fight?.k === near.k ? F.fight.ms : 0) + dt;
    if (ms < (near.type.killSec ?? 5) * 1000) return { ...state, lab: { ...state.lab, forest: { ...F, fight: { k: near.k, ms } } } };
    let s = { ...state, lab: { ...state.lab, forest: { ...F, fight: null, dull: true, killed: [...(F.killed ?? []), near.k] } } };
    s = addPoints(s, 'forest', near.type.points ?? 0, `⚔ Poražen: ${near.type.icon ?? ''} ${near.type.name}`, t); // points come from the trophy
    if (near.type.loot && itemDef(game, near.type.loot)) s = giveItem(s, game, near.type.loot, t, near.type.name);
    return s;
  }
  // No sword, a dull one or too weak: the Amulet saves you once (it breaks,
  // the troll flees, no trophy), else the troll kills you on the spot
  const am = (state.lab.items ?? []).findIndex((x) => itemDef(game, x.id)?.savesOnce);
  if (am >= 0) {
    const s = { ...state, lab: { ...state.lab, items: state.lab.items.filter((_, j) => j !== am), forest: { ...F, fight: null, fled: [...(F.fled ?? []), near.k] } } };
    return addPoints(s, 'forest', 0, `📿 Amulet tě zachránil a rozpadl se – ${near.type.icon ?? ''} ${near.type.name} utekl`, t);
  }
  const s = { ...state, lab: { ...state.lab, dead: t, deadBy: `${near.type.icon ?? ''} ${near.type.name}`.trim(), crafting: null, baking: null, forest: { ...F, fight: null, deaths: (F.deaths ?? 0) + 1 } } };
  return addPoints(s, 'forest', 0, `💀 Zabil tě ${near.type.icon ?? ''} ${near.type.name} – dojdi k Oltáři`, t);
}

const inForgeZone = (state, game) => (state.lab?.enabled?.zonetypes && zoneOfType(state, game, 'forge').length ? insideType(state, game, 'forge') : !!state.lab?.inForge);

export function forestView(state, game, now) {
  const c = cfg(game);
  if (!c) return null;
  const { forests, inMs } = forestsAt(state, game, now);
  const p = state.position, inside = inForest(forests, p);
  const monsters = monstersAt(state, game, now);
  const F = state.lab?.forest ?? {};
  const near = p ? monsters.filter((m) => dist(m, p) <= (c.killRadius ?? 15)).sort((a, b) => dist(a, p) - dist(b, p))[0] : null;
  const hasSword = (effect(state, game, 'swordPower') ?? 0) > 0;
  return {
    forests, startsInMs: inMs, inside, cell: c.cell ?? 8,
    // Only from inside a forest you see what's in it
    monsters: inside ? monsters.map((m) => ({ x: m.x, y: m.y, icon: m.type.icon, name: m.type.name, level: m.type.level, k: m.k })) : [],
    near: near && { name: near.type.name, icon: near.type.icon, canKill: power(state, game) >= (near.type.power ?? 1),
      progress: F.fight?.k === near.k ? Math.min(1, F.fight.ms / ((near.type.killSec ?? 5) * 1000)) : 0 },
    next: nextMonster(state, game, now),
    dead: state.lab?.dead != null ? { by: state.lab.deadBy } : null,
    dull: !!F.dull && hasSword,
    killed: (F.killed ?? []).length, deaths: F.deaths ?? 0,
  };
}
