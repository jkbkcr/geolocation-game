// Hysteresis geofence: stops the lock/unlock flicker caused by GPS wobble.
//
// - Enter: signed distance <= `enterMargin` for `enterFixes` good fixes in a row.
// - Exit:  signed distance > `exitMargin` metres (a fix just past the edge
//          keeps you inside), for `exitFixes` fixes in a row.
// - Fixes with accuracy worse than `maxAccuracy` metres are ignored
//   (they neither enter nor exit).

export const DEFAULT_FENCE = {
  enterFixes: 2,
  enterMargin: 0,
  exitFixes: 2,
  exitMargin: 10,
  maxAccuracy: 40,
};

export function initialFence() {
  return { inside: false, streak: 0 };
}

export function updateFence(prev, signedDist, accuracy, opts = {}) {
  const o = { ...DEFAULT_FENCE, ...opts };
  if (accuracy != null && accuracy > o.maxAccuracy) return prev;

  if (!prev.inside) {
    const streak = signedDist <= o.enterMargin ? prev.streak + 1 : 0;
    return streak >= o.enterFixes ? { inside: true, streak: 0 } : { inside: false, streak };
  }
  const streak = signedDist > o.exitMargin ? prev.streak + 1 : 0;
  return streak >= o.exitFixes ? { inside: false, streak: 0 } : { inside: true, streak };
}
