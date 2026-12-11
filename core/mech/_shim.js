// TEMPORARY until the shared helpers land in core/lab.js (UI thread):
// gameRng(state, game, key) and addPoints(state, src, pts, label, t).
export function gameRng(state, game, key) {
  const seed = game.lab?.seed ? String(game.lab.seed) : String(state.lab?.startedAt ?? 0);
  const str = `${seed}:${key}`;
  let h = 1779033703 ^ str.length;
  for (const c of str) { h = Math.imul(h ^ c.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function addPoints(state, src, pts, label, t) {
  return { ...state, lab: { ...state.lab, log: [...(state.lab.log ?? []), { t, src, pts, label }] } };
}
