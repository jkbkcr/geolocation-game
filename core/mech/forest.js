// LES (v28): one big forest that stands still for the whole game. Its shape
// comes from the game seed: a core with several arms growing out of it, with
// a ragged noisy edge. It works as the fog: from outside you don't see into
// it (trolls, clues, Srdce lesa), from inside you see in and out.
//
// Trolls (forest.spawn: game minute + level) run fast (trollSpeed m/s) along
// the streets and paths inside the forest, on a route from the seed, so they
// are at the same place on every phone. Within hearRadius you hear them, within
// killRadius the fight is decided at once:
//   sharp sword (Meč: 1 fight, Runový meč: 2)  -> you win the trophy, the sword gets dull
//   dull or no sword -> Amulet saves you once (it breaks, the troll flees), else you die
// Dead = nothing works until you walk into the Oltář. Kovárna sharpens the sword.
// Srdce lesa: one secret spot in the forest, a big reward once.
//
// lab.json "forest": { radius, arms, armLen, armRadius, cell, noiseScale, warp, rough, smooth,
//   killRadius, hearRadius, trollSpeed, heart: { points, name, icon },
//   spawn: [{ at, level }], monsters: [{ level, id, name, icon, loot }], keepOut: { polygon } }
import { gameRng, gameMs, gameSeed, addPoints } from '../lab.js';
import { dist, toLocal, signedDistance } from '../geo.js';
import { waypoints, along } from './routes.js';
import { effect, giveItem, giveRandom, itemDef } from './inventory.js';
import { safeZones, insideType, zoneOfType } from './zonetypes.js';

const cfg = (game) => game.lab?.forest;

// --- shape ------------------------------------------------------------------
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
function fbm(x, y, s) { // 3 octaves, 0..1
  return (vnoise(x, y, 0, s) * 4 + vnoise(x * 2.03, y * 2.03, 0.5, s + 11) * 2 + vnoise(x * 4.1, y * 4.1, 0.9, s + 23)) / 7;
}

// The lobes of the forest: a core at `at` and `arms` chains of smaller
// circles wandering away from it. Pure (also used by the settings preview).
export function forestLobes(c, seed, at) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const R = c.radius ?? 85, n = Math.max(0, Math.round(c.arms ?? 4)), len = c.armLen ?? 150, ar = c.armRadius ?? 45;
  const lobes = [{ x: at.x, y: at.y, r: R }];
  const turn = rnd() * 2 * Math.PI;
  for (let k = 0; k < n; k++) {
    let dir = turn + (k + 0.3 + rnd() * 0.4) * 2 * Math.PI / n;
    let x = at.x + Math.cos(dir) * R * 0.7, y = at.y + Math.sin(dir) * R * 0.7;
    const step = ar * 0.7, steps = Math.max(1, Math.round(len * (0.6 + rnd() * 0.6) / step));
    for (let i = 0; i < steps; i++) {
      dir += (rnd() - 0.5) * 1.0; // the arm bends
      x += Math.cos(dir) * step; y += Math.sin(dir) * step;
      lobes.push({ x, y, r: ar * (1 - 0.45 * i / steps) });
    }
  }
  return lobes;
}
// Forest "density" at (x, y): high inside a lobe, noisy at the edge.
function forestValue(c, seed, lobes, x, y) {
  const sc = c.noiseScale ?? 30, warp = c.warp ?? 1, rough = c.rough ?? 0.6;
  const u = x / sc, v = y / sc;
  const qx = fbm(u + 5.2, v + 1.3, seed), qy = fbm(u + 1.7, v + 9.2, seed + 7);
  const n = fbm(u + warp * 2 * qx, v + warp * 2 * qy, seed + 31);
  let d = Infinity;
  for (const L of lobes) d = Math.min(d, Math.hypot(x - L.x, y - L.y) / L.r);
  return 1 - 0.5 * d * d + rough * (n - 0.5) * 2.4 * Math.pow(d, 1.2);
}
// The forest's cells (grid of `cell` m) for the given lobes, smoothed by a
// few steps of a cellular automaton; never in c._safe (start, 15 m around),
// c._keep (the start side of the water), outside c._bound (game boundary) or
// within 10 m of the special zones (`avoid`: their shapes; they stay in town).
export function forestBits(c, seed, lobes, avoid = []) {
  const cell = c.cell ?? 8;
  const xs = lobes.map((L) => [L.x - L.r * 1.6, L.x + L.r * 1.6]).flat(), ys = lobes.map((L) => [L.y - L.r * 1.6, L.y + L.r * 1.6]).flat();
  const x0 = Math.floor(Math.min(...xs) / cell), y0 = Math.floor(Math.min(...ys) / cell);
  const cols = Math.ceil(Math.max(...xs) / cell) - x0 + 1, rows = Math.ceil(Math.max(...ys) / cell) - y0 + 1;
  let bits = new Uint8Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++)
    bits[j * cols + k] = forestValue(c, seed, lobes, (x0 + k + 0.5) * cell, (y0 + j + 0.5) * cell) > 0.5 ? 1 : 0;
  for (let it = 0; it < (c.smooth ?? 2); it++) { // majority of the 3×3 block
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
  if (c._keep || c._safe || c._bound || avoid.length) for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) {
    if (!bits[j * cols + k]) continue;
    const q = { x: (x0 + k + 0.5) * cell, y: (y0 + j + 0.5) * cell };
    if ((c._safe && signedDistance(q, c._safe) <= 15) || (c._keep && signedDistance(q, c._keep) <= 0) || (c._bound && signedDistance(q, c._bound) > 0) || avoid.some((sh) => signedDistance(q, sh) <= 10)) bits[j * cols + k] = 0;
  }
  return { x0, y0, cols, rows, cell, bits: Array.from(bits) };
}

// Called once at load: start zone, keep-out polygon and boundary in local coordinates.
export function attachForest(game) {
  const c = cfg(game), S = game.lab?.start;
  if (!c) return game;
  const z = S?.zone && game.zones.find((x) => x.id === S.zone);
  if (z) c._safe = z.shape;
  if (c.keepOut?.polygon?.length) c._keep = { type: 'polygon', points: c.keepOut.polygon.map(([lat, lon]) => toLocal(game.origin, lat, lon)) };
  const B = game.lab?.boundary?.polygon;
  if (B?.length) c._bound = { type: 'polygon', points: B.map(([lat, lon]) => toLocal(game.origin, lat, lon)) };
  return game;
}

export function inForestOne(f, p) {
  const G = f.grid;
  if (!G || !p) return false;
  const k = Math.floor(p.x / G.cell) - G.x0, j = Math.floor(p.y / G.cell) - G.y0;
  return k >= 0 && j >= 0 && k < G.cols && j < G.rows && G.bits[j * G.cols + k] === 1;
}
export const inForest = (forests, p) => !!p && forests.some((f) => inForestOne(f, p));

// The whole forest of this game (memoised per seed and config): grid, the
// path network inside it, the trolls' routes and the Srdce lesa.
const memo = new WeakMap();
function world(state, game) {
  const c = cfg(game);
  const m = memo.get(game) ?? new Map(); memo.set(game, m);
  const roads = game.lab.roadSegs?.length ?? 0;
  const key = `${gameSeed(state, game)}|${roads}|${JSON.stringify({ ...c, _safe: 0, _keep: 0, _bound: 0, monsters: 0, keepOut: 0 })}`;
  if (m.has(key)) return m.get(key);
  if (m.size > 6) m.clear();
  const rnd = gameRng(state, game, 'forest');
  const pts = waypoints(game);
  const at = pts[Math.floor(rnd() * pts.length)] ?? { x: 0, y: 0 };
  const seed = Math.floor(rnd() * 1e6);
  const lobes = forestLobes(c, seed, at);
  const grid = forestBits(c, seed, lobes); // may swallow special zones (Jakub)
  const f = { x: at.x, y: at.y, r: c.radius ?? 85, i: 0, grid, lobes };
  const net = network(game, f);
  const W = { forest: f, net, routes: new Map(), heart: null };
  // Srdce lesa: a seeded node of the network, as far from the edge as we can
  if (net.nodes.length) {
    const r2 = gameRng(state, game, 'forestHeart');
    const deep = net.nodes.map((p) => [p, edgeGap(f, p)]).sort((a, b) => b[1] - a[1]);
    const top = deep.slice(0, Math.max(1, Math.ceil(deep.length / 3)));
    W.heart = top[Math.floor(r2() * top.length)][0];
  }
  m.set(key, W);
  return W;
}
// Metres from p to the nearest non-forest cell (searched on the grid, max 80 m)
function edgeGap(f, p) {
  const G = f.grid;
  for (let r = G.cell; r <= 80; r += G.cell)
    for (let a = 0; a < 16; a++) if (!inForestOne(f, { x: p.x + Math.cos(a * Math.PI / 8) * r, y: p.y + Math.sin(a * Math.PI / 8) * r })) return r;
  return 80;
}
// Walkable network inside the forest: OSM streets/paths whose both ends are
// in the forest (largest connected part). Without streets: the forest cells.
function network(game, f) {
  const adj = new Map(), P = new Map();
  const id = (x, y) => `${x},${y}`;
  const add = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); adj.get(a).add(b); };
  for (const s of game.lab.roadSegs ?? []) {
    const A = { x: s.ax, y: s.ay }, B = { x: s.bx, y: s.by };
    if (!inForestOne(f, A) || !inForestOne(f, B) || !inForestOne(f, { x: s.mx, y: s.my })) continue;
    const a = id(s.ax, s.ay), b = id(s.bx, s.by);
    if (a === b) continue;
    P.set(a, A); P.set(b, B); add(a, b); add(b, a);
  }
  let best = [];
  const seen = new Set();
  for (const k of [...adj.keys()].sort()) {
    if (seen.has(k)) continue;
    const comp = [], q = [k]; seen.add(k);
    while (q.length) { const x = q.pop(); comp.push(x); for (const y of adj.get(x)) if (!seen.has(y)) { seen.add(y); q.push(y); } }
    if (comp.length > best.length) best = comp;
  }
  if (best.length >= 4) return { adj, P, nodes: best.sort().map((k) => P.get(k)), keys: best.sort() };
  // Fallback: forest cells, 4 neighbours
  const G = f.grid; adj.clear(); P.clear();
  for (let j = 0; j < G.rows; j++) for (let k = 0; k < G.cols; k++) {
    if (!G.bits[j * G.cols + k]) continue;
    const a = id(k, j); P.set(a, { x: (G.x0 + k + 0.5) * G.cell, y: (G.y0 + j + 0.5) * G.cell });
    for (const [dk, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const kk = k + dk, jj = j + dj;
      if (kk >= 0 && jj >= 0 && kk < G.cols && jj < G.rows && G.bits[jj * G.cols + kk]) add(a, id(kk, jj));
    }
  }
  const keys = [...adj.keys()].sort();
  return { adj, P, nodes: keys.map((k) => P.get(k)), keys };
}
// Troll k's route: a seeded random walk on the network (no turning back
// unless it's a dead end), long enough for the whole game.
function trollRoute(state, game, W, k) {
  if (W.routes.has(k)) return W.routes.get(k);
  const { adj, P, keys } = W.net;
  if (!keys.length) { W.routes.set(k, [{ x: W.forest.x, y: W.forest.y }]); return W.routes.get(k); }
  const rnd = gameRng(state, game, `troll:${k}`);
  let cur = keys[Math.floor(rnd() * keys.length)], prev = null, len = 0;
  const need = (cfg(game).trollSpeed ?? 2.6) * 120 * 60; // two hours of running
  const r = [P.get(cur)];
  for (let i = 0; i < 20000 && len < need; i++) {
    const nb = [...(adj.get(cur) ?? [])].sort();
    if (!nb.length) break;
    const fwd = nb.length > 1 ? nb.filter((x) => x !== prev) : nb;
    const nx = fwd[Math.floor(rnd() * fwd.length)];
    len += dist(P.get(cur), P.get(nx)); prev = cur; cur = nx; r.push(P.get(cur));
  }
  W.routes.set(k, r);
  return r;
}

// Forests at a moment (one, standing still). Before the start (seed drawn): the same.
export function forestsAt(state, game, now) {
  const c = cfg(game);
  const g = gameMs(state, now) ?? (state.lab?.seed != null && state.lab?.startedAt == null ? 0 : null);
  if (!c || g == null) return { forests: [], inMs: null };
  return { forests: [world(state, game).forest], inMs: 0 };
}
export const forestNetwork = (state, game) => world(state, game).net;

// Trolls: one per forest.spawn entry ({ at: game minute, level }); they live
// until killed. Its type = forest.monsters entry with that level.
export function spawnList(game) {
  const c = cfg(game);
  return (c?.spawn ?? []).map((x, k) => ({ ...x, k, type: (c.monsters ?? []).find((m) => m.level === x.level) ?? c.monsters?.[0] })).filter((x) => x.type);
}
export function monstersAt(state, game, now) {
  const g = gameMs(state, now), c = cfg(game);
  if (g == null || !c) return [];
  const W = world(state, game);
  const gone = [...(state.lab?.forest?.killed ?? []), ...(state.lab?.forest?.fled ?? [])];
  const out = [];
  for (const sp of spawnList(game)) {
    const born = sp.at * 60000;
    if (g < born || gone.includes(sp.k)) continue;
    const p = along(trollRoute(state, game, W, sp.k), (g - born) / 1000 * (c.trollSpeed ?? 2.6));
    out.push({ k: sp.k, type: sp.type, born, x: p.x, y: p.y });
  }
  return out;
}
export function nextMonster(state, game, now) {
  const g = gameMs(state, now) ?? 0;
  const sp = spawnList(game).find((x) => x.at * 60000 > g);
  return sp ? { inMs: sp.at * 60000 - g, type: sp.type } : null;
}
export const heartSpot = (state, game) => (cfg(game) ? world(state, game).heart : null);

// Sword: how many fights it lasts (Meč 1, Runový meč 2) and how many it has had
const sharpUses = (state, game) => effect(state, game, 'sharpUses') ?? 0;
const isSharp = (state, game) => sharpUses(state, game) > (state.lab?.forest?.used ?? 0);
const inChapel = (state, game) => safeZones(state, game).some((z) => state.zones?.[z]?.inside);
const inForgeZone = (state, game) => (state.lab?.enabled?.zonetypes && zoneOfType(state, game, 'forge').length ? insideType(state, game, 'forge') : !!state.lab?.inForge);

// Lab tick: Kovárna sharpens, Oltář revives, Srdce lesa, fights.
export function tickForest(state, game, t) {
  const c = cfg(game), p = state.position;
  if (!c || !p) return state;
  let F = state.lab.forest ?? { killed: [] };
  if ((F.used ?? 0) > 0 && inForgeZone(state, game)) {
    F = { ...F, used: 0 };
    state = addPoints({ ...state, lab: { ...state.lab, forest: F } }, 'item', 0, '⚒ Kovárna ti naostřila meč', t);
  }
  if (state.lab.dead != null) {
    if (!inChapel(state, game)) return state;
    return addPoints({ ...state, lab: { ...state.lab, dead: null, deadBy: null } }, 'forest', 0, '🕯 Ožil jsi u Oltáře', t);
  }
  // Srdce lesa: once, when you get to it
  const H = heartSpot(state, game);
  if (H && F.heart == null && dist(H, p) <= (c.killRadius ?? 10)) {
    const h = c.heart ?? {};
    state = { ...state, lab: { ...state.lab, forest: { ...F, heart: t } } };
    state = addPoints(state, 'forest', h.points ?? 100, `${h.icon ?? '💚'} Našel jsi ${h.name ?? 'Srdce lesa'}!`, t);
    F = state.lab.forest;
  }
  const near = monstersAt(state, game, t).filter((m) => dist(m, p) <= (c.killRadius ?? 10)).sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (!near || inChapel(state, game)) return state; // Oltář: safe
  const nm = `${near.type.icon ?? ''} ${near.type.name}`.trim();
  if (isSharp(state, game)) {
    let s = { ...state, lab: { ...state.lab, forest: { ...F, used: (F.used ?? 0) + 1, killed: [...(F.killed ?? []), near.k] } } };
    s = addPoints(s, 'forest', near.type.points ?? 0, `⚔ Poražen: ${nm}`, t); // points come from the trophy
    if (near.type.loot && itemDef(game, near.type.loot)) s = giveItem(s, game, near.type.loot, t, near.type.name);
    if (effect(state, game, 'trollLoot')) s = giveRandom(s, game, 'base', `trollLoot:${near.k}`, t, 'Lovecký nůž', true);
    return s;
  }
  const am = (state.lab.items ?? []).findIndex((x) => itemDef(game, x.id)?.savesOnce);
  if (am >= 0) {
    const s = { ...state, lab: { ...state.lab, items: state.lab.items.filter((_, j) => j !== am), forest: { ...F, fled: [...(F.fled ?? []), near.k] } } };
    return addPoints(s, 'forest', 0, `📿 Amulet tě zachránil a rozpadl se – ${nm} utekl`, t);
  }
  const s = { ...state, lab: { ...state.lab, dead: t, deadBy: nm, crafting: null, baking: null, forest: { ...F, deaths: (F.deaths ?? 0) + 1 } } };
  return addPoints(s, 'forest', 0, `💀 Zabil tě ${nm} – dojdi k Oltáři`, t);
}

export function forestView(state, game, now) {
  const c = cfg(game);
  if (!c) return null;
  const { forests } = forestsAt(state, game, now);
  const p = state.position, inside = inForest(forests, p);
  const monsters = monstersAt(state, game, now);
  const F = state.lab?.forest ?? {};
  const heard = p ? monsters.filter((m) => dist(m, p) <= (c.hearRadius ?? 40)).sort((a, b) => dist(a, p) - dist(b, p))[0] : null;
  const seeTrolls = inside || !!effect(state, game, 'seeTrolls'); // Dalekohled
  const H = heartSpot(state, game);
  return {
    forests, inside, cell: c.cell ?? 8,
    monsters: seeTrolls ? monsters.map((m) => ({ x: m.x, y: m.y, icon: m.type.icon, name: m.type.name, level: m.type.level, k: m.k })) : [],
    heart: inside && H && F.heart == null ? { x: H.x, y: H.y, icon: c.heart?.icon ?? '💚' } : null,
    // Everything inside, for the admin mode (🎛 open: Jakub sees into the forest)
    adminMonsters: monsters.map((m) => ({ x: m.x, y: m.y, icon: m.type.icon, name: m.type.name, level: m.type.level, k: m.k })),
    adminHeart: H && F.heart == null ? { x: H.x, y: H.y, icon: c.heart?.icon ?? '💚' } : null,
    heartFound: F.heart != null,
    // Knihovna's old map: a circle around the Srdce lesa (seen from outside too)
    heartArea: H && F.heart == null && state.lab?.heartHint != null ? (() => {
      const r = gameRng(state, game, 'heartArea'), a = r() * 2 * Math.PI, d = r() * 25;
      return { x: H.x + Math.cos(a) * d, y: H.y + Math.sin(a) * d, r: 45 };
    })() : null,
    heard: heard && { k: heard.k, name: heard.type.name, icon: heard.type.icon, d: Math.round(dist(heard, p)) },
    seeClues: inside || !!effect(state, game, 'seeForestClues'), // Lupa
    next: nextMonster(state, game, now),
    dead: state.lab?.dead != null ? { by: state.lab.deadBy } : null,
    sword: { has: sharpUses(state, game) > 0, sharp: isSharp(state, game), left: Math.max(0, sharpUses(state, game) - (F.used ?? 0)) },
    dull: sharpUses(state, game) > 0 && !isSharp(state, game),
    killed: (F.killed ?? []).length, deaths: F.deaths ?? 0, alive: monsters.length,
  };
}
