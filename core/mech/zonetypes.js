// Typy zón (zone types): at the start some zones get a type from the game
// seed (same key = same layout on every phone, no rotation during the game).
// The forge stays its own fixed polygon (inventory.js).
//
// lab.json "zoneTypes": { "types": [{ id, name, icon, text, minCells?, safe? }],
//                         "zones": [] (which zones may get a type; empty = all),
//                         "libraryCooldownMin": 5, "tradeGive": 2 }
//   library   Knihovna: once per visit learn one recipe you don't know yet;
//             after you leave, the next one only after libraryCooldownMin.
//   power     Svatyně: once per game repairs the current outage from afar;
//             inside, items with a battery charge up (empty → full in powerChargeMin).
//   market    Tržiště: swap `tradeGive` base items for one base item you pick;
//             buy Mouka for one base item or part, sell Chléb for breadPrice points.
//   bakery    Pekárna: bake Mouka into Chléb (bakeSec, stay inside).
//   chapel    Oltář: just a safe place: never contaminated, no outage.
// minCells: only zones with at least this many paint cells (8×8 m) get it.
import { gameRng, gameSeed, addPoints } from '../lab.js';
import { dist, toLocal } from '../geo.js';
import { itemDef, giveItem, recipeKnownIdx, backpack } from './inventory.js';
import { droughtNow, breadMult, trophyMult } from './events.js';

const cfg = (game) => game.lab?.zoneTypes;
const on = (state) => !!state.lab?.enabled?.zonetypes;

// Layout of one game (memoised per seed): which zone gets which type and
// which zones sit this game out (shown only as a clue at their point).
// Types are spread over the map: each next type goes to a zone far from
// the ones already picked (a random one among the 3 farthest), so the special
// places are never all in one corner, but still differ between games.
const memo = new WeakMap();
const zpt = (game, z) => (z.point ? toLocal(game.origin, z.point[0], z.point[1]) : centre(z.shape));
export function zoneLayout(state, game) {
  const c = cfg(game);
  const m = memo.get(game) ?? new Map(); memo.set(game, m);
  const key = `${gameSeed(state, game)}|${on(state)}|${!!state.lab?.enabled?.zoneclues}`;
  if (!m.has(key)) {
    const rnd = gameRng(state, game, 'zoneTypes');
    let pool = (c?.zones?.length ? c.zones : game.zones.map((z) => z.id)).filter((id) => game.zones.some((z) => z.id === id));
    const P = Object.fromEntries(game.zones.map((z) => [z.id, zpt(game, z)]));
    const types = {}, chosen = [];
    if (on(state)) for (const t of c?.types ?? []) {
      if (!pool.length) break;
      // Random, but at least zoneTypes.minDist (m) from the special zones
      // already placed, so there is something between them. If no zone is
      // that far, the farthest one.
      const gap = (a) => (chosen.length ? Math.min(...chosen.map((q) => dist(P[a], P[q]))) : Infinity);
      const ok = pool.filter((a) => gap(a) >= (c.minDist ?? 100));
      const id = ok.length ? ok[Math.floor(rnd() * ok.length)] : [...pool].sort((a, b) => gap(b) - gap(a))[0];
      types[id] = t; chosen.push(id); pool = pool.filter((x) => x !== id);
    }
    // Zones that are only a clue this game (lab.zoneClues: how many)
    const inactive = [];
    const n = state.lab?.enabled?.zoneclues ? game.lab?.zoneClues ?? 0 : 0;
    const rest = game.zones.map((z) => z.id).filter((id) => !types[id] && game.zones.find((z) => z.id === id).point);
    const r2 = gameRng(state, game, 'zoneClues');
    while (inactive.length < Math.min(n, rest.length)) { const id = rest[Math.floor(r2() * rest.length)]; if (!inactive.includes(id)) inactive.push(id); }
    m.set(key, { types, inactive });
  }
  return m.get(key);
}
export const zoneTypeMap = (state, game) => zoneLayout(state, game).types;
export const inactiveZones = (state, game) => zoneLayout(state, game).inactive;
export const isZoneActive = (state, game, id) => !zoneLayout(state, game).inactive.includes(id);
export const zoneOfType = (state, game, typeId) => Object.entries(zoneTypeMap(state, game)).filter(([, t]) => t.id === typeId).map(([z]) => z);
export const insideType = (state, game, typeId) => zoneOfType(state, game, typeId).some((z) => state.zones?.[z]?.inside);
// Zones events should avoid (Oltář is safe)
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
// LES: while you are in the Knihovna, every libraryCooldownMin it reveals one
// more special zone (seeded pick), at most libraryFinds times per game. A
// revealed zone shows on the map even through the fog and the forest.
export function libraryFind(state, game, t) {
  if (!on(state) || !insideType(state, game, 'library')) return state;
  const found = state.lab.mapZones ?? [], max = cfg(game).libraryFinds ?? 3;
  if (found.length >= max || (state.lab.libraryNext ?? 0) > t) return state;
  const left = Object.entries(zoneTypeMap(state, game)).filter(([z, T]) => T.id !== 'library' && !found.includes(z) && isZoneActive(state, game, z)).map(([z]) => z).sort();
  if (!left.length) return state;
  const z = left[Math.floor(gameRng(state, game, `library:${found.length}`)() * left.length)];
  const T = zoneTypeMap(state, game)[z];
  const s = { ...state, lab: { ...state.lab, mapZones: [...found, z], libraryNext: t + (cfg(game).libraryCooldownMin ?? 5) * 60000 } };
  return addPoints(s, 'item', 0, `📚 Kus mapy: ${T.icon ?? ''} ${T.name} (${found.length + 1}/${max})`, t);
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

// --- Oltář: skrýš --------------------------------------------------------
// One item can be left in the Oltář (state.lab.bank) and taken back later,
// only while you're inside a Oltář. It doesn't count in the backpack.
export function reduceBank(state, game, { index, t }) {
  if (!on(state) || !insideType(state, game, 'chapel')) return state;
  const items = state.lab.items ?? [], bank = state.lab.bank ?? null;
  if (index == null) { // take it back
    if (!bank || items.length >= backpack(game, state, t)) return state; // full backpack: keep it hidden
    const d = itemDef(game, bank.id);
    const s = { ...state, lab: { ...state.lab, bank: null, items: [...items, bank] } }; // same piece, same charge
    return addPoints(s, 'item', 0, `🕯 Vzato ze skrýše: ${d?.icon ?? ''} ${d?.name ?? bank.id}`, t);
  }
  const it = items[index];
  if (!it || bank || state.lab.crafting) return state;
  const d = itemDef(game, it.id);
  const s = { ...state, lab: { ...state.lab, items: items.filter((_, j) => j !== index), bank: it } };
  return addPoints(s, 'item', 0, `🕯 Uloženo do skrýše: ${d?.icon ?? ''} ${d?.name ?? it.id}`, t);
}

// --- Tržiště -------------------------------------------------------------
// Give `tradeGive` base items (indexes into state.lab.items), get one base item.
export function reduceTrade(state, game, { give = [], get, t }) {
  const n = cfg(game)?.tradeGive ?? 2;
  const items = state.lab.items ?? [];
  const base = (id) => (itemDef(game, id)?.kind ?? 'base') === 'base' && !!itemDef(game, id);
  const idx = [...new Set(give)];
  if (!on(state) || !insideType(state, game, 'market') || idx.length !== n || !base(get) || droughtNow(state, game, t)) return state;
  if (!idx.every((i) => items[i] && base(items[i].id))) return state;
  const s = { ...state, lab: { ...state.lab, items: items.filter((_, i) => !idx.includes(i)) } };
  return giveItem(s, game, get, t, 'tržiště');
}

// Mouka and Chléb (market + bakery)
const FLOUR = 'flour', BREAD = 'bread';
// Mouka costs one base item (index into state.lab.items).
export function reduceBuy(state, game, { give, t }) {
  const items = state.lab.items ?? [], pay = items[give];
  if (!on(state) || !insideType(state, game, 'market') || !itemDef(game, FLOUR) || droughtNow(state, game, t)) return state;
  if (!pay || !['base', 'part'].includes(itemDef(game, pay.id)?.kind ?? 'base')) return state; // a base item or a part
  const s = { ...state, lab: { ...state.lab, items: items.filter((_, j) => j !== give) } };
  return giveItem(s, game, FLOUR, t, `za ${itemDef(game, pay.id).name}`);
}
// Bread price grows with the distance Tržiště ↔ Pekárna (centre to centre):
// breadPer100m points per 100 m, at least breadMin. Without breadPer100m the
// fixed breadPrice is used.
const centre = (shape) => shape.type === 'circle' ? shape.center
  : (() => { const p = shape.points ?? []; return { x: p.reduce((a, q) => a + q.x, 0) / (p.length || 1), y: p.reduce((a, q) => a + q.y, 0) / (p.length || 1) }; })();
// Line Tržiště → Pekárna (zone centres), shown on the map before the start
export function breadLine(state, game) {
  const m = zoneOfType(state, game, 'market')[0], b = zoneOfType(state, game, 'bakery')[0];
  const zm = game.zones.find((z) => z.id === m), zb = game.zones.find((z) => z.id === b);
  return zm && zb ? { a: centre(zm.shape), b: centre(zb.shape) } : null;
}
export function breadDistance(state, game) {
  const L = breadLine(state, game);
  return L ? dist(L.a, L.b) : null;
}
// Trophy price on the Tržiště (Lovecký den: more)
export const sellPrice = (state, game, id, t) => Math.round((itemDef(game, id)?.sell ?? 0) * trophyMult(state, game, t ?? state.lab?.lastTick));
export function breadPrice(state, game, t) {
  const c = cfg(game) ?? {}, d = breadDistance(state, game);
  const base = !c.breadPer100m || d == null ? c.breadPrice ?? 30 : Math.max(c.breadMin ?? 10, Math.round(d / 100 * c.breadPer100m));
  return base * breadMult(state, game, t ?? state.lab?.lastTick); // Sucho: more
}
export function reduceSell(state, game, { t, index, id }) {
  const items = state.lab.items ?? [];
  // by slot (Inventář: tap/drag) or by id; bread or a trophy (Les) with a `sell` price
  const sellable = (x) => x && (x.id === BREAD || itemDef(game, x.id)?.sell > 0);
  const i = index != null ? (sellable(items[index]) ? index : -1) : items.findIndex((x) => x.id === (id ?? BREAD));
  if (!on(state) || !insideType(state, game, 'market') || i < 0 || !sellable(items[i])) return state;
  id = items[i].id;
  const d = itemDef(game, id);
  const s = { ...state, lab: { ...state.lab, items: items.filter((_, j) => j !== i) } };
  if (id !== BREAD) return addPoints(s, 'market', sellPrice(state, game, id, t), `🏪 Prodáno: ${d.icon ?? ''} ${d.name}`, t); // trophies (Les)
  return addPoints(s, 'market', breadPrice(state, game, t), '🏪 Prodán chléb', t);
}
export function reduceBake(state, game) {
  if (!on(state) || !insideType(state, game, 'bakery') || state.lab.baking || !(state.lab.items ?? []).some((x) => x.id === FLOUR)) return state;
  return { ...state, lab: { ...state.lab, baking: { ms: 0 } } };
}

// Lab tick: baking goes on while you're in the bakery; the Svatyně charges
// batteries after powerChargeMin minutes inside (starts again on leaving).
export function tickZoneTypes(state, game, t, dt) {
  if (!on(state)) return state;
  let lab = state.lab;
  if (lab.baking) {
    const items = lab.items ?? [], i = items.findIndex((x) => x.id === FLOUR);
    if (i < 0) lab = { ...lab, baking: null };
    else {
      const ms = lab.baking.ms + (insideType(state, game, 'bakery') ? dt : 0);
      if (ms < (cfg(game).bakeSec ?? 60) * 1000) lab = { ...lab, baking: { ...lab.baking, ms } };
      else {
        // one button bakes all the flour: the next one starts right away (a queue)
        const nItems = items.map((x, j) => (j === i ? { id: BREAD, t } : x));
        const more = nItems.some((x) => x.id === FLOUR);
        lab = { ...lab, baking: more ? { ms: 0, done: (lab.baking.done ?? 0) + 1 } : null, items: nItems };
        lab = addPoints({ ...state, lab }, 'item', 0, '🍞 Upečen chléb', t).lab;
      }
    }
  }
  const inPower = insideType(state, game, 'power');
  const need = (cfg(game).powerChargeMin ?? 3) * 60000;
  const items = lab.items ?? [];
  // Svatyně: items with a battery charge up bit by bit (empty → full in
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
    for (const n of full) lab = addPoints({ ...state, lab }, 'item', 0, `✨ Nabito v Svatyni: ${n}`, t).lab;
  }
  return lab === state.lab ? state : { ...state, lab };
}

export function zoneTypesView(state, game, now) {
  const map = zoneTypeMap(state, game);
  const L = state.lab?.library ?? {};
  const here = Object.entries(map).filter(([z]) => state.zones?.[z]?.inside).map(([z, t]) => ({ zone: z, ...t }));
  return {
    byZone: Object.fromEntries(Object.entries(map).map(([z, t]) => [z, { id: t.id, name: t.name, icon: t.icon, text: t.text, color: t.color }])),
    here,
    library: { inside: !!L.inside, learned: !!L.learned, readyInMs: Math.max(0, (L.readyAt ?? 0) - now), canLearn: false }, revealed: state.lab?.mapZones ?? [], libraryLeft: Math.max(0, (cfg(game).libraryFinds ?? 3) - (state.lab?.mapZones ?? []).length), libraryNextMs: Math.max(0, (state.lab?.libraryNext ?? 0) - now),
    market: insideType(state, game, 'market') ? { give: cfg(game).tradeGive ?? 2, breadPrice: breadPrice(state, game, now), dist: Math.round(breadDistance(state, game) ?? 0), drought: droughtNow(state, game, now), trophyMult: trophyMult(state, game, now) } : null,
    breadLine: breadLine(state, game), breadBase: breadPrice(state, game, 0),
    breadPrice: breadPrice(state, game, now), // the Pekárna shows it all the time
    chapel: { inside: insideType(state, game, 'chapel'), bank: state.lab?.bank ? { ...itemDef(game, state.lab.bank.id), charge: state.lab.bank.charge } : null },
    bakery: insideType(state, game, 'bakery') || state.lab?.baking ? { inside: insideType(state, game, 'bakery'), bakeSec: cfg(game).bakeSec ?? 60,
      progress: state.lab?.baking ? Math.min(1, state.lab.baking.ms / ((cfg(game).bakeSec ?? 60) * 1000)) : null, done: state.lab?.baking?.done ?? 0 } : null,
    power: { used: !!state.lab?.powerUsed, charging: insideType(state, game, 'power') && (state.lab?.items ?? []).some((x) => itemDef(game, x.id)?.battery && x.charge < itemDef(game, x.id).battery * 60000) },
  };
}
