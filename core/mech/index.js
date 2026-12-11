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

// Score parts: { src: points } (outage is in the points log already).
export function mechScore(state, game, now) {
  return {
    contamination: contaminationPoints(state, game),
    places: on(state, 'codes') ? placePoints(state, game, now) : 0,
  };
}

export function mechView(state, game, now) {
  return {
    outage: on(state, 'outage') ? outageView(state, game, now) : null,
    contamination: on(state, 'contamination') ? contaminationView(state, game, now) : null,
    journal: on(state, 'journal') ? journalEntries(state, game, now) : null,
    places: game.points.filter((p) => p.unlock && !isPointHidden(state, game, p)).map((p) => ({ id: p.id, title: p.title })),
    hidden: game.points.filter((p) => isPointHidden(state, game, p)).map((p) => p.id),
  };
}
