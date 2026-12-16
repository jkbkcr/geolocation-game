// Inventář (inventory) and výroba (crafting).
//
// lab.json "items": [{ id, name, icon, kind: base|crafted|goods, text,
//                      codes: [hash], zone?, forest?, ...effects }]
//   base = raw materials (Krystal, Lano, Svíce; Dřevo and Houba with
//   forest: true only come from clues lying in the Les) and the Meč. They do
//   nothing on their own. Crafted items (one per special zone, made in that
//   zone) have the effects, only while the item is in the inventory:
//     swordPower: 2     Runový meč beats trolls of every level (forest.js)
//     hintsInFog: true  clue search circles show through the fog (Lupa)
//     clueReach: 15     a clue can be explored this many m from it (Lupa)
//     forecast: 2       the curse is announced 2 min ahead (Talisman)
//     outageFix: 0.5    breaking the curse takes half the time (Talisman)
//     compass, detector arrow to the beacon + where it moves next (Dalekohled)
//     flourPer: 2       flour per material on the Tržiště (Mlýnek)
//     savesOnce: true   survive one troll you can't beat, then it breaks (Amulet)
// lab.json "backpack": 5  at most this many items at once (lab:drop frees one)
// lab.json "forge": { craftSec, recipes: [{ makes, needs: [ids], zone }] }
//   Every recipe is known from the start; it can only be made standing in
//   its zone type (zonetypes.js). Without zone types: in the forge polygon.
import { signedDistance, toLocal } from '../geo.js';
import { hashCode, addPoints, gameRng } from '../lab.js';
import { bagLimit } from './events.js';
import { insideType, zoneOfType } from './zonetypes.js';

const on = (state) => !!state.lab?.enabled?.inventory;
const catalog = (game) => game.lab?.items ?? [];
export const itemDef = (game, id) => catalog(game).find((it) => it.id === id);

export const itemForCode = (game, code) => {
  const h = hashCode(code);
  return catalog(game).find((it) => (it.codes ?? []).includes(h)) ?? null;
};

// Rozbitý batoh (event) makes it smaller for a while.
export const backpack = (game, state, t) => Math.min(game.lab?.backpack ?? Infinity, (state && bagLimit(state, game, t ?? state.lab?.lastTick)) ?? Infinity);

export function giveItem(state, game, id, t, why) {
  const it = itemDef(game, id);
  if (!it) return state;
  const label = `${it.icon ?? ''} ${it.name}`.trim();
  if ((state.lab.items ?? []).length >= backpack(game, state, t)) return addPoints(state, 'item', 0, `🎒 Batoh je plný – ${label}${why ? ` (${why})` : ''} propadl`, t);
  const got = { ...(state.lab.got ?? {}), [id]: (state.lab.got?.[id] ?? 0) + 1 }; // ever received (crafting uses items up)
  const s = { ...state, lab: { ...state.lab, items: [...(state.lab.items ?? []), { id, t }], got } };
  return addPoints(s, 'item', 0, `${it.icon ?? ''} ${it.name}${why ? ` (${why})` : ''}`.trim(), t);
}

// Item codes work any number of times: each entry adds one more piece
// (for testing and for judges handing out items).
export function reduceItemCode(state, game, it, t) {
  return giveItem(state, game, it.id, t, 'kód');
}

// A random item of one kind (seeded), every item of that kind equally likely.
// Forest materials (forest: true) only when forest is true, and then only them.
export function giveRandom(state, game, kind, key, t, why, forest = false) {
  if (!on(state)) return state;
  const pool = catalog(game).filter((it) => (it.kind ?? 'base') === kind && !!it.forest === forest);
  if (!pool.length) return state;
  const it = pool[Math.floor(gameRng(state, game, key)() * pool.length)];
  return giveItem(state, game, it.id, t, why);
}

// Fixed outage: the player picks one of the parts (state.lab.partsToPick),
// only while still in the zone where it was fixed (state.lab.partZone).
// Which items you can pick: lab.outage.parts (all are plain base items now).
export const curseParts = (game) => game.lab?.outage?.parts ?? ['battery', 'rope', 'bulb'];
export function reducePickPart(state, game, { id, t }) {
  const pick = curseParts(game).includes(id) && !!itemDef(game, id);
  if (!on(state) || !(state.lab.partsToPick > 0) || !pick) return state;
  if (state.lab.partZone && !state.zones?.[state.lab.partZone]?.inside) return state;
  const s = { ...state, lab: { ...state.lab, partsToPick: state.lab.partsToPick - 1 } };
  return giveItem(s, game, id, t, 'za zlomení kletby');
}

// Walked out of the zone before picking: the part is lost.
export function partFence(state, game, t) {
  const L = state.lab;
  if (!(L?.partsToPick > 0) || !L.partZone || state.zones?.[L.partZone]?.inside) return state;
  const s = { ...state, lab: { ...L, partsToPick: 0, partZone: null } };
  return addPoints(s, 'item', 0, '🔧 Díl za zlomení kletby propadl – odešel jsi ze zóny bez výběru', t);
}

const owned = (state, game) => (state.lab?.items ?? []).map((x, i) => ({ ...itemDef(game, x.id), at: x.t, i })).filter((x) => x.id);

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

// --- Forge -------------------------------------------------------------
export function attachForge(game) {
  const f = game.lab?.forge;
  if (!f?.polygon?.length) return game;
  f.shape = { type: 'polygon', points: f.polygon.map(([lat, lon]) => toLocal(game.origin, lat, lon)) };
  return game;
}

// After each fix: am I in the forge? Since lab-v58 the Kovárna is a zone
// type (placed by the seed like the others); a fixed polygon (forge.polygon)
// is only used when zone types are off. 5 m slack on the way out.
export function forgeFence(state, game) {
  const f = game.lab?.forge;
  if (!f || !state.position) return state;
  const was = !!state.lab.inForge;
  let now;
  if (state.lab.enabled?.zonetypes && zoneOfType(state, game, 'forge').length) now = insideType(state, game, 'forge');
  else if (f.shape) { const d = signedDistance(state.position, f.shape); now = was ? d <= 5 : d <= 0; }
  else return state;
  return now === was ? state : { ...state, lab: { ...state.lab, inForge: now } };
}

// Throw item i away (to make room in the backpack).
export function reduceDrop(state, game, { index, t }) {
  const items = state.lab.items ?? [], def = items[index] && itemDef(game, items[index].id);
  if (!on(state) || !def || state.lab.crafting) return state;
  return addPoints({ ...state, lab: { ...state.lab, items: items.filter((_, j) => j !== index) } }, 'item', 0, `🗑 Vyhozeno: ${def.icon ?? ''} ${def.name}`.trim(), t);
}

// Move an item to another slot of the backpack (drag in the Inventář)
export function reduceMoveItem(state, game, { from, to }) {
  const items = [...(state.lab.items ?? [])];
  if (!on(state) || state.lab.crafting || !items[from] || to == null || to === from) return state;
  const [it] = items.splice(from, 1);
  items.splice(Math.min(Math.max(0, to), items.length), 0, it);
  return { ...state, lab: { ...state.lab, items } };
}

// Where recipe r can be made: standing in its zone type, or (zone types
// off) in the forge polygon.
export function inCraftZone(state, game, r) {
  if (!r) return false;
  if (r.zone && state.lab?.enabled?.zonetypes && zoneOfType(state, game, r.zone).length) return insideType(state, game, r.zone);
  return !!state.lab?.inForge;
}
const zoneTypeDef = (game, id) => (game.lab?.zoneTypes?.types ?? []).find((z) => z.id === id);

const count = (state) => (state.lab?.items ?? []).reduce((m, x) => ({ ...m, [x.id]: (m[x.id] ?? 0) + 1 }), {});
function canMake(state, r) {
  const c = count(state);
  const need = {};
  for (const id of r.needs) need[id] = (need[id] ?? 0) + 1;
  return Object.entries(need).every(([id, n]) => (c[id] ?? 0) >= n);
}

export function reduceCraft(state, game, action) {
  const r = game.lab?.forge?.recipes?.[action.recipe];
  if (!on(state) || !r || !inCraftZone(state, game, r) || state.lab.crafting || !canMake(state, r)) return state;
  return { ...state, lab: { ...state.lab, crafting: { r: action.recipe, ms: 0 } } };
}

// Lab tick: crafting goes on while you stay in the recipe's zone.
export function tickForge(state, game, t, dt) {
  const c = state.lab.crafting;
  if (!c) return state;
  const f = game.lab.forge, r = f?.recipes?.[c.r];
  if (!r || !canMake(state, r)) return { ...state, lab: { ...state.lab, crafting: null } };
  const ms = c.ms + (inCraftZone(state, game, r) ? dt : 0);
  if (ms < (f.craftSec ?? 20) * 1000) return { ...state, lab: { ...state.lab, crafting: { ...c, ms } } };
  // Done: use up the ingredients (one of each listed), add the new item
  const items = [...state.lab.items];
  for (const id of r.needs) items.splice(items.findIndex((x) => x.id === id), 1);
  const s = { ...state, lab: { ...state.lab, items, crafting: null } };
  return giveItem(s, game, r.makes, t, 'vyrobeno');
}

export function inventoryView(state, game, now) {
  const c = count(state);
  const f = game.lab?.forge;
  const cr = state.lab?.crafting;
  const items = owned(state, game);
  const recipes = (f?.recipes ?? []).map((r, i) => { const z = zoneTypeDef(game, r.zone);
    return { i, makes: itemDef(game, r.makes), needs: r.needs.map((id) => itemDef(game, id)).filter(Boolean), ready: canMake(state, r),
      inside: inCraftZone(state, game, r), zoneName: z?.name ?? f.name ?? 'Kovárna', zoneIcon: z?.icon ?? '⚒️' }; });
  return {
    items,
    max: Number.isFinite(backpack(game, state, now)) ? backpack(game, state, now) : null,
    all: catalog(game).map((it) => ({ ...it, count: c[it.id] ?? 0 })),
    forge: f && {
      inside: recipes.some((r) => r.inside),
      craftSec: f.craftSec ?? 20,
      crafting: cr && { ...cr, progress: Math.min(1, cr.ms / ((f.craftSec ?? 20) * 1000)), makes: itemDef(game, f.recipes[cr.r]?.makes), inside: recipes[cr.r]?.inside, zoneName: recipes[cr.r]?.zoneName },
      recipes,
    },
  };
}
