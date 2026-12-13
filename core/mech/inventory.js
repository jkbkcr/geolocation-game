// Inventář (inventory) and Kovárna (forge).
//
// lab.json "items": [{ id, name, icon, kind: base|part|crafted, text,
//                      codes: [hash], ...effects }]
//   Getting items: its code (= its name, diacritics ignored), a caught
//   beacon (random "base" item) or a fixed outage (random "part").
//   Effects (only while the item is in the inventory):
//     zoneRate: 2       time in zones pays ×2 (the best item counts)
//     compass: true     arrow to the nearest beacon
//     detector: true    shows where the beacon moves next
//     noContamination   contaminated zones cost nothing
//     darkWorks         dark zones still pay and their clues can be explored
//     outageFix: 0.5    outage repair takes half the time
//     outageExtraMin: 2 two more minutes to reach an outage
//     fogRadius: 130    see further in the fog (m)
//     beaconReach: 10   the beacon counts you this many m past its edge
//     paintBrush: 25    paint radius (m)
//     paintRate: 2      newly painted squares count ×2
//     forecast: 2       outage and contamination are announced 2 min ahead
//     contamPays: 2     a contaminated zone pays ×2 (needs noContamination too)
//     battery: 20       works for 20 minutes of game time, then needs a new
//                       Baterie (lab:recharge uses one up)
// lab.json "backpack": 5  at most this many items at once (lab:drop frees one)
// lab.json "forge": { name, polygon, craftSec, recipes: [{ makes, needs: [ids], clue? }] }
//   Standing in the forge you can craft: the ingredients are used up.
//   A recipe with `clue` (a clue point id) is known only after that clue was
//   explored; recipes without one are known from the start.
import { signedDistance, toLocal } from '../geo.js';
import { hashCode, addPoints, gameRng } from '../lab.js';

const on = (state) => !!state.lab?.enabled?.inventory;
const catalog = (game) => game.lab?.items ?? [];
export const itemDef = (game, id) => catalog(game).find((it) => it.id === id);

export const itemForCode = (game, code) => {
  const h = hashCode(code);
  return catalog(game).find((it) => (it.codes ?? []).includes(h)) ?? null;
};

export const backpack = (game) => game.lab?.backpack ?? Infinity;

export function giveItem(state, game, id, t, why) {
  const it = itemDef(game, id);
  if (!it) return state;
  const label = `${it.icon ?? ''} ${it.name}`.trim();
  if ((state.lab.items ?? []).length >= backpack(game)) return addPoints(state, 'item', 0, `🎒 Batoh je plný – ${label}${why ? ` (${why})` : ''} propadl`, t);
  const got = { ...(state.lab.got ?? {}), [id]: (state.lab.got?.[id] ?? 0) + 1 }; // ever received (crafting uses items up)
  const rec = it.battery ? { id, t, charge: it.battery * 60000 } : { id, t };
  const s = { ...state, lab: { ...state.lab, items: [...(state.lab.items ?? []), rec], got } };
  return addPoints(s, 'item', 0, `${it.icon ?? ''} ${it.name}${why ? ` (${why})` : ''}`.trim(), t);
}

// Item codes work any number of times: each entry adds one more piece
// (for testing and for judges handing out items).
export function reduceItemCode(state, game, it, t) {
  return giveItem(state, game, it.id, t, 'kód');
}

// A random item of one kind (seeded). Prefers items the recipes still need:
// an item used in two recipes (Drát, Baterie) is preferred until you got 2.
export function giveRandom(state, game, kind, key, t, why) {
  if (!on(state)) return state;
  const pool = catalog(game).filter((it) => (it.kind ?? 'base') === kind);
  if (!pool.length) return state;
  const need = {};
  for (const r of game.lab?.forge?.recipes ?? []) for (const id of r.needs) need[id] = (need[id] ?? 0) + 1;
  const got = state.lab.got ?? {};
  const wanted = pool.filter((it) => (got[it.id] ?? 0) < Math.max(1, need[it.id] ?? 0));
  const from = wanted.length ? wanted : pool;
  const it = from[Math.floor(gameRng(state, game, key)() * from.length)];
  return giveItem(state, game, it.id, t, why);
}

const owned = (state, game) => (state.lab?.items ?? []).map((x, i) => ({ ...itemDef(game, x.id), at: x.t, i, charge: x.charge })).filter((x) => x.id);
// An item with a battery works only while it has charge left.
const works = (it) => !it.battery || (it.charge ?? 0) > 0;

// Strongest value of an effect among the items you have (0/false = none).
export function effect(state, game, name) {
  if (!on(state)) return null;
  let best = null;
  for (const it of owned(state, game).filter(works)) {
    const v = it[name];
    if (v == null || v === false) continue;
    if (best == null || (typeof v === 'number' && (name === 'outageFix' ? v < best : v > best))) best = v;
  }
  return best;
}
export const zoneRate = (state, game) => effect(state, game, 'zoneRate') ?? 1;

// --- Forge -------------------------------------------------------------
export function attachForge(game) {
  const f = game.lab?.forge;
  if (!f?.polygon?.length) return game;
  f.shape = { type: 'polygon', points: f.polygon.map(([lat, lon]) => toLocal(game.origin, lat, lon)) };
  return game;
}

// After each fix: am I in the forge? (5 m slack on the way out against GPS wobble)
export function forgeFence(state, game) {
  const f = game.lab?.forge;
  if (!f?.shape || !state.position) return state;
  const d = signedDistance(state.position, f.shape);
  const was = !!state.lab.inForge;
  const now = was ? d <= 5 : d <= 0;
  return now === was ? state : { ...state, lab: { ...state.lab, inForge: now } };
}

// Lab tick: items with a battery run down (game time only).
export function tickBattery(state, game, dt) {
  const items = state.lab.items ?? [];
  if (!items.some((x) => x.charge > 0)) return state;
  return { ...state, lab: { ...state.lab, items: items.map((x) => (x.charge > 0 ? { ...x, charge: Math.max(0, x.charge - dt) } : x)) } };
}

// New battery into item i: uses up one Baterie from the backpack.
export function reduceRecharge(state, game, { index, t }) {
  const items = state.lab.items ?? [], x = items[index], def = x && itemDef(game, x.id);
  if (!on(state) || !def?.battery) return state;
  const b = items.findIndex((y, j) => j !== index && y.id === 'battery');
  if (b < 0) return state;
  const next = items.map((y, j) => (j === index ? { ...y, charge: def.battery * 60000 } : y)).filter((_, j) => j !== b);
  return addPoints({ ...state, lab: { ...state.lab, items: next } }, 'item', 0, `🔋 Nová baterie: ${def.icon ?? ''} ${def.name}`.trim(), t);
}

// Throw item i away (to make room in the backpack).
export function reduceDrop(state, game, { index, t }) {
  const items = state.lab.items ?? [], def = items[index] && itemDef(game, items[index].id);
  if (!on(state) || !def || state.lab.crafting) return state;
  return addPoints({ ...state, lab: { ...state.lab, items: items.filter((_, j) => j !== index) } }, 'item', 0, `🗑 Vyhozeno: ${def.icon ?? ''} ${def.name}`.trim(), t);
}

// Is a recipe known? (its clue explored, or it has none)
export function recipeKnown(state, game, r, now = Infinity) {
  if (!r.clue || !game.points.some((p) => p.id === r.clue)) return true;
  const inv = state.investigations?.[r.clue];
  return !!inv && (now === Infinity ? state.lab?.lastTick ?? 0 : now) >= inv.revealAt;
}
// The recipe a clue reveals, as text (for the clue card and the Deník).
export function recipeText(game, pointId) {
  const r = (game.lab?.forge?.recipes ?? []).find((x) => x.clue === pointId);
  if (!r) return null;
  const nm = (id) => { const d = itemDef(game, id); return d ? `${d.icon ?? ''} ${d.name}`.trim() : id; };
  return `Recept: ${nm(r.makes)} = ${r.needs.map(nm).join(' + ')}`;
}

const count = (state) => (state.lab?.items ?? []).reduce((m, x) => ({ ...m, [x.id]: (m[x.id] ?? 0) + 1 }), {});
function canMake(state, r) {
  const c = count(state);
  const need = {};
  for (const id of r.needs) need[id] = (need[id] ?? 0) + 1;
  return Object.entries(need).every(([id, n]) => (c[id] ?? 0) >= n);
}

export function reduceCraft(state, game, action) {
  const r = game.lab?.forge?.recipes?.[action.recipe];
  if (!on(state) || !r || !state.lab.inForge || state.lab.crafting || !canMake(state, r) || !recipeKnown(state, game, r, action.t)) return state;
  return { ...state, lab: { ...state.lab, crafting: { r: action.recipe, ms: 0 } } };
}

// Lab tick: crafting goes on while you stay in the forge.
export function tickForge(state, game, t, dt) {
  const c = state.lab.crafting;
  if (!c) return state;
  const f = game.lab.forge, r = f?.recipes?.[c.r];
  if (!r || !canMake(state, r)) return { ...state, lab: { ...state.lab, crafting: null } };
  const ms = c.ms + (state.lab.inForge ? dt : 0);
  if (ms < (f.craftSec ?? 20) * 1000) return { ...state, lab: { ...state.lab, crafting: { ...c, ms } } };
  // Done: use up the ingredients (one of each listed), add the new item
  const items = [...state.lab.items];
  for (const id of r.needs) items.splice(items.findIndex((x) => x.id === id), 1);
  const s = { ...state, lab: { ...state.lab, items, crafting: null } };
  return giveItem(s, game, r.makes, t, 'vykováno');
}

export function inventoryView(state, game, now) {
  const c = count(state);
  const f = game.lab?.forge;
  const cr = state.lab?.crafting;
  const items = owned(state, game).map((it) => ({ ...it, works: works(it), chargeMin: it.battery ? Math.ceil((it.charge ?? 0) / 60000) : null }));
  return {
    items,
    max: Number.isFinite(backpack(game)) ? backpack(game) : null,
    batteries: c.battery ?? 0,
    all: catalog(game).map((it) => ({ ...it, count: c[it.id] ?? 0 })),
    zoneRate: zoneRate(state, game),
    forge: f && {
      name: f.name ?? 'Kovárna',
      inside: !!state.lab?.inForge,
      craftSec: f.craftSec ?? 20,
      crafting: cr && { ...cr, progress: Math.min(1, cr.ms / ((f.craftSec ?? 20) * 1000)), makes: itemDef(game, f.recipes[cr.r]?.makes) },
      recipes: (f.recipes ?? []).map((r, i) => ({ i, makes: itemDef(game, r.makes), needs: r.needs.map((id) => itemDef(game, id)).filter(Boolean), ready: canMake(state, r),
        known: recipeKnown(state, game, r, now), clue: r.clue && game.points.find((p) => p.id === r.clue)?.title })),
    },
  };
}
