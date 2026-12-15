// Náhodná událost (random event): one per game, picked by the game seed and
// announced at the start, so the player can plan around it.
//
// lab.json "events": { "startMin": [15, 40], "types": [{ id, name, icon, text, durationMin, ... }] }
//   mapOutage   Výpadek mapy: you don't see your own position, only an arrow to the Kovárna.
//   eclipse     Zatmění: you see only `fogRadius` m around you, your trail stays dark.
//   drought     Sucho: the Tržiště sells no Mouka and doesn't trade; bread sells for `breadMult`×.
//   huntDay     Lovecký den: trophies from trolls sell for `trophyMult`× on the Tržiště.
//   brokenBag   Rozbitý batoh: only `slots` items fit; what's over must go within dropSec.
import { gameRng, gameMs, addPoints } from '../lab.js';

const cfg = (game) => game.lab?.events;
const on = (state) => !!state.lab?.enabled?.events;

// The event of this game: { ...type, startMs, endMs } in game ms (null = none).
export function gameEvent(state, game) {
  const c = cfg(game);
  const types = (c?.types ?? []).filter((x) => x.on !== false);
  if (!on(state) || !types.length || (state.lab?.startedAt == null && state.lab?.seed == null)) return null;
  const rnd = gameRng(state, game, 'event');
  const ty = types[Math.floor(rnd() * types.length)];
  const [a, b] = c.startMin ?? [15, 40];
  const startMs = Math.round((a + rnd() * Math.max(0, b - a)) * 60000);
  return { ...ty, startMs, endMs: startMs + (ty.durationMin ?? 10) * 60000 };
}

// Is event `id` going on at time t?
export function eventActive(state, game, t, id) {
  const e = gameEvent(state, game), g = gameMs(state, t);
  return !!e && e.id === id && g != null && g >= e.startMs && g < e.endMs;
}


// Rozbitý batoh: smaller backpack while it lasts.
export const bagLimit = (state, game, t) => (eventActive(state, game, t, 'brokenBag') ? gameEvent(state, game).slots ?? 3 : null);
// Sucho
export const droughtNow = (state, game, t) => eventActive(state, game, t, 'drought');
export const breadMult = (state, game, t) => (droughtNow(state, game, t) ? gameEvent(state, game).breadMult ?? 2 : 1);
// Lovecký den
export const trophyMult = (state, game, t) => (eventActive(state, game, t, 'huntDay') ? gameEvent(state, game).trophyMult ?? 2 : 1);
// Zatmění: fog radius while it lasts (null = normal fog)
export const eclipseFog = (state, game, t) => (eventActive(state, game, t, 'eclipse') ? gameEvent(state, game).fogRadius ?? 40 : null);

// Rozbitý batoh: with more items than fit, the player has dropSec seconds
// to throw some away (or hide one in the Kaple); then the newest go.
function tickBag(state, game, t) {
  const lim = bagLimit(state, game, t), items = state.lab.items ?? [];
  if (lim == null || items.length <= lim) return state.lab.bagOver != null ? { ...state, lab: { ...state.lab, bagOver: null } } : state;
  const since = state.lab.bagOver ?? t;
  if (t - since < (gameEvent(state, game).dropSec ?? 60) * 1000) return state.lab.bagOver == null ? { ...state, lab: { ...state.lab, bagOver: t } } : state;
  const gone = items.slice(lim);
  let s = { ...state, lab: { ...state.lab, items: items.slice(0, lim), bagOver: null } };
  for (const x of gone) s = addPoints(s, 'item', 0, `🎒 Rozbitý batoh: vypadl předmět (${x.id})`, t);
  return s;
}
export const bagDropInMs = (state, game, t) => (state.lab?.bagOver != null ? Math.max(0, (gameEvent(state, game).dropSec ?? 60) * 1000 - (t - state.lab.bagOver)) : null);

// Lab tick: the broken backpack.
export function tickEvents(state, game, t) {
  return tickBag(state, game, t);
}

export function eventsView(state, game, now) {
  const e = gameEvent(state, game);
  if (!e) return null;
  const g = gameMs(state, now) ?? 0;
  return {
    id: e.id, name: e.name, icon: e.icon, text: e.text,
    startsInMs: Math.max(0, e.startMs - g), active: g >= e.startMs && g < e.endMs,
    endsInMs: Number.isFinite(e.endMs) ? Math.max(0, e.endMs - g) : null, over: g >= e.endMs,
    eclipse: e.id === 'eclipse' && g >= e.startMs && g < e.endMs ? e.fogRadius ?? 40 : null,
    hideMe: e.id === 'mapOutage' && g >= e.startMs && g < e.endMs,
    announce: g < 90000, // first 1.5 min: tell the player what's coming
    bag: e.id === 'brokenBag' && g >= e.startMs && g < e.endMs ? { slots: e.slots ?? 3, have: (state.lab?.items ?? []).length, dropInMs: bagDropInMs(state, game, now) } : null,
    startMin: Math.round(e.startMs / 60000),
  };
}
