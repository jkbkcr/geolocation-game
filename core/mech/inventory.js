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
// lab.json "forge": { name, polygon, craftSec, recipes: [{ makes, needs: [ids] }] }
//   Standing in the forge you can craft: the ingredients are used up.
import { signedDistance, toLocal } from '../geo.js';
import { hashCode, addPoints, gameRng } from '../lab.js';

const on = (state) => !!state.lab?.enabled?.inventory;
const catalog = (game) => game.lab?.items ?? [];
export const itemDef = (game, id) => catalog(game).find((it) => it.id === id);

export const itemForCode = (game, code) => {
  const h = hashCode(code);
  return catalog(game).find((it) => (it.codes ?? []).includes(h)) ?? null;
};

export function giveItem(state, game, id, t, why) {
  const it = itemDef(game, id);
  if (!it) return state;
  const got = { ...(state.lab.got ?? {}), [id]: (state.lab.got?.[id] ?? 0) + 1 }; // ever received (crafting uses items up)
  const s = { ...state, lab: { ...state.lab, items: [...(state.lab.items ?? []), { id, t }], got } };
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

const owned = (state, game) => (state.lab?.items ?? []).map((x) => ({ ...itemDef(game, x.id), at: x.t })).filter((x) => x.id);

// Strongest value of an effect among the items you have (0/false = none).
export function effect(state, game, name) {
  if (!on(state)) return null;
  let best = null;
  for (const it of owned(state, game)) {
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

const count = (state) => (state.lab?.items ?? []).reduce((m, x) => ({ ...m, [x.id]: (m[x.id] ?? 0) + 1 }), {});
function canMake(state, r) {
  const c = count(state);
  const need = {};
  for (const id of r.needs) need[id] = (need[id] ?? 0) + 1;
  return Object.entries(need).every(([id, n]) => (c[id] ?? 0) >= n);
}

export function reduceCraft(state, game, action) {
  const r = game.lab?.forge?.recipes?.[action.recipe];
  if (!on(state) || !r || !state.lab.inForge || state.lab.crafting || !canMake(state, r)) return state;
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

export function inventoryView(state, game) {
  const c = count(state);
  const f = game.lab?.forge;
  const cr = state.lab?.crafting;
  return {
    items: owned(state, game),
    all: catalog(game).map((it) => ({ ...it, count: c[it.id] ?? 0 })),
    zoneRate: zoneRate(state, game),
    forge: f && {
      name: f.name ?? 'Kovárna',
      inside: !!state.lab?.inForge,
      craftSec: f.craftSec ?? 20,
      crafting: cr && { ...cr, progress: Math.min(1, cr.ms / ((f.craftSec ?? 20) * 1000)), makes: itemDef(game, f.recipes[cr.r]?.makes) },
      recipes: (f.recipes ?? []).map((r, i) => ({ i, makes: itemDef(game, r.makes), needs: r.needs.map((id) => itemDef(game, id)).filter(Boolean), ready: canMake(state, r) })),
    },
  };
}
