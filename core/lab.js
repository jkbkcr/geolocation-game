// Experimental mechanics ("lab"), all offline. Pure functions only.
// Active only when the app is opened with ?lab and data/lab.json is loaded
// (game.lab is then set). Each mechanic has an on/off switch in state.lab.enabled.
// All timing is relative to state.lab.startedAt ("Start test game").
import { toLocal, signedDistance } from './geo.js';
import { MECH_ACTIONS, initialMech, reduceMech, tickMech, mechScore, mechView, mechAlerts, attachMech, attachMechAfter, giveRandom, giveItem, effect, insideBoundary, isPointHidden, inactiveZones, isZoneActive } from './mech/index.js';

// 'dark' (zones going dark) is switched off for now (Jakub, 2026-12-13): the code stays,
// lab.json has no dark config and the switch isn't offered.
export const MECHANICS = ['fog', 'score', 'beacon', 'boundary', 'outage', 'zonetypes', 'journal', 'inventory', 'quests', 'events', 'zoneclues', 'forest', 'messages'];
export const TICK_MAX_MS = 30000; // longer gaps (phone asleep) don't earn zone time

// --- Game clock --------------------------------------------------------
// The organiser starts, pauses, resumes and ends the game (menu or codes).
// "Game time" = minutes since the start, frozen while paused.
//
// Every timed thing in lab.json is a schedule: { at, every?, duration? }
//   at:       45 or "+45"  = minutes of game time (shifts with start/pause)
//             "21:30"      = fixed phone clock time (before 12:00 = after midnight)
//   every:    repeat every N minutes after `at` (optional)
//   duration: each occurrence lasts N minutes (optional, e.g. a dark zone)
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

const isFixed = (at) => typeof at === 'string' && /^\d{1,2}:\d{2}$/.test(at.trim());

export function labStatus(state) {
  const l = state.lab;
  if (!l || l.startedAt == null) return 'idle';
  if (l.endedAt != null) return 'ended';
  if (l.pausedAt != null) return 'paused';
  return 'running';
}

// Game time in ms since start (pause-aware), or null before the start.
export function gameMs(state, now) {
  const l = state.lab;
  if (!l || l.startedAt == null) return null;
  return Math.max(0, (l.endedAt ?? l.pausedAt ?? now) - l.startedAt);
}

// Like gameMs but negative while waiting for a start set in the future
// (lab.startAt = "19:00": every phone's clock starts at the same moment).
function rawGameMs(state, now) {
  const l = state.lab;
  if (!l || l.startedAt == null) return null;
  return (l.endedAt ?? l.pausedAt ?? now) - l.startedAt;
}
export const waitingMs = (state, now) => { const r = rawGameMs(state, now); return r != null && r < 0 ? -r : 0; };

// --- One seed for the whole game ----------------------------------------
// Everything random in the lab (beacon places, random dark order, other
// mechanics) draws from gameRng. Same seed + same key = same numbers on
// every phone, offline. No seed: a random 4-digit key drawn at start (shown
// in the menu; type it into settings to replay the same game).
// The fallback is fixed when the game starts (state.lab.seed), so a pause
// (which shifts startedAt) doesn't reshuffle beacons, dark zones and outages.
export function gameSeed(state, game) {
  const s = game.lab?.seed ?? game.lab?.beacon?.seed;
  return s ? String(s) : String(state.lab?.seed ?? state.lab?.startedAt ?? 0);
}
// A random four-digit game key (seed)
export function newSeed(t, prev = '') { return String(1000 + Math.floor(rng(`seed:${t}:${prev}`)() * 9000)); }
export function gameRng(state, game, key) { return rng(`${gameSeed(state, game)}:${key}`); }

// Where we are in a schedule: occurrence index k (-1 = not yet), whether one
// is active (within `duration`), and ms until the next one / until it ends.
export function occurrence(spec, state, game, now) {
  if (!spec || spec.at == null) return null;
  let pos, base;
  if (isFixed(spec.at)) {
    pos = now; base = resolveAt(spec.at, null, game.lab?.dayStartMs);
  } else {
    pos = rawGameMs(state, now); base = resolveAt(spec.at, 0, null);
  }
  if (pos == null || base == null) return null;
  const every = spec.every ? spec.every * 60000 : null;
  const dur = spec.duration ? spec.duration * 60000 : null;
  if (pos < base) return { k: -1, active: false, nextInMs: base - pos };
  const k = every ? Math.floor((pos - base) / every) : 0;
  const last = base + k * (every ?? 0);
  const active = dur != null && pos - last < dur;
  // sinceMs: how long ago (real time) this occurrence started (for "came at 19:42")
  return { k, active, sinceMs: pos - last, endsInMs: active ? dur - (pos - last) : null, nextInMs: every ? last + every - pos : null };
}

// Game time (ms since start) when occurrence k of a schedule begins.
export function occurrenceStartGameMs(spec, state, game, k) {
  const base = isFixed(spec.at) ? resolveAt(spec.at, null, game.lab?.dayStartMs) - (state.lab?.startedAt ?? 0) : resolveAt(spec.at, 0, null);
  return base + k * (spec.every ?? 0) * 60000;
}

// Look at the game as it is at game time g (for "which zone is busy then").
export function atGameMs(state, g) {
  return [{ ...state, lab: { ...state.lab, pausedAt: null, endedAt: null } }, (state.lab?.startedAt ?? 0) + g];
}

// Zones that are dark at any moment between game times g0 and g1.
export function darkZonesIn(state, game, g0, g1) {
  const out = new Set();
  for (let g = g0; g <= g1; g += 60000) {
    const [s, now] = atGameMs(state, g);
    const z = darkNow(s, game, now)?.zone;
    if (z) out.add(z);
  }
  return [...out];
}

// Attach lab config to a loaded game (local coordinates, clue→zone lookup).
// opts.dayStartMs: local midnight of the game evening (for "21:30" times).
export function loadLab(game, data, { dayStartMs = null } = {}) {
  const loc = ([lat, lon]) => toLocal(game.origin, lat, lon);
  attachMech(game, data); // zone clues (core/mech/)
  const zoneOf = (pt) => game.zones.find((z) => signedDistance(pt, z.shape) <= 0)?.id ?? null;
  game.lab = {
    ...data,
    dayStartMs,
    beacon: data.beacon && { ...data.beacon, spots: data.beacon.spots.map(loc) },
    pointZone: Object.fromEntries(game.points.map((p) => [p.id, zoneOf(p.shape.center)])),
  };
  attachMechAfter(game); // paint cells, forge, boundary (core/mech/)
  return game;
}

export function initialLab(enabled = {}) {
  return {
    startedAt: null,
    seed: null,        // random seed of this game when lab.json has none (set at start)
    pausedAt: null,
    endedAt: null,
    enabled: Object.fromEntries([...new Set([...MECHANICS, ...Object.keys(enabled)])].map((m) => [m, !!enabled[m]])),
    lastTick: null,
    visited: {},       // zone id -> when its first-visit points were paid
    beaconPeriod: -1,  // last beacon occurrence checked
    beaconHits: 0,
    beaconShift: 0,    // debug "move beacon now" presses
    log: [],           // points events: { t, src, pts, label } (see addPoints)
    ...initialMech(),  // outage, notes, items (core/mech/)
  };
}

const on = (state, m) => !!state.lab?.enabled?.[m];
export const elapsedMs = gameMs;

// --- Zones going dark (rotation) -----------------------------------------
// dark: { at, every, duration, zones: [...] }: every `every` minutes the next
// zone in the list goes dark for `duration` minutes, then lights up again.
export function darkNow(state, game, now) {
  const d = game.lab?.dark;
  if (!d || !on(state, 'dark') || labStatus(state) === 'idle') return null;
  const o = occurrence(d, state, game, now);
  if (!o) return null;
  const zones = d.zones?.length ? d.zones : game.zones.map((z) => z.id);
  // order "random": each occurrence picks a zone from the seed (never the same twice in a row)
  const pick = (k) => {
    if (k < 0 || zones.length < 2) return zones[0];
    const prev = k > 0 ? pick(k - 1) : null;
    const rest = zones.filter((z) => z !== prev);
    return rest[Math.floor(gameRng(state, game, `dark:${k}`)() * rest.length)];
  };
  return {
    zone: o.active ? pick(o.k) : null,
    backInMs: o.endsInMs,
    next: { zone: pick(o.k + 1), inMs: o.nextInMs },
  };
}

export function isZoneDark(state, game, zoneId, now) {
  return darkNow(state, game, now)?.zone === zoneId;
}

// --- Scheduled end ------------------------------------------------------
// lab.json end.at: the real moment the game ends (ms), or null if not yet.
export function scheduledEndAt(state, game, now) {
  const e = game.lab?.end;
  if (!e || e.at == null || labStatus(state) !== 'running') return null;
  const o = occurrence({ at: e.at }, state, game, now);
  return o && o.k >= 0 ? now - o.sinceMs : null;
}

// Is the game being played right now? (started, not waiting for the start
// time, not paused, not over). Points, painting and clues only count then.
export function isPlaying(state, game, now) {
  return labStatus(state) === 'running' && now >= state.lab.startedAt && scheduledEndAt(state, game, now) == null;
}

// Why a clue can't be investigated now (null = it can): the game isn't
// running (not started / waiting / paused / over) or its zone is dark.
export function lockReason(state, game, pointId, now) {
  if (!game.lab) return null;
  if (!isPlaying(state, game, now)) {
    const st = labStatus(state);
    return st === 'idle' || waitingMs(state, now) > 0 ? 'notStarted' : st === 'paused' ? 'paused' : 'ended';
  }
  if (state.lab?.dead != null) return 'dead'; // killed by a troll: revive in the Kaple first
  const z = game.lab.pointZone?.[pointId];
  return z && isZoneDark(state, game, z, now) && !effect(state, game, 'darkWorks') ? 'dark' : null;
}
export const isPointLocked = (state, game, pointId, now) => lockReason(state, game, pointId, now) != null;

// --- Beacon ------------------------------------------------------------
export function beaconAt(state, game, now) {
  const b = game.lab?.beacon;
  if (!b || !on(state, 'beacon') || labStatus(state) === 'idle') return null;
  const o = occurrence({ at: b.at ?? 0, every: b.every ?? b.everyMin }, state, game, now);
  if (!o || o.k < 0) return null;
  const n = Math.max(1, Math.round(b.count ?? 1));
  const centers = Array.from({ length: n }, (_, i) => beaconSpot(state, game, o.k, i));
  // Detector: where the beacon goes next
  const next = effect(state, game, 'detector') ? Array.from({ length: n }, (_, i) => beaconSpot(state, game, o.k + 1, i)) : null;
  return { period: o.k, center: centers[0], centers, next, radius: b.radius, movesInMs: o.nextInMs };
}

// Where the beacon stands in occurrence k: a random place on a street/path
// inside the game boundary (without one, within areaRadius m of the square).
// Same seed = same places on every phone.
export function beaconSpot(state, game, k, i = 0) {
  const b = game.lab.beacon;
  const shift = state.lab?.beaconShift ?? 0; // "move now" button presses
  return areaSpot(game, b.areaRadius ?? 600, gameRng(state, game, `beacon:${k}:${i}:${shift}`));
}

// Inside the game boundary (hranice) when there is one, else within R m of the square.
export function areaSpot(game, R, rnd) {
  const hasB = !!game.lab.boundary?.shape;
  const ok = (p) => (hasB ? insideBoundary(game, p) : Math.hypot(p.x, p.y) <= R);
  const segs = (game.lab.roadSegs ?? []).filter((g) => ok({ x: g.mx, y: g.my }));
  const total = segs.reduce((a, g) => a + g.len, 0);
  if (total > 0) {
    let p;
    for (let i = 0; i < 200; i++) { // long segments can stick out of the area: retry
      let r = rnd() * total;
      const g = segs.find((s) => (r -= s.len) <= 0) ?? segs[segs.length - 1];
      const t = rnd();
      p = { x: g.ax + (g.bx - g.ax) * t, y: g.ay + (g.by - g.ay) * t };
      if (ok(p)) break;
    }
    return p;
  }
  // No street data yet: anywhere inside the boundary (or the circle)
  const pts = hasB ? game.lab.boundary.shape.points : null;
  let p;
  for (let i = 0; i < 100; i++) {
    if (pts) {
      const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
      p = { x: Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)), y: Math.min(...ys) + rnd() * (Math.max(...ys) - Math.min(...ys)) };
    } else {
      const a = rnd() * 2 * Math.PI, d = Math.min(R, 450) * Math.sqrt(rnd());
      p = { x: d * Math.cos(a), y: d * Math.sin(a) };
    }
    if (ok(p)) break;
  }
  return p;
}

// Street/path segments from the offline basemap (same local coordinates),
// so "area" beacons land where people can walk, not in houses or the river.
export function attachRoads(game, basemap) {
  if (!game.lab || !basemap?.roads) return game;
  const segs = [];
  for (const r of basemap.roads) {
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const [ax, ay, bx, by] = r.p.slice(i, i + 4);
      const len = Math.hypot(bx - ax, by - ay);
      if (len > 0) segs.push({ ax, ay, bx, by, len, mx: (ax + bx) / 2, my: (ay + by) / 2 });
    }
  }
  game.lab.roadSegs = segs;
  return game;
}

// Small seeded random generator (same seed -> same numbers on every phone).
function rng(str) {
  let h = 1779033703 ^ str.length;
  for (const c of str) { h = Math.imul(h ^ c.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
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
    case 'lab:start': { // also restart: clears time, points and codes
      // lab.startAt "19:00": the clock starts at that phone time on every phone
      const fixed = isFixed(game.lab?.startAt) ? resolveAt(game.lab.startAt, null, game.lab.dayStartMs) : null;
      // Pressed by hand after that time: start now from 0. The automatic start
      // (action.auto) and phones opened a little late keep the shared clock.
      const at = fixed != null && (fixed > t || (action.auto && fixed > t - 2 * 3600000)) ? fixed : t;
      // Keep the seed picked (and previewed) before the start
      return { ...state, lab: { ...initialLab(lab.enabled), startedAt: at, seed: lab.seed ?? newSeed(at), lastTick: Math.max(t, at) } };
    }
    case 'lab:reroll': // before the start: new random layout (zones, clues, event) to preview
      return lab.startedAt == null ? { ...state, lab: { ...lab, seed: newSeed(t, lab.seed) } } : state;
    case 'lab:timeShift': // test: game time jumps ahead by ms (the ⏩ ×20 button), then a normal tick
      if (labStatus(state) === 'paused') return { ...state, lab: { ...lab, startedAt: lab.startedAt - action.ms } };
      return labStatus(state) === 'running' ? tick({ ...state, lab: { ...lab, startedAt: lab.startedAt - action.ms } }, game, t) : state;
    case 'lab:beaconMove': // debug: jump the beacon to a new place right now
      return { ...state, lab: { ...state.lab, beaconShift: (state.lab.beaconShift ?? 0) + 1 } };
    case 'lab:pause':
      return labStatus(state) === 'running' ? { ...state, lab: { ...lab, pausedAt: t } } : state;
    case 'lab:resume': // shift the start so game time continues where it stopped
      return labStatus(state) === 'paused'
        ? { ...state, lab: { ...lab, startedAt: lab.startedAt + (t - lab.pausedAt), pausedAt: null, lastTick: t } } : state;
    case 'lab:end':
      return labStatus(state) === 'running' || labStatus(state) === 'paused' ? { ...state, lab: { ...lab, endedAt: lab.pausedAt ?? t, pausedAt: null } } : state;
    case 'lab:give': { // debug / organiser: add an item from the Inventář
      if (!on(state, 'inventory')) return state;
      return giveItem(state, game, action.id, t, 'přidáno ručně');
    }
    case 'tick': return tick(state, game, t);
    default: return MECH_ACTIONS.includes(action.type) ? reduceMech(state, action, game) : state;
  }
}

// Lab tick. When the scheduled end (lab.json end.at) has passed, count up to
// that moment and then end the game for real (no more points after it).
function tick(state, game, t) {
  if (!game.lab || labStatus(state) !== 'running') return state;
  const endAt = scheduledEndAt(state, game, t);
  if (endAt == null) return tickTo(state, game, t);
  const s = endAt > (state.lab.lastTick ?? -Infinity) ? tickTo(state, game, endAt) : state;
  return { ...s, lab: { ...s.lab, endedAt: Math.max(endAt, s.lab.startedAt) } };
}

function tickTo(state, game, t) {
  const lab = state.lab;
  if (t < lab.startedAt) return state; // waiting for a fixed start time
  const dt = lab.lastTick == null ? 0 : Math.min(Math.max(0, t - Math.max(lab.lastTick, lab.startedAt)), TICK_MAX_MS);
  // Beacon: when it moves, whoever is inside the old spot scores.
  let { beaconPeriod, beaconHits } = lab, caught = false;
  const b = beaconAt(state, game, t);
  if (b) {
    if (beaconPeriod >= 0 && b.period > beaconPeriod && state.position) {
      const p = state.position;
      const n = b.centers.length;
      const hit = Array.from({ length: n }, (_, i) => beaconSpot(state, game, beaconPeriod, i))
        .some((c) => Math.hypot(p.x - c.x, p.y - c.y) <= b.radius + 5);
      if (hit && t - p.t < 20000 && !isOutside(state) && lab.dead == null) { beaconHits += 1; caught = true; }
    }
    beaconPeriod = b.period;
  }
  // Závěr: when the end is near, remember from which game time points count more.
  let finalGameMs = lab.finalGameMs;
  if (finalGameMs == null && game.lab.final?.minutes > 0 && game.lab.end?.at != null) {
    const o = occurrence({ at: game.lab.end.at }, state, game, t);
    const g = gameMs(state, t);
    if (o && o.k < 0 && g != null) finalGameMs = g + o.nextInMs - game.lab.final.minutes * 60000;
  }
  let out = { ...state, lab: { ...lab, lastTick: t, beaconPeriod, beaconHits, finalGameMs, finalMultiplier: game.lab.final?.mult ?? 2 } };
  if (caught) out = addPoints(out, 'beacon', game.lab.beacon.points ?? 20, 'Chycený maják', t);
  // Item from the beacon: beacon.itemChance % (default 50). Its own random
  // number per beacon, so it never shifts beacon places, zones or items.
  if (caught && gameRng(state, game, `beaconDrop:${beaconPeriod}`)() * 100 < (game.lab.beacon.itemChance ?? 50)) out = giveRandom(out, game, 'base', `beaconItem:${beaconPeriod}`, t, 'maják'); // inventory
  out = clueDrops(out, game, t);
  return tickMech(out, game, t, dt); // outage, forest, zone types…
}

// Explored clue: either a random base item (clueItemChance %, default 50) or
// a recipe you don't know yet (the rest; an item if you know them all).
// Once per clue, own seeded roll per clue (doesn't shift other randomness).
function clueDrops(state, game, t) {
  if (!on(state, 'inventory')) return state;
  const done = state.lab.clueDrops ?? [];
  const fresh = game.points.filter((p) => !done.includes(p.id) && state.investigations?.[p.id] && t >= state.investigations[p.id].revealAt);
  if (!fresh.length) return state;
  let s = { ...state, lab: { ...state.lab, clueDrops: [...done, ...fresh.map((p) => p.id)] } };
  for (const p of fresh) {
    const item = gameRng(state, game, `clueDrop:${p.id}`)() * 100 < (game.lab.clueItemChance ?? 50);
    const learned = item ? s : clueRecipe(s, game, p, t);
    s = learned !== s ? learned : giveRandom(s, game, 'base', `clueItem:${p.id}`, t, `indicie ${p.title}`);
  }
  return s;
}

// A recipe you don't know yet, picked by the game seed.
function clueRecipe(state, game, p, t) {
  const R = game.lab?.forge?.recipes ?? [];
  if (!on(state, 'zonetypes') || !R.length) return state;
  const known = state.lab.known ?? [];
  const left = R.map((r, i) => i).filter((i) => !R[i].start && !known.includes(i));
  if (!left.length) return state;
  const i = left[Math.floor(gameRng(state, game, `clueRecipePick:${p.id}`)() * left.length)];
  const d = (game.lab.items ?? []).find((x) => x.id === R[i].makes);
  return addPoints({ ...state, lab: { ...state.lab, known: [...known, i] } }, 'item', 0, `📜 Indicie tě naučila recept: ${d?.icon ?? ''} ${d?.name ?? R[i].makes}`, t);
}

// Does time in this zone earn points now? (Other mechanics add conditions here.)
// Out of the game boundary nothing pays (the warning tells the player why).
export function zoneEarns(state, game, zoneId, t) {
  return (!isZoneDark(state, game, zoneId, t) || !!effect(state, game, 'darkWorks')) // Svítilna
    && !isOutside(state);
}
const isOutside = (state) => on(state, 'boundary') && !!state.lab?.outside;

// --- Points ------------------------------------------------------------
// One-off points go into state.lab.log; continuous ones (time in zones) are
// computed. Every source shows up in the points overview by its `src`.
export const SRC_LABELS = {
  zone: 'Navštívené zóny', clue: 'Prozkoumané indicie', beacon: 'Maják', quest: 'Výpravy', event: 'Událost', forest: 'Les',
  market: 'Tržiště', outage: 'Kletby', item: 'Předměty',
};
export function addPoints(state, src, pts, label, t) {
  const lab = state.lab ?? initialLab();
  const m = pts > 0 ? finalMult(state, t) : 1; // last minutes: gains count more
  const e = m > 1 ? { t, src, pts: Math.round(pts * m), label: `${label} (×${m} závěr)` } : { t, src, pts, label };
  return { ...state, lab: { ...lab, log: [...(lab.log ?? []), e] } };
}
// Závěr (lab.json "final": { minutes: 10, mult: 2 }): multiplier at time t.
export function finalMult(state, t) {
  const f = state.lab?.finalGameMs, g = t != null ? gameMs(state, t) : null;
  return f != null && g != null && g >= f ? state.lab.finalMultiplier ?? 2 : 1;
}
// Computed sources: (state, game, ctx) => [{ src, pts, label?, t? }]. Other
// mechanics can push their own (e.g. Lovecká zbroj points for time in the forest).
export const SCORE_SOURCES = [
  (state, game, { P, now }) => game.points.filter((p) => state.investigations?.[p.id] && now >= state.investigations[p.id].revealAt)
    .map((p) => { const t = state.investigations[p.id].revealAt, m = finalMult(state, t);
      return { src: 'clue', pts: Math.round((P.perClue ?? 10) * m), label: m > 1 ? `${p.title} (×${m} závěr)` : p.title, t }; }),
  mechScore, // continuous points of the mechanics (core/mech/)
];

export function pointsOverview(state, game, now) {
  const lab = state.lab ?? initialLab();
  const enabled = lab.enabled ?? {};
  const P = game.lab?.points ?? {};
  const items = [...SCORE_SOURCES.flatMap((f) => f(state, game, { enabled, P, now }) ?? []), ...(lab.log ?? [])];
  const by = {};
  for (const it of items) {
    const b = (by[it.src] ??= { src: it.src, label: SRC_LABELS[it.src] ?? it.src, pts: 0, count: 0 });
    b.pts += it.pts; b.count += 1;
  }
  const total = Object.values(by).reduce((a, b) => a + b.pts, 0);
  const log = items.filter((i) => i.t != null).sort((a, b) => b.t - a.t);
  return { total, bySrc: Object.values(by).sort((a, b) => b.pts - a.pts), log };
}

// --- View --------------------------------------------------------------
export function labView(state, game, now) {
  if (!game.lab) return null;
  const lab = state.lab ?? initialLab();
  const L = game.lab;
  const e = elapsedMs(state, now);
  const enabled = lab.enabled;
  const P = L.points ?? {};

  const status = labStatus(state);
  const dn = darkNow(state, game, now);
  const dark = dn?.zone ? [dn.zone] : [];
  const zoneName = (id) => game.zones.find((z) => z.id === id)?.name ?? id;
  const endO = L.end ? occurrence(L.end, state, game, now) : null;
  const ended = status === 'ended' || (endO && endO.k >= 0);
  const revealed = game.points.filter((p) => state.investigations[p.id] && now >= state.investigations[p.id].revealAt);

  const points = pointsOverview(state, game, now);
  // Before the start (waiting for "Začátek hry v"): nothing of the game shows yet
  const waiting = waitingMs(state, now) > 0;
  const mech = waiting ? { places: [] } : mechView(state, game, now);
  const score = !enabled.score ? null : points.total;

  // Messages: every occurrence pops up once (id includes the repetition).
  const messages = [];
  if (enabled.messages) (L.messages ?? []).forEach((m, i) => {
    const o = occurrence(m, state, game, now);
    // Every past repetition goes to the message history (newest last)
    if (o && o.k >= 0) {
      const every = (m.every ?? 0) * 60000;
      for (let k = Math.max(0, o.k - 50); k <= o.k; k++) {
        messages.push({ id: `m${i}-${k}`, text: m.text, image: m.image, at: now - o.sinceMs - (o.k - k) * every });
      }
    }
  });
  // This game's random event: told at the start as a message (closable with ✕,
  // stays in Přehled › Události a zprávy)
  const E = mech.event;
  if (E && lab.startedAt != null && !waiting) messages.push({ id: `event-${lab.startedAt}`, text: `${E.icon ?? '❗'} Událost této hry: ${E.name} (od ${E.startMin}. minuty) – ${E.text}`, at: lab.startedAt });
  if (ended) messages.push({ id: `end-${lab.startedAt}`, text: L.end?.text ?? 'Hra skončila. Vraťte se na místo srazu.', at: lab.endedAt ?? now });
  messages.sort((a, b) => a.at - b.at);

  // Inside a zone: its name, points earned there, whether it pays now.
  const here = game.zones.filter((z) => state.zones?.[z.id]?.inside && isZoneActive(state, game, z.id)).map((z) => ({
    id: z.id, name: z.name, color: z.color,
    visited: enabled.score && P.perZoneVisit > 0 ? lab.visited?.[z.id] != null : null, // first-visit points taken
    dead: state.lab?.dead != null,
    earning: status === 'running' && enabled.score && zoneEarns(state, game, z.id, now),
    dark: dark.includes(z.id),
  }));
  let walked = 0;
  for (let i = 1; i < (state.trail?.length ?? 0); i++) walked += Math.hypot(state.trail[i][0] - state.trail[i - 1][0], state.trail[i][1] - state.trail[i - 1][1]);
  const stats = {
    playedMs: e, walkedM: Math.round(walked), clues: revealed.length, cluesTotal: game.points.filter((p) => !isPointHidden(state, game, p)).length,
    zones: Object.keys(lab.visited ?? {}).length, zonesTotal: game.zones.length - inactiveZones(state, game).length,
    beacons: lab.beaconHits,
  };

  return {
    fog: { radius: Math.max(L.fog?.radius ?? 80, effect(state, game, 'fogRadius') ?? 0), trail: L.fog?.trail ?? 40 }, // Lucerna
    started: e != null, status, ended: !!ended, elapsedMs: e, enabled, waitingMs: waitingMs(state, now), finalMult: status === 'running' ? finalMult(state, now) : 1,
    here: waiting ? [] : here, alerts: status === 'running' && !waiting ? mechAlerts(mech) : [], points, stats, seed: game.lab.seed || game.lab.beacon?.seed || state.lab?.seed || '',
    dark: waiting ? [] : dark,
    inactive: inactiveZones(state, game), // zones that are only a clue this game
    darkInfo: !waiting && dn && { zone: dn.zone && zoneName(dn.zone), backInMs: dn.backInMs, next: dn.next.inMs != null ? { zone: zoneName(dn.next.zone), inMs: dn.next.inMs } : null },
    end: endO && endO.k < 0 ? { inMs: endO.nextInMs, place: L.end.place } : null,
    // Meeting point (end.placeAt): shown on the map once the game is over
    endPlace: L.end?.placeAt ? { ...toLocal(game.origin, L.end.placeAt[0], L.end.placeAt[1]), name: L.end.place ?? 'Místo srazu', show: !!ended } : null,
    beacon: waiting ? null : beaconAt(state, game, now), beaconHits: lab.beaconHits,
    score, messages, mech,
  };
}

