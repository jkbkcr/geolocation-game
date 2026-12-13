// Investigate rules and read-only views of the state (selectors).
import { isPointLocked, lockReason, labView } from './lab.js';
import { isPointHidden } from './mech/places.js';

export const RECENT_REVEAL_MS = 60000;

// GUESS: once started, an investigation finishes even if you walk away.
export function canInvestigate(state, game, pointId, now = 0) {
  const point = game.points.find((p) => p.id === pointId);
  if (!point || isPointHidden(state, game, point)) return false;
  if (state.investigations[pointId]) return false;
  if (isPointLocked(state, game, pointId, now)) return false;
  return !!state.points[pointId]?.inside;
}

export function investigationStatus(state, pointId, now) {
  const inv = state.investigations[pointId];
  if (!inv) return { status: 'none' };
  if (now >= inv.revealAt) return { status: 'revealed' };
  return { status: 'pending', remainingMs: inv.revealAt - now };
}

// What the UI needs, computed from state at time `now`.
export function view(state, game, now) {
  // Places unlocked by codes stay out of everything until their code is entered.
  const points = game.points.filter((p) => !isPointHidden(state, game, p));
  const activeZones = game.zones.filter((z) => state.zones[z.id]?.inside).map((z) => z.id);

  // The point you're standing in, else one still counting down, else one
  // revealed in the last minute (so the text doesn't vanish if you walked on).
  const here = points.find((p) => state.points[p.id]?.inside);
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
