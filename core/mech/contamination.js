// Zamoření (contamination): from time to time `count` zones are radioactive
// for `duration` minutes. Every minute inside costs `perMinute` points and
// the zone gives no normal points meanwhile.
//
// lab.json  "contamination": { "at": 8, "every": 20, "duration": 8, "count": 1,
//                              "perMinute": 2, "zones": [] }
import { occurrence, gameRng, addPoints } from '../lab.js';
import { pickZones, zoneName } from './pick.js';
import { effect } from './inventory.js';

const cfg = (game) => game.lab?.contamination;
const spec = (c) => ({ at: c.at ?? 8, every: c.every, duration: c.duration ?? 8 });

export function contaminatedNow(state, game, now) {
  const c = cfg(game);
  if (!c) return null;
  const o = occurrence(spec(c), state, game, now);
  if (!o) return null;
  const zones = o.k >= 0 && o.active ? pickZones(game, c.zones, c.count ?? 1, gameRng(state, game, `contamination:${o.k}`)) : [];
  return { k: o.k, zones, endsInMs: o.endsInMs, nextInMs: o.nextInMs };
}

export function isContaminated(state, game, zoneId, now) {
  return !!contaminatedNow(state, game, now)?.zones.includes(zoneId);
}

// Lab tick: count time spent inside contaminated zones.
export function tickContamination(state, game, t, dt) {
  const now = contaminatedNow(state, game, t);
  if (!now?.zones.length || effect(state, game, 'noContamination')) return state; // gas mask
  const inside = now.zones.filter((z) => state.zones[z]?.inside);
  if (!inside.length) return state;
  const ms = { ...(state.lab.contamMs ?? {}) };
  for (const z of inside) ms[z] = (ms[z] ?? 0) + dt;
  return { ...state, lab: { ...state.lab, contamMs: ms } };
}

// Points lost so far (negative number), for the score.
export function contaminationPoints(state, game) {
  const c = cfg(game);
  if (!c) return 0;
  const min = Object.values(state.lab?.contamMs ?? {}).reduce((a, b) => a + b, 0) / 60000;
  return -Math.floor(min * (c.perMinute ?? 2));
}

export function contaminationView(state, game, now) {
  const c = contaminatedNow(state, game, now);
  if (!c) return null;
  const here = c.zones.filter((z) => state.zones[z]?.inside);
  return {
    zones: c.zones,
    names: c.zones.map((z) => zoneName(game, z)),
    inside: here.length > 0,
    protected: !!effect(state, game, 'noContamination'),
    insideName: here.map((z) => zoneName(game, z)).join(', '),
    endsInMs: c.endsInMs, nextInMs: c.nextInMs,
    perMinute: cfg(game).perMinute ?? 2,
    lost: -contaminationPoints(state, game),
  };
}
