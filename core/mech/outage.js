// Porucha (outage): from time to time a fault breaks out in one zone. The team
// has `deadline` minutes to get there and stay inside for `fixSec` seconds.
// Fixed in time: +reward. Not fixed: -penalty.
//
// lab.json  "outage": { "at": 3, "every": 15, "deadline": 5, "fixSec": 10,
//                       "penalty": 10, "reward": 0, "zones": [] }
// The zone of each outage comes from the game seed, so all phones with the
// same seed get the same faults at the same time.
import { occurrence, gameRng, addPoints } from '../lab.js';
import { effect, giveRandom } from './inventory.js';
import { pickZones, zoneName } from './pick.js';

export const initialOutage = () => ({ checked: null, fixMs: {}, result: {}, fixedAt: {} });

const cfg = (game) => game.lab?.outage;
// Items (Nářadí) give more time and a faster repair.
const spec = (c, state, game) => ({ at: c.at ?? 3, every: c.every, duration: (c.deadline ?? 5) + (effect(state, game, 'outageExtraMin') ?? 0) });
const fixMsNeeded = (c, state, game) => (c.fixSec ?? 10) * 1000 * (effect(state, game, 'outageFix') ?? 1);

export function outageZone(state, game, k) {
  return pickZones(game, cfg(game).zones, 1, gameRng(state, game, `outage:${k}`))[0];
}

// Current outage: { k, zone, endsInMs } or null; plus when the next one comes.
export function outageNow(state, game, now) {
  const c = cfg(game);
  if (!c) return null;
  const o = occurrence(spec(c, state, game), state, game, now);
  if (!o) return null;
  return {
    k: o.k,
    active: o.k >= 0 && o.active,
    zone: o.k >= 0 ? outageZone(state, game, o.k) : null,
    endsInMs: o.endsInMs,
    nextInMs: o.nextInMs,
  };
}

// Called from the lab tick while the game runs. dt = ms since the last tick.
export function tickOutage(state, game, t, dt) {
  const c = cfg(game);
  if (!c) return state;
  const o = outageNow(state, game, t);
  if (!o || o.k < 0) return state;
  let out = state.lab.outage ?? initialOutage();
  // First look after start: don't punish outages from before the game began.
  if (out.checked == null) out = { ...out, checked: o.active ? o.k - 1 : o.k };
  const fixMs = { ...out.fixMs }, result = { ...out.result }, fixedAt = { ...out.fixedAt };
  let s = state;
  if (o.active && !result[o.k]) {
    if (s.zones[o.zone]?.inside) fixMs[o.k] = (fixMs[o.k] ?? 0) + dt;
    if ((fixMs[o.k] ?? 0) >= fixMsNeeded(c, s, game)) {
      result[o.k] = 'fixed'; fixedAt[o.k] = t;
      // logged even with 0 points, so it shows in the Přehled history
      s = addPoints(s, 'outage', c.reward ?? 0, `Porucha opravena: ${zoneName(game, o.zone)}`, t);
      s = giveRandom(s, game, 'part', `outageItem:${o.k}`, t, 'za opravu'); // a spare part for the forge
    }
  }
  // Every outage whose time is up and wasn't fixed costs points (once).
  const lastDone = o.active ? o.k - 1 : o.k;
  let checked = out.checked;
  for (let k = checked + 1; k <= lastDone; k++) {
    if (!result[k]) {
      result[k] = 'failed';
      s = addPoints(s, 'outage', -(c.penalty ?? 10), `Porucha neopravena: ${zoneName(game, outageZone(state, game, k))}`, t);
    }
    checked = k;
  }
  return { ...s, lab: { ...s.lab, outage: { checked, fixMs, result, fixedAt } } };
}

export function outageView(state, game, now) {
  const c = cfg(game);
  const o = outageNow(state, game, now);
  if (!c || !o) return null;
  const out = state.lab?.outage ?? initialOutage();
  const fixed = o.active && out.result[o.k] === 'fixed';
  return {
    // An outage already marked failed stays over, even if an item (Nářadí)
    // later makes the deadline longer.
    active: o.active && !out.result[o.k],
    id: `outage-${state.lab?.seed ?? state.lab?.startedAt}-${o.k}`,
    zone: o.zone, zoneName: o.zone && zoneName(game, o.zone),
    endsInMs: o.endsInMs,
    progress: o.active ? Math.min(1, (out.fixMs[o.k] ?? 0) / fixMsNeeded(c, state, game)) : 0,
    justFixed: fixed && now - (out.fixedAt?.[o.k] ?? 0) < 8000, // "✓ opravena" shows for 8 s only
    nextInMs: o.nextInMs,
    fixed: Object.values(out.result).filter((r) => r === 'fixed').length,
    failed: Object.values(out.result).filter((r) => r === 'failed').length,
    penalty: c.penalty ?? 10,
  };
}
