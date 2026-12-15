// Náhodná událost (random event): one per game, picked by the game seed and
// announced at the start, so the player can plan around it.
//
// lab.json "events": { "startMin": [15, 40], "types": [{ id, name, icon, text, durationMin, ... }] }
//   mapOutage   Výpadek mapy: you don't see your own position, only an arrow to the Kovárna.
//   gates       Zavřené brány: `count` places (zone points / clue spots) are closed;
//               walking into one (radius m) costs `penalty` points (once per entry).
//   drought     Sucho: the Tržiště sells no Mouka and doesn't trade; bread sells for `breadMult`×.
//   brokenBag   Rozbitý batoh: only `slots` items fit (items over it stay, but no new ones).
//   timeHunt    Hon na čas: first visits of zones pay fully only until `untilMin`,
//               after it only `after`× (whole game, no start time).
import { gameRng, gameMs, addPoints } from '../lab.js';
import { dist } from '../geo.js';
import { waypoints } from './contamination.js';

const cfg = (game) => game.lab?.events;
const on = (state) => !!state.lab?.enabled?.events;

// The event of this game: { ...type, startMs, endMs } in game ms (null = none).
export function gameEvent(state, game) {
  const c = cfg(game);
  const types = (c?.types ?? []).filter((x) => x.on !== false);
  if (!on(state) || !types.length || (state.lab?.startedAt == null && state.lab?.seed == null)) return null;
  const rnd = gameRng(state, game, 'event');
  const ty = types[Math.floor(rnd() * types.length)];
  if (ty.id === 'timeHunt') return { ...ty, startMs: 0, endMs: Infinity };
  const [a, b] = c.startMin ?? [15, 40];
  const startMs = Math.round((a + rnd() * Math.max(0, b - a)) * 60000);
  return { ...ty, startMs, endMs: startMs + (ty.durationMin ?? 10) * 60000 };
}

// Is event `id` going on at time t?
export function eventActive(state, game, t, id) {
  const e = gameEvent(state, game), g = gameMs(state, t);
  return !!e && e.id === id && g != null && g >= e.startMs && g < e.endMs;
}

// Hon na čas: factor for first-visit zone points.
export function visitFactor(state, game, t) {
  const e = gameEvent(state, game);
  if (!e || e.id !== 'timeHunt') return 1;
  return (gameMs(state, t) ?? 0) <= (e.untilMin ?? 10) * 60000 ? 1 : (e.after ?? 0.5);
}

// Rozbitý batoh: smaller backpack while it lasts.
export const bagLimit = (state, game, t) => (eventActive(state, game, t, 'brokenBag') ? gameEvent(state, game).slots ?? 3 : null);
// Sucho
export const droughtNow = (state, game, t) => eventActive(state, game, t, 'drought');
export const breadMult = (state, game, t) => (droughtNow(state, game, t) ? gameEvent(state, game).breadMult ?? 2 : 1);

// Zavřené brány: where they are (seeded among the waypoints).
export function gates(state, game) {
  const e = gameEvent(state, game);
  if (!e || e.id !== 'gates') return [];
  const pts = waypoints(game), rnd = gameRng(state, game, 'gates'), out = [];
  for (let k = 0; out.length < (e.count ?? 2) && k < 50; k++) {
    const p = pts[Math.floor(rnd() * pts.length)];
    if (!out.some((q) => dist(p, q) < 80)) out.push(p);
  }
  return out.map((p) => ({ ...p, r: e.radius ?? 15 }));
}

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

// Lab tick: entering a closed gate costs points; the broken backpack.
export function tickEvents(state, game, t) {
  state = tickBag(state, game, t);
  if (!eventActive(state, game, t, 'gates') || !state.position) {
    return state.lab.gateIn ? { ...state, lab: { ...state.lab, gateIn: null } } : state;
  }
  const e = gameEvent(state, game);
  const g = gates(state, game).findIndex((q) => dist(q, state.position) <= q.r);
  const was = state.lab.gateIn ?? null;
  if (g === (was ?? -1)) return state;
  let s = { ...state, lab: { ...state.lab, gateIn: g >= 0 ? g : null } };
  if (g >= 0) s = addPoints(s, 'event', -(e.penalty ?? 10), '🚧 Zavřená brána', t);
  return s;
}

export function eventsView(state, game, now) {
  const e = gameEvent(state, game);
  if (!e) return null;
  const g = gameMs(state, now) ?? 0;
  return {
    id: e.id, name: e.name, icon: e.icon, text: e.text,
    startsInMs: Math.max(0, e.startMs - g), active: g >= e.startMs && g < e.endMs,
    endsInMs: Number.isFinite(e.endMs) ? Math.max(0, e.endMs - g) : null, over: g >= e.endMs,
    gates: e.id === 'gates' && g >= e.startMs && g < e.endMs ? gates(state, game) : [],
    hideMe: e.id === 'mapOutage' && g >= e.startMs && g < e.endMs,
    announce: g < 90000, // first 1.5 min: tell the player what's coming
    bag: e.id === 'brokenBag' && g >= e.startMs && g < e.endMs ? { slots: e.slots ?? 3, have: (state.lab?.items ?? []).length, dropInMs: bagDropInMs(state, game, now) } : null,
    startMin: Math.round(e.startMs / 60000),
  };
}
