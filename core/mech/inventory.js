// Inventář (inventory): items you get by entering a code (from a judge, a
// token or a QR code later). Items have effects, for now only `zoneRate`:
// time in a zone pays that many times more (several items multiply).
//
// lab.json  "items": [{ "id": "sword", "name": "Meč", "icon": "🗡️",
//   "codes": ["<hash of MEC>"], "zoneRate": 2, "text": "…" }]
// Codes are compared without diacritics, so "meč" and "MEC" are the same code.
import { hashCode, addPoints } from '../lab.js';

export const itemForCode = (game, code) => {
  const h = hashCode(code);
  return (game.lab?.items ?? []).find((it) => (it.codes ?? []).includes(h)) ?? null;
};

export function reduceItemCode(state, game, it, t) {
  const items = state.lab.items ?? [];
  if (items.some((x) => x.id === it.id)) return state;
  const s = { ...state, lab: { ...state.lab, items: [...items, { id: it.id, t }] } };
  return addPoints(s, 'item', 0, `Předmět: ${it.name}`, t);
}

const owned = (state, game) => (state.lab?.items ?? []).map((x) => ({ ...(game.lab?.items ?? []).find((it) => it.id === x.id), at: x.t })).filter((x) => x.id);

// How many times faster zones pay with the items you have.
export function zoneRate(state, game) {
  if (!state.lab?.enabled?.inventory) return 1;
  return owned(state, game).reduce((r, it) => r * (it.zoneRate ?? 1), 1);
}

export function inventoryView(state, game) {
  return { items: owned(state, game), zoneRate: zoneRate(state, game) };
}
