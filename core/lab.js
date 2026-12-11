// Experimental mechanics ("lab"), all offline. Pure functions only.
// Active only when the app is opened with ?lab and data/lab.json is loaded
// (game.lab is then set). Each mechanic has an on/off switch in state.lab.enabled.
// All timing is relative to state.lab.startedAt ("Start test game").
import { toLocal, signedDistance } from './geo.js';

export const MECHANICS = ['dark', 'fog', 'score', 'beacon', 'clues', 'codes', 'messages'];
export const TICK_MAX_MS = 30000; // longer gaps (phone asleep) don't earn zone time

// --- Game clock --------------------------------------------------------
// A time in lab.json ("at") is either
//   - minutes after the start:  45  or  "+45"   (moves if the start slips)
//   - a clock time on the phone: "21:30"        (fixed, Android network time)
// Clock times before 12:00 count as after midnight (the next day).
// `dayStartMs` = local midnight of the game evening, given by the app.
export function resolveAt(at, startedAt, dayStartMs) {
  if (at == null) return null;
  if (typeof at === 'number') return startedAt == null ? null : startedAt + at * 60000;
  const s = String(at).trim();
  if (s.startsWith('+')) return startedAt == null ? null : startedAt + Number(s.slice(1)) * 60000;
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m || dayStartMs == null) return null;
  const h = Number(m[1]);
  return dayStartMs + ((h < 12 ? h + 24 : h) * 60 + Number(m[2])) * 60000;
}
const atOf = (x) => x.at ?? x.atMin; // atMin = older name for minutes after start
const when = (state, game, x) => resolveAt(atOf(x), state.lab?.startedAt ?? null, game.lab?.dayStartMs);

// Attach lab config to a loaded game (local coordinates, clue→zone lookup).
// opts.dayStartMs: local midnight of the game evening (for "21:30" times).
export function loadLab(game, data, { dayStartMs = null } = {}) {
  const loc = ([lat, lon]) => toLocal(game.origin, lat, lon);
  const zoneOf = (pt) => game.zones.find((z) => signedDistance(pt, z.shape) <= 0)?.id ?? null;
  game.lab = {
    ...data,
    dayStartMs,
    beacon: data.beacon && { ...data.beacon, spots: data.beacon.spots.map(loc) },
    pointZone: Object.fromEntries(game.points.map((p) => [p.id, zoneOf(p.shape.center)])),
  };
  return game;
}

export function initialLab(enabled = {}) {
  return {
    startedAt: null,
    enabled: Object.fromEntries(MECHANICS.map((m) => [m, !!enabled[m]])),
    lastTick: null,
    zoneMs: {},        // zone id -> ms spent inside (only while not dark)
    beaconPeriod: -1,  // last beacon period checked
    beaconHits: 0,
    codesUsed: [],     // code hashes
    answers: {},       // point id -> true (riddle solved)
    attempts: {},      // point id -> wrong answers
  };
}

const on = (state, m) => !!state.lab?.enabled?.[m];
export const elapsedMs = (state, now) => (state.lab?.startedAt == null ? null : Math.max(0, now - state.lab.startedAt));

// --- Shrinking light ---------------------------------------------------
export function isZoneDark(state, game, zoneId, now) {
  if (!game.lab || !on(state, 'dark')) return false;
  const s = game.lab.dark?.find((d) => d.zone === zoneId);
  const at = s && when(state, game, s);
  return at != null && now >= at;
}

// A clue inside a dark zone can't be investigated.
export function isPointLocked(state, game, pointId, now) {
  const z = game.lab?.pointZone?.[pointId];
  return !!z && isZoneDark(state, game, z, now);
}

// --- Beacon ------------------------------------------------------------
export function beaconAt(state, game, now) {
  const b = game.lab?.beacon;
  const e = elapsedMs(state, now);
  if (!b || !on(state, 'beacon') || e == null) return null;
  const period = Math.floor(e / (b.everyMin * 60000));
  return { period, center: b.spots[period % b.spots.length], radius: b.radius, movesInMs: (period + 1) * b.everyMin * 60000 - e };
}

// --- Codes -------------------------------------------------------------
// Codes are stored hashed in lab.json so they can't be read off the file.
export function normCode(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
export function hashCode(s) {
  let h = 2166136261;
  for (const c of 'geogame:' + normCode(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// --- Reducer part ------------------------------------------------------
export function reduceLab(state, action, game) {
  const lab = state.lab ?? initialLab();
  const t = action.t;
  switch (action.type) {
    case 'lab:toggle':
      return { ...state, lab: { ...lab, enabled: { ...lab.enabled, [action.mechanic]: !!action.on } } };
    case 'lab:start':
      return { ...state, lab: { ...initialLab(lab.enabled), startedAt: t, lastTick: t } };
    // Start code read out at the briefing: starts the game clock on this phone.
    case 'lab:startCode': {
      if (!game.lab?.startCode || hashCode(action.code) !== game.lab.startCode) return state;
      return reduceLab(state, { type: 'lab:start', t }, game);
    }
    case 'lab:code': {
      const h = hashCode(action.code);
      const c = game.lab?.codes?.find((x) => x.hash === h);
      if (!c || !on(state, 'codes') || lab.codesUsed.includes(h)) return state;
      return { ...state, lab: { ...lab, codesUsed: [...lab.codesUsed, h] } };
    }
    case 'lab:answer': {
      const clue = game.lab?.clues?.[action.pointId];
      if (!clue || clue.type !== 'riddle' || lab.answers[action.pointId]) return state;
      const ok = clue.answers.some((a) => normCode(a) === normCode(action.answer));
      return ok
        ? { ...state, lab: { ...lab, answers: { ...lab.answers, [action.pointId]: true } } }
        : { ...state, lab: { ...lab, attempts: { ...lab.attempts, [action.pointId]: (lab.attempts[action.pointId] ?? 0) + 1 } } };
    }
    case 'tick': return tick(state, game, t);
    default: return state;
  }
}

function tick(state, game, t) {
  const lab = state.lab;
  if (!game.lab || !lab || lab.startedAt == null) return state;
  const dt = lab.lastTick == null ? 0 : Math.min(Math.max(0, t - lab.lastTick), TICK_MAX_MS);
  const zoneMs = { ...lab.zoneMs };
  if (on(state, 'score')) {
    for (const z of game.zones) {
      if (state.zones[z.id]?.inside && !isZoneDark(state, game, z.id, t)) zoneMs[z.id] = (zoneMs[z.id] ?? 0) + dt;
    }
  }
  // Beacon: when it moves, whoever is inside the old spot scores.
  let { beaconPeriod, beaconHits } = lab;
  const b = beaconAt(state, game, t);
  if (b) {
    if (beaconPeriod >= 0 && b.period > beaconPeriod && state.position) {
      const old = game.lab.beacon.spots[beaconPeriod % game.lab.beacon.spots.length];
      const p = state.position;
      if (Math.hypot(p.x - old.x, p.y - old.y) <= b.radius + 5 && t - p.t < 20000) beaconHits += 1;
    }
    beaconPeriod = b.period;
  }
  return { ...state, lab: { ...lab, lastTick: t, zoneMs, beaconPeriod, beaconHits } };
}

// --- View --------------------------------------------------------------
export function labView(state, game, now) {
  if (!game.lab) return null;
  const lab = state.lab ?? initialLab();
  const L = game.lab;
  const e = elapsedMs(state, now);
  const enabled = lab.enabled;
  const P = L.points ?? {};

  const dark = game.zones.filter((z) => isZoneDark(state, game, z.id, now)).map((z) => z.id);
  const timed = (list) => (list ?? []).map((x, i) => ({ ...x, id: `m${i}`, atMs: when(state, game, x) })).filter((x) => x.atMs != null);
  const nextDark = !enabled.dark ? null : timed(L.dark).filter((d) => d.atMs > now).sort((a, b) => a.atMs - b.atMs)[0];
  const endMs = L.end ? when(state, game, L.end) : null;

  const revealed = game.points.filter((p) => state.investigations[p.id] && now >= state.investigations[p.id].revealAt);
  const codesFound = (L.codes ?? []).filter((c) => lab.codesUsed.includes(c.hash));
  const journal = [];
  if (enabled.clues) for (const p of revealed) { const c = L.clues?.[p.id]; if (c?.type === 'codeword') journal.push({ id: p.id, title: p.title, word: c.word }); }

  const zoneMin = Object.values(lab.zoneMs).reduce((a, b) => a + b, 0) / 60000;
  const score = !enabled.score ? null : Math.round(
    Math.floor(zoneMin * (P.perZoneMinute ?? 1))
    + revealed.length * (P.perClue ?? 10)
    + (enabled.clues ? Object.keys(lab.answers).length * (P.perRiddle ?? 15) : 0)
    + (enabled.beacon ? lab.beaconHits * (L.beacon?.points ?? 20) : 0)
    + (enabled.codes ? codesFound.reduce((a, c) => a + (c.points ?? 0), 0) : 0));

  const messages = !enabled.messages ? [] : timed(L.messages).filter((m) => now >= m.atMs);
  if (endMs != null && now >= endMs) messages.push({ id: 'end', text: L.end.text ?? 'Hra skončila. Vraťte se na místo srazu.' });

  return {
    started: e != null, elapsedMs: e, enabled,
    dark, nextDark: nextDark && { zone: game.zones.find((z) => z.id === nextDark.zone)?.name, inMs: nextDark.atMs - now },
    end: endMs == null ? null : { inMs: endMs - now, place: L.end.place },
    hasStartCode: !!L.startCode,
    beacon: beaconAt(state, game, now), beaconHits: lab.beaconHits,
    score, zoneMin, journal, codesFound, messages,
  };
}

// How a revealed clue reads in the lab (riddle, fake, code word) or null.
export function labClue(state, game, pointId) {
  if (!game.lab || !on(state, 'clues')) return null;
  const c = game.lab.clues?.[pointId];
  if (!c) return null;
  return { ...c, solved: !!state.lab?.answers?.[pointId], attempts: state.lab?.attempts?.[pointId] ?? 0 };
}
