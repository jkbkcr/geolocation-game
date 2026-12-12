// Hranice hry (game boundary): a polygon from QGIS (hranice.shp). Stepping
// outside shows a warning; beacons only appear inside.
//
// lab.json "boundary": { "polygon": [[lat, lon], ...], "warnMargin": 5 }
//   warnMargin: metres past the line before the warning (GPS wobble).
import { signedDistance, toLocal } from '../geo.js';

export function attachBoundary(game) {
  const b = game.lab?.boundary;
  if (!b?.polygon?.length) return game;
  b.shape = { type: 'polygon', points: b.polygon.map(([lat, lon]) => toLocal(game.origin, lat, lon)) };
  return game;
}

export const insideBoundary = (game, p) => !game.lab?.boundary?.shape || signedDistance(p, game.lab.boundary.shape) <= 0;

// After each fix (only while the game runs).
export function boundaryFence(state, game) {
  const b = game.lab?.boundary;
  if (!b?.shape || !state.position) return state;
  const d = signedDistance(state.position, b.shape);
  const was = !!state.lab.outside;
  const now = was ? d > 0 : d > (b.warnMargin ?? 5);
  if (now === was) return state;
  return { ...state, lab: { ...state.lab, outside: now, outsideCount: (state.lab.outsideCount ?? 0) + (now ? 1 : 0) } };
}

export function boundaryView(state, game) {
  const b = game.lab?.boundary;
  if (!b?.shape) return null;
  const d = state.position ? signedDistance(state.position, b.shape) : null;
  return { outside: !!state.lab?.outside, distance: d != null && d > 0 ? Math.round(d) : 0, count: state.lab?.outsideCount ?? 0 };
}
