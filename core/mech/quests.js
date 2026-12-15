// Výpravy (quest chain): at the given game minutes a new place shows up on
// the map for `windowMin` minutes (random anywhere in the game area, like the
// beacon). Reach it in time and the next one comes at the next minute, each
// worth more. Miss one and the chain is over.
//
// lab.json "quests": { "at": [30, 40, 50], "windowMin": 4, "radius": 15, "points": [20, 30, 40] }
// state.lab.quests = { done: [k, …], missed: k | null }
import { gameRng, gameMs, addPoints, areaSpot } from '../lab.js';
import { dist } from '../geo.js';

const cfg = (game) => game.lab?.quests;
const on = (state) => !!state.lab?.enabled?.quests;

export function questSpot(state, game, k) {
  return areaSpot(game, 600, gameRng(state, game, `quest:${k}`));
}

// Which quest is open now: { k, spot, r, pts, endsInMs } or null; and the next one.
export function questNow(state, game, t) {
  const c = cfg(game), g = gameMs(state, t);
  if (!c || !on(state) || g == null) return { open: null, nextInMs: null };
  const Q = state.lab.quests ?? { done: [] };
  const at = c.at ?? [];
  for (let k = 0; k < at.length; k++) {
    if (Q.done.includes(k)) continue;
    if (Q.missed != null) return { open: null, nextInMs: null };
    const s = at[k] * 60000, e = s + (c.windowMin ?? 4) * 60000;
    if (g < s) return { open: null, nextInMs: s - g, k };
    if (g < e) return { open: { k, spot: questSpot(state, game, k), r: c.radius ?? 15, pts: c.points?.[k] ?? 20, endsInMs: e - g, n: at.length }, nextInMs: null };
    return { open: null, nextInMs: null, missedK: k };
  }
  return { open: null, nextInMs: null };
}

export function tickQuests(state, game, t) {
  if (!on(state) || !cfg(game)) return state;
  const q = questNow(state, game, t);
  const Q = state.lab.quests ?? { done: [] };
  if (q.missedK != null && Q.missed == null) {
    return addPoints({ ...state, lab: { ...state.lab, quests: { ...Q, missed: q.missedK } } }, 'quest', 0, '🧭 Výprava nestihnuta – řetěz výprav skončil', t);
  }
  const o = q.open, p = state.position;
  if (!o || !p || t - p.t > 20000 || dist(p, o.spot) > o.r + 5) return state;
  const s = { ...state, lab: { ...state.lab, quests: { ...Q, done: [...Q.done, o.k] } } };
  return addPoints(s, 'quest', o.pts, `🧭 Výprava ${o.k + 1}/${o.n}`, t);
}

export function questsView(state, game, now) {
  if (!on(state) || !cfg(game)) return null;
  const q = questNow(state, game, now);
  const Q = state.lab?.quests ?? { done: [] };
  return { open: q.open, nextInMs: q.nextInMs, done: Q.done.length, total: (cfg(game).at ?? []).length, over: Q.missed != null };
}
