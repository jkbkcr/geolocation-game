// Investigate rules and read-only views of the state (selectors).

// GUESS: once started, an investigation finishes even if you walk away.
export function canInvestigate(state, game, pointId) {
  const point = game.points.find((p) => p.id === pointId);
  if (!point) return false;
  if (state.investigations[pointId]) return false;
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
  const activeZones = game.zones.filter((z) => state.zones[z.id]?.inside).map((z) => z.id);

  // The point you're standing in (if any), else one still counting down.
  const here = game.points.find((p) => state.points[p.id]?.inside);
  const pending = game.points.find((p) => investigationStatus(state, p.id, now).status === 'pending');
  const focus = here ?? pending ?? null;

  const found = game.points
    .filter((p) => investigationStatus(state, p.id, now).status === 'revealed')
    .map((p) => ({ id: p.id, title: p.title, text: p.text, at: state.investigations[p.id].revealAt }));

  return {
    activeZones,
    focus: focus && {
      id: focus.id,
      title: focus.title,
      canInvestigate: canInvestigate(state, game, focus.id),
      ...investigationStatus(state, focus.id, now),
    },
    found,
    total: game.points.length,
  };
}
