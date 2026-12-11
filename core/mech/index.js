// One entry point for the mechanics in this folder, so core/lab.js only
// needs a few one-line hooks: actions, tick, score sources, view.
import { tickOutage, outageView, initialOutage } from './outage.js';
import { tickContamination, contaminationView, contaminationPoints, isContaminated } from './contamination.js';
import { journalEntries, reduceNote } from './journal.js';
import { attachPlaces, isPointHidden, placePoints } from './places.js';

export { isContaminated, isPointHidden, attachPlaces };
export const MECH_MECHANICS = ['outage', 'contamination', 'journal'];
export const MECH_ACTIONS = ['lab:note', 'lab:noteDelete'];
export const initialMech = () => ({ outage: initialOutage(), contamMs: {}, notes: [] });

const on = (state, m) => !!state.lab?.enabled?.[m];

export function reduceMech(state, action) {
  return reduceNote(state, action);
}

// From the lab tick while the game runs.
export function tickMech(state, game, t, dt) {
  let s = state;
  if (on(s, 'outage')) s = tickOutage(s, game, t, dt);
  if (on(s, 'contamination')) s = tickContamination(s, game, t, dt);
  return s;
}

// Score items for the points overview (SCORE_SOURCES in core/lab.js).
// Outage points are one-off entries in the points log already.
export function mechScore(state, game, { now }) {
  const items = [];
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
  const C = m?.contamination, O = m?.outage;
  if (C?.inside) out.push({ kind: 'danger', text: `☢ ZAMOŘENÁ ZÓNA ${C.insideName}! Ztrácíš ${C.perMinute} b/min – odejdi. (ztraceno ${C.lost} b)` });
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
    places: game.points.filter((p) => p.unlock && !isPointHidden(state, game, p)).map((p) => ({ id: p.id, title: p.title })),
    
  };
}
