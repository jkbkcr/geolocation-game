// Irregular round shapes (contamination clouds, later the LES forest): a
// circle of radius r whose edge waves in and out by a few seeded "lobes".
// The lobes slowly shift with `w` (how far the shape has travelled), so the
// outline keeps changing as it moves. Edge stays between 0.6 and 1.35 × r.
import { dist } from '../geo.js';

export function lobes(rnd, irregular = 0.3) {
  return [2, 3, 5, 7].map((k, j) => ({ k, a: irregular * (0.5 + rnd() * 0.5) / (j + 1), ph: rnd() * 2 * Math.PI, sp: (rnd() - 0.5) * 2 }));
}
export function edgeAt(b, ang) {
  let m = 1;
  for (const L of b.lobes ?? []) m += L.a * Math.sin(L.k * ang + L.ph + L.sp * (b.w ?? 0));
  return b.r * Math.min(1.35, Math.max(0.6, m));
}
export const inBlob = (b, p) => dist(b, p) <= edgeAt(b, Math.atan2(p.y - b.y, p.x - b.x));
// How far p is outside the edge (negative = inside)
export const outsideBy = (b, p) => dist(b, p) - edgeAt(b, Math.atan2(p.y - b.y, p.x - b.x));
