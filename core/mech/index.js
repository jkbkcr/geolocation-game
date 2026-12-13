// One entry point for the mechanics in this folder, so core/lab.js only
// needs a few one-line hooks: actions, tick, score sources, view.
import { tickOutage, outageView, initialOutage } from './outage.js';
import { tickContamination, contaminationView, contaminationPoints, isContaminated } from './contamination.js';
import { journalEntries, reduceNote } from './journal.js';
import { attachPlaces, isPointHidden, placePoints } from './places.js';
import { attachPaint, paintAt, paintScore, paintView } from './paint.js';
import { itemForCode, reduceItemCode, zoneRate, inventoryView, attachForge, forgeFence, reduceCraft, tickForge, giveRandom, effect } from './inventory.js';
import { attachBoundary, boundaryFence, boundaryView, insideBoundary } from './boundary.js';
import { zoneEarns, isPlaying } from '../lab.js';

export { isContaminated, isPointHidden, itemForCode, reduceItemCode, giveRandom, effect, insideBoundary };

// Called once from loadLab: precompute shapes for the mechanics here.
export function attachMech(game, data) {
  attachPlaces(game, data.codes);
}
export function attachMechAfter(game) {
  attachPaint(game); attachForge(game); attachBoundary(game);
}
export const MECH_MECHANICS = ['boundary', 'outage', 'contamination', 'journal', 'paint', 'inventory'];
export const MECH_ACTIONS = ['lab:note', 'lab:noteDelete', 'lab:craft'];
export const initialMech = () => ({ outage: initialOutage(), contamMs: {}, notes: [], painted: {}, items: [], got: {}, zoneBonusMs: {}, inForge: false, crafting: null, outside: false, outsideCount: 0 });

const on = (state, m) => !!state.lab?.enabled?.[m];

export function reduceMech(state, action, game) {
  if (action.type === 'lab:craft') return reduceCraft(state, game, action);
  return reduceNote(state, action);
}

// From the lab tick while the game runs.
export function tickMech(state, game, t, dt) {
  let s = state;
  if (on(s, 'outage')) s = tickOutage(s, game, t, dt);
  if (on(s, 'contamination')) s = tickContamination(s, game, t, dt);
  if (on(s, 'inventory')) s = tickForge(s, game, t, dt);
  // Items (e.g. the sword): zones pay faster. The extra is kept apart so the
  // overview shows it as its own line.
  const rate = zoneRate(s, game);
  if (rate !== 1 && on(s, 'score')) {
    const bonus = { ...(s.lab.zoneBonusMs ?? {}) };
    for (const z of game.zones) if (s.zones[z.id]?.inside && zoneEarns(s, game, z.id, t)) bonus[z.id] = (bonus[z.id] ?? 0) + dt * (rate - 1);
    s = { ...s, lab: { ...s.lab, zoneBonusMs: bonus } };
  }
  return s;
}

// After every position fix (core/state.js): paint zones, forge, boundary.
export function onPositionMech(state, game) {
  if (!game.lab || !state.lab || !state.position) return state;
  let s = state;
  if (on(s, 'inventory')) s = forgeFence(s, game);
  if (!isPlaying(s, game, s.position.t)) return s;
  if (on(s, 'boundary')) s = boundaryFence(s, game);
  if (on(s, 'paint') && !(on(s, 'boundary') && s.lab.outside)) s = paintAt(s, game, s.position, s.position.accuracy ?? 0);
  return s;
}

// Score items for the points overview (SCORE_SOURCES in core/lab.js).
// Outage points are one-off entries in the points log already.
export function mechScore(state, game, { now }) {
  const items = [];
  if (on(state, 'paint')) items.push(...paintScore(state, game));
  const bonusMin = Object.values(state.lab?.zoneBonusMs ?? {}).reduce((a, b) => a + b, 0) / 60000;
  const bonus = Math.floor(bonusMin * (game.lab?.points?.perZoneMinute ?? 1));
  if (bonus) items.push({ src: 'item', pts: bonus, label: 'Rychlejší body v zónách' });
  const c = contaminationPoints(state, game);
  if (c) items.push({ src: 'contamination', pts: c, label: 'Čas v zamořené zóně' });
  if (on(state, 'codes')) {
    for (const p of game.points) {
      const inv = state.investigations?.[p.id];
      if (p.unlock && !isPointHidden(state, game, p) && inv && now >= inv.revealAt) items.push({ src: 'place', pts: p.points ?? 0, label: p.title, t: inv.revealAt });
    }
  }
  return items;
}

// Text warnings for the bar over the map.
const mmss = (ms) => { const s = Math.max(0, Math.round((ms ?? 0) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function mechAlerts(m) {
  const out = [];
  const C = m?.contamination, O = m?.outage, B = m?.boundary, F = m?.inventory?.forge;
  if (B?.outside) out.push({ kind: 'danger', text: `🚧 JSI MIMO HERNÍ ÚZEMÍ${B.distance ? ` (${B.distance} m za hranicí)` : ''}! Vrať se zpátky.` });
  if (F?.crafting) out.push({ kind: F.inside ? 'info' : 'warn', text: F.inside
    ? `⚒ Kuješ ${F.crafting.makes?.name ?? ''}: ${Math.round(F.crafting.progress * 100)} % – zůstaň v kovárně`
    : `⚒ Kování přerušeno – vrať se do kovárny (${Math.round(F.crafting.progress * 100)} %)` });
  else if (F?.inside) out.push({ kind: 'info', text: '⚒ Jsi v kovárně – otevři Inventář a vykuj si předmět' });
  if (C?.inside) out.push(C.protected
    ? { kind: 'warn', text: `😷 Zamořená zóna ${C.insideName} – plynová maska tě chrání` }
    : { kind: 'danger', text: `☢ ZAMOŘENÁ ZÓNA ${C.insideName}! Ztrácíš ${C.perMinute} b/min – odejdi. (ztraceno ${C.lost} b)` });
  if (O?.active) out.push({ kind: O.progress > 0 ? 'warn' : 'danger', text: O.progress > 0
    ? `⚠ Opravuješ poruchu: ${Math.round(O.progress * 100)} % – zůstaň v zóně ${O.zoneName}`
    : `⚠ PORUCHA v zóně ${O.zoneName}! Dojdi tam do ${mmss(O.endsInMs)}, jinak −${O.penalty} b.` });
  else if (O?.justFixed) out.push({ kind: 'info', text: '✓ Porucha opravena.' });
  if (C?.zones.length && !C.inside) out.push({ kind: 'warn', text: `☢ Zamořeno: ${C.names.join(', ')} – ještě ${mmss(C.endsInMs)}` });
  return out;
}

export function mechView(state, game, now) {
  return {
    outage: on(state, 'outage') ? outageView(state, game, now) : null,
    contamination: on(state, 'contamination') ? contaminationView(state, game, now) : null,
    journal: on(state, 'journal') ? journalEntries(state, game, now) : null,
    paint: on(state, 'paint') ? paintView(state, game) : null,
    inventory: on(state, 'inventory') ? inventoryView(state, game) : null,
    boundary: on(state, 'boundary') ? boundaryView(state, game) : null,
    compass: !!effect(state, game, 'compass'),
    places: game.points.filter((p) => p.unlock && !isPointHidden(state, game, p)).map((p) => ({ id: p.id, title: p.title })),
    
  };
}
