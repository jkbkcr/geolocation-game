// Investigate rules and read-only views of the state (selectors).
import { isPointLocked, lockReason, labView } from './lab.js';
import { effect } from './mech/index.js';
import { dist } from './geo.js';
import { isPointHidden } from './mech/places.js';

export const RECENT_REVEAL_MS = 60000;

// GUESS: once started, an investigation finishes even if you walk away.
export function canInvestigate(state, game, pointId, now = 0) {
  const point = game.points.find((p) => p.id === pointId);
  if (!point || isPointHidden(state, game, point)) return false;
  if (state.investigations[pointId]) return false;
  if (isPointLocked(state, game, pointId, now)) return false;
  return atPoint(state, game, point);
}

// Standing at the clue: inside its radius, or with a Lupa (lab item effect
// clueReach) within that many metres of it.
export function atPoint(state, game, point) {
  if (state.points[point.id]?.inside) return true;
  const reach = game.lab && state.lab ? effect(state, game, 'clueReach') : null;
  return !!reach && !!state.position && dist(state.position, point.shape.center) <= reach;
}

export function investigationStatus(state, pointId, now) {
  const inv = state.investigations[pointId];
  if (!inv) return { status: 'none' };
  if (now >= inv.revealAt) return { status: 'revealed' };
  return { status: 'pending', remainingMs: inv.revealAt - now };
}

// What the UI needs, computed from state at time `now`.
export function view(state, game, now) {
  // Zone clues of zones that take part this game stay out of everything.
  const points = game.points.filter((p) => !isPointHidden(state, game, p));
  const activeZones = game.zones.filter((z) => state.zones[z.id]?.inside).map((z) => z.id);

  // The point you're standing in, else one still counting down, else one
  // revealed in the last minute (so the text doesn't vanish if you walked on).
  const here = points.find((p) => atPoint(state, game, p));
  const pending = points.find((p) => investigationStatus(state, p.id, now).status === 'pending');
  const recent = points.find((p) => {
    const inv = state.investigations[p.id];
    return inv && now >= inv.revealAt && now - inv.revealAt < RECENT_REVEAL_MS;
  });
  const focus = here ?? pending ?? recent ?? null;

  const found = points
    .filter((p) => investigationStatus(state, p.id, now).status === 'revealed')
    .map((p) => ({ id: p.id, title: p.title, text: p.text, at: state.investigations[p.id].revealAt }));

  return {
    activeZones,
    focus: focus && {
      id: focus.id,
      title: focus.title,
      canInvestigate: canInvestigate(state, game, focus.id, now),
      locked: isPointLocked(state, game, focus.id, now),
      lockReason: lockReason(state, game, focus.id, now), // lab: notStarted | paused | ended | dark
      ...investigationStatus(state, focus.id, now),
    },
    found,
    total: points.length,
    hidden: game.points.filter((p) => !points.includes(p)).map((p) => p.id),
    lab: labView(state, game, now),
  };
}
