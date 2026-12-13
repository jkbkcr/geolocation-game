// Typy zón (zone types): at the start some zones get a type from the game
// seed (same key = same layout on every phone, no rotation during the game).
// The forge stays its own fixed polygon (inventory.js).
//
// lab.json "zoneTypes": { "types": [{ id, name, icon, text, minCells?, safe? }],
//                         "zones": [] (which zones may get a type; empty = all),
//                         "libraryCooldownMin": 5, "tradeGive": 2 }
//   library   Knihovna: once per visit learn one recipe you don't know yet;
//             after you leave, the next one only after libraryCooldownMin.
//   power     Rozvodna: once per game repairs the current outage from afar;
//             inside, items with a battery charge up (empty → full in powerChargeMin).
//   market    Tržiště: swap `tradeGive` base items for one base item you pick;
//             buy Mouka for one base item or part, sell Chléb for breadPrice points.
//   bakery    Pekárna: bake Mouka into Chléb (bakeSec, stay inside).
//   chapel    Kaple: just a safe place: never contaminated, no outage.
// minCells: only zones with at least this many paint cells (8×8 m) get it.
import { gameRng, gameSeed, addPoints } from '../lab.js';
import { dist } from '../geo.js';
import { itemDef, giveItem, recipeKnownIdx } from './inventory.js';

const cfg = (game) => game.lab?.zoneTypes;
const on = (state) => !!state.lab?.enabled?.zonetypes;

// zone id -> type (memoised per seed)
const memo = new WeakMap();
export function zoneTypeMap(state, game) {
  const c = cfg(game);
  if (!c?.types?.length || !on(state)) return {};
  const m = memo.get(game) ?? new Map(); memo.set(game, m);
  const key = gameSeed(state, game);
  if (!m.has(key)) {
    const rnd = gameRng(state, game, 'zoneTypes');
    const size = (id) => game.lab?.paintCells?.[id]?.length ?? 99;
    let pool = (c.zones?.length ? c.zones : game.zones.map((z) => z.id)).filter((id) => game.zones.some((z) => z.id === id));
    const out = {};
    // Types with a size limit first, so they still find a big enough zone
    for (const t of [...c.types].sort((a, b) => (b.minCells ?? 0) - (a.minCells ?? 0))) {
      const fit = pool.filter((id) => size(id) >= (t.minCells ?? 0));
      const from = fit.length ? fit : pool;
      if (!from.length) break;
      const id = from[Math.floor(rnd() * from.length)];
      out[id] = t; pool = pool.filter((x) => x !== id);
    }
    m.set(key, out);
  }
  return m.get(key);
}
export const zoneOfType = (state, game, typeId) => Object.entries(zoneTypeMap(state, game)).filter(([, t]) => t.id === typeId).map(([z]) => z);
export const insideType = (state, game, typeId) => zoneOfType(state, game, typeId).some((z) => state.zones?.[z]?.inside);
// Zones events should avoid (Kaple is safe)
export const safeZones = (state, game) => Object.entries(zoneTypeMap(state, game)).filter(([, t]) => t.safe).map(([z]) => z);

// --- Knihovna ------------------------------------------------------------
// state.lab.library = { inside, learned (this visit), readyAt }
export function libraryFence(state, game, t) {
  if (!on(state)) return state;
  const L = state.lab.library ?? {};
  const inside = insideType(state, game, 'library');
  if (inside === !!L.inside) return state;
  const cd = (cfg(game).libraryCooldownMin ?? 5) * 60000;
  // Leaving after learning starts the cooldown
  const next = inside ? { ...L, inside, learned: false } : { ...L, inside, readyAt: L.learned ? t + cd : L.readyAt };
  return { ...state, lab: { ...state.lab, library: next } };
}
export function canLearn(state, game, t) {
  const L = state.lab?.library ?? {};
  return on(state) && !!L.inside && !L.learned && (L.readyAt ?? 0) <= t;
}
export function reduceLearn(state, game, { recipe, t }) {
  const r = game.lab?.forge?.recipes?.[recipe];
  if (!r || !canLearn(state, game, t) || recipeKnownIdx(state, game, recipe)) return state;
  const s = { ...state, lab: { ...state.lab, known: [...(state.lab.known ?? []), recipe], library: { ...state.lab.library, learned: true } } };
  const d = itemDef(game, r.makes);
  return addPoints(s, 'item', 0, `📚 Nový recept: ${d?.icon ?? ''} ${d?.name ?? r.makes}`, t);
}

// --- Tržiště -------------------------------------------------------------
// Give `tradeGive` base items (indexes into state.lab.items), get one base item.
export function reduceTrade(state, game, { give = [], get, t }) {
  const n = cfg(game)?.tradeGive ?? 2;
  const items = state.lab.items ?? [];
  const base = (id) => (itemDef(game, id)?.kind ?? 'base') === 'base' && !!itemDef(game, id);
  const idx = [...new Set(give)];
  if (!on(state) || !insideType(state, game, 'market') || idx.length !== n || !base(get)) return state;
  if (!idx.every((i) => items[i] && base(items[i].id))) return state;
  const s = { ...state, lab: { ...state.lab, items: items.filter((_, i) => !idx.includes(i)) } };
  return giveItem(s, game, get, t, 'tržiště');
}

// Mouka and Chléb (market + bakery)
const FLOUR = 'flour', BREAD = 'bread';
// Mouka costs one base item (index into state.lab.items).
export function reduceBuy(state, game, { give, t }) {
  const items = state.lab.items ?? [], pay = items[give];
  if (!on(state) || !insideType(state, game, 'market') || !itemDef(game, FLOUR)) return state;
  if (!pay || !['base', 'part'].includes(itemDef(game, pay.id)?.kind ?? 'base')) return state; // a base item or a part
  const s = { ...state, lab: { ...state.lab, items: items.filter((_, j) => j !== give) } };
  return giveItem(s, game, FLOUR, t, `za ${itemDef(game, pay.id).name}`);
}
// Bread price grows with the distance Tržiště ↔ Pekárna (centre to centre):
// breadPer100m points per 100 m, at least breadMin. Without breadPer100m the
// fixed breadPrice is used.
const centre = (shape) => shape.type === 'circle' ? shape.center
  : (() => { const p = shape.points ?? []; return { x: p.reduce((a, q) => a + q.x, 0) / (p.length || 1), y: p.reduce((a, q) => a + q.y, 0) / (p.length || 1) }; })();
export function breadDistance(state, game) {
  const m = zoneOfType(state, game, 'market')[0], b = zoneOfType(state, game, 'bakery')[0];
  const zm = game.zones.find((z) => z.id === m), zb = game.zones.find((z) => z.id === b);
  return zm && zb ? dist(centre(zm.shape), centre(zb.shape)) : null;
}
export function breadPrice(state, game) {
  const c = cfg(game) ?? {}, d = breadDistance(state, game);
  if (!c.breadPer100m || d == null) return c.breadPrice ?? 30;
  return Math.max(c.breadMin ?? 10, Math.round(d / 100 * c.breadPer100m));
}
export function reduceSell(state, game, { t }) {
  const items = state.lab.items ?? [], i = items.findIndex((x) => x.id === BREAD);
  if (!on(state) || !insideType(state, game, 'market') || i < 0) return state;
  const s = { ...state, lab: { ...state.lab, items: items.filter((_, j) => j !== i) } };
  return addPoints(s, 'market', breadPrice(state, game), '🏪 Prodán chléb', t);
}
export function reduceBake(state, game) {
  if (!on(state) || !insideType(state, game, 'bakery') || state.lab.baking || !(state.lab.items ?? []).some((x) => x.id === FLOUR)) return state;
  return { ...state, lab: { ...state.lab, baking: { ms: 0 } } };
}

// Lab tick: baking goes on while you're in the bakery; the Rozvodna charges
// batteries after powerChargeMin minutes inside (starts again on leaving).
export function tickZoneTypes(state, game, t, dt) {
  if (!on(state)) return state;
  let lab = state.lab;
  if (lab.baking) {
    const items = lab.items ?? [], i = items.findIndex((x) => x.id === FLOUR);
    if (i < 0) lab = { ...lab, baking: null };
    else {
      const ms = lab.baking.ms + (insideType(state, game, 'bakery') ? dt : 0);
      if (ms < (cfg(game).bakeSec ?? 60) * 1000) lab = { ...lab, baking: { ms } };
      else {
        lab = { ...lab, baking: null, items: items.map((x, j) => (j === i ? { id: BREAD, t } : x)) };
        lab = addPoints({ ...state, lab }, 'item', 0, '🍞 Upečen chléb', t).lab;
      }
    }
  }
  const inPower = insideType(state, game, 'power');
  const need = (cfg(game).powerChargeMin ?? 3) * 60000;
  const items = lab.items ?? [];
  // Rozvodna: items with a battery charge up bit by bit (empty → full in
  // powerChargeMin) and don't drain meanwhile. The only way to recharge.
  if (inPower && items.some((x) => itemDef(game, x.id)?.battery && x.charge < itemDef(game, x.id).battery * 60000)) {
    const full = [];
    lab = { ...lab, items: items.map((x) => {
      const d = itemDef(game, x.id), max = (d?.battery ?? 0) * 60000;
      if (!max || x.charge >= max) return x;
      const charge = Math.min(max, (x.charge ?? 0) + dt + dt * max / need); // + dt undoes this tick's drain
      if (charge >= max) full.push(`${d.icon ?? ''} ${d.name}`.trim());
      return { ...x, charge };
    }) };
    for (const n of full) lab = addPoints({ ...state, lab }, 'item', 0, `⚡ Nabito v Rozvodně: ${n}`, t).lab;
  }
  return lab === state.lab ? state : { ...state, lab };
}

export function zoneTypesView(state, game, now) {
  const map = zoneTypeMap(state, game);
  const L = state.lab?.library ?? {};
  const here = Object.entries(map).filter(([z]) => state.zones?.[z]?.inside).map(([z, t]) => ({ zone: z, ...t }));
  return {
    byZone: Object.fromEntries(Object.entries(map).map(([z, t]) => [z, { id: t.id, name: t.name, icon: t.icon, text: t.text }])),
    here,
    library: { inside: !!L.inside, learned: !!L.learned, readyInMs: Math.max(0, (L.readyAt ?? 0) - now), canLearn: canLearn(state, game, now) },
    market: insideType(state, game, 'market') ? { give: cfg(game).tradeGive ?? 2, breadPrice: breadPrice(state, game), dist: Math.round(breadDistance(state, game) ?? 0) } : null,
    bakery: insideType(state, game, 'bakery') || state.lab?.baking ? { inside: insideType(state, game, 'bakery'), bakeSec: cfg(game).bakeSec ?? 60,
      progress: state.lab?.baking ? Math.min(1, state.lab.baking.ms / ((cfg(game).bakeSec ?? 60) * 1000)) : null } : null,
    power: { used: !!state.lab?.powerUsed, charging: insideType(state, game, 'power') && (state.lab?.items ?? []).some((x) => itemDef(game, x.id)?.battery && x.charge < itemDef(game, x.id).battery * 60000) },
  };
}
