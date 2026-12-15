// Game state and the single reducer every change goes through.
// Pure: no Date.now(), no storage. Time comes in on the action (`action.t`, ms).
// The same reducer will run on the server in the multiplayer version.
import { toLocal, signedDistance } from './geo.js';
import { initialFence, updateFence } from './geofence.js';
import { canInvestigate } from './rules.js';
import { reduceLab, initialLab, newSeed, gameMs } from './lab.js';
import { onPositionMech } from './mech/index.js';

export const TRAIL_MAX = 2000;     // points kept
export const TRAIL_MIN_STEP = 3;   // metres between stored trail points
export const SMOOTH_FIXES = 3;     // geofences use the mean of the last N fixes…
export const SMOOTH_MAX_AGE = 15000; // …that are at most this old (ms)

export function initialState(game) {
  const fences = (list) => Object.fromEntries(list.map((x) => [x.id, initialFence()]));
  return {
    gameId: game.id,
    position: null,               // { x, y, accuracy, t }
    trail: [],                    // [[x, y], ...]
    recent: [],                   // last fixes for smoothing: [x, y, accuracy, t]
    zones: fences(game.zones),
    points: fences(game.points),
    investigations: {},           // id -> { startedAt, revealAt }
    log: [],                      // [{ t, type, id }]
  };
}

export function reduce(state, action, game) {
  switch (action.type) {
    case 'position': return onPositionMech(onPosition(state, action, game), game); // + painting zones (lab)
    case 'investigate': return onInvestigate(state, action, game);
    case 'clearTrail': return { ...state, trail: [] };
    // Switching between GPS and simulation: forget where we were (progress stays).
    case 'resetPosition': {
      const fresh = initialState(game);
      return { ...state, position: null, trail: [], recent: [], zones: fresh.zones, points: fresh.points };
    }
    case 'reset': return initialState(game);
    // Lab "Vynulovat": back to before the start (time, points, clues, trail),
    // keeps where you stand and which mechanics are switched on.
    case 'lab:reset':
      return { ...initialState(game), position: state.position, recent: state.recent, zones: state.zones, lab: { ...initialLab(state.lab?.enabled), seed: newSeed(action.t ?? 0) } };
    // Organiser panel: a new game key (a running game starts again from 0 with
    // it), and the time slider (forward = time jumps ahead; back = the game
    // starts again with the same key at that minute, what you did is gone).
    case 'lab:setSeed':
    case 'lab:timeJump': {
      const L = state.lab ?? {}, t = action.t ?? 0, started = L.startedAt != null;
      const restart = (seed, ms) => reduceLab({ ...initialState(game), position: state.position, recent: state.recent, zones: state.zones,
        lab: { ...initialLab(L.enabled), seed, startedAt: t - ms, lastTick: t - ms } }, { type: 'tick', t }, game);
      if (action.type === 'lab:setSeed') {
        const seed = String(action.seed ?? '').trim();
        if (!seed) return state;
        return started ? restart(seed, 0) : { ...state, lab: { ...L, seed } };
      }
      if (!started || L.endedAt != null) return state;
      const target = Math.max(0, (action.min ?? 0) * 60000), now = gameMs(state, t) ?? 0;
      if (target >= now) return reduceLab(state, { type: 'lab:timeShift', ms: target - now, t }, game);
      return restart(L.seed, target);
    }
    // Every other lab action (lab:start, lab:code, lab:craft, …) and the clock tick
    default: return action.type === 'tick' || action.type?.startsWith('lab:') ? reduceLab(state, action, game) : state;
  }
}

function onPosition(state, { fix, t }, game) {
  const p = toLocal(game.origin, fix.lat, fix.lon);
  const position = { x: p.x, y: p.y, accuracy: fix.accuracy, t };

  let trail = state.trail;
  const last = trail[trail.length - 1];
  if (!last || Math.hypot(p.x - last[0], p.y - last[1]) >= TRAIL_MIN_STEP) {
    trail = [...trail, [round(p.x), round(p.y)]];
    if (trail.length > TRAIL_MAX) trail = trail.slice(trail.length - TRAIL_MAX);
  }

  // Average the last few good fixes: halves GPS jitter when standing still,
  // so small (10 m) clue radii are reachable. Moving adds a few metres of lag.
  const recent = [...(state.recent ?? []), [p.x, p.y, fix.accuracy ?? 0, t]]
    .filter((r) => t - r[3] <= SMOOTH_MAX_AGE).slice(-SMOOTH_FIXES);
  const n = recent.length;
  const sp = { x: recent.reduce((a, r) => a + r[0], 0) / n, y: recent.reduce((a, r) => a + r[1], 0) / n };

  const log = [...state.log];
  const step = (list, prev, kind) => {
    const next = {};
    for (const item of list) {
      const f = updateFence(prev[item.id] ?? initialFence(), signedDistance(sp, item.shape), fix.accuracy, item.fence);
      if (f.inside !== prev[item.id]?.inside) log.push({ t, type: `${kind}:${f.inside ? 'enter' : 'exit'}`, id: item.id });
      next[item.id] = f;
    }
    return next;
  };

  return {
    ...state,
    position,
    trail,
    recent,
    zones: step(game.zones, state.zones, 'zone'),
    points: step(game.points, state.points, 'point'),
    log: log.slice(-200),
  };
}

function onInvestigate(state, { pointId, t }, game) {
  if (!canInvestigate(state, game, pointId, t)) return state;
  const point = game.points.find((p) => p.id === pointId);
  const delay = (point.revealDelaySec ?? game.settings.revealDelaySec) * 1000;
  return {
    ...state,
    investigations: { ...state.investigations, [pointId]: { startedAt: t, revealAt: t + delay } },
    log: [...state.log, { t, type: 'investigate', id: pointId }].slice(-200),
  };
}

const round = (v) => Math.round(v * 10) / 10;
