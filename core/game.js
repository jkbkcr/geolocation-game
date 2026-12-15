// Turns the raw JSON game data (lat/lon) into local-coordinate shapes.
import { toLocal } from './geo.js';

export function loadGame(data) {
  const { origin } = data;
  const loc = (ll) => toLocal(origin, ll[0], ll[1]);

  const zones = data.zones.map((z) => ({
    ...z,
    // polygons: one zone made of several separate parts (e.g. two streets)
    shape: z.polygons
      ? { type: 'multi', parts: z.polygons.map((r) => ({ type: 'polygon', points: r.map(loc) })), points: z.polygons.flat().map(loc) }
      : z.polygon
      ? { type: 'polygon', points: z.polygon.map(loc) }
      : { type: 'circle', center: loc(z.center), radius: z.radius },
  }));

  const settings = { revealDelaySec: 10, hintRadius: 15, ...data.settings };

  const points = data.points.map((p) => {
    const center = loc(p.at);
    return {
      ...p,
      shape: { type: 'circle', center, radius: p.radius },
      fence: { ...settings.pointFence, ...p.fence },
      hintArea: hintArea(p, center, settings, loc),
    };
  });

  return {
    id: data.id,
    origin,
    settings,
    zones,
    points,
  };
}

// Visible "search area" around a hidden point. It always contains the whole
// unlock radius but is shifted off-centre, so its middle doesn't give away
// the spot. The shift is derived from the point id, so it's the same on
// every phone. Set "hint": false on a point to hide its outline, or
// "hint": { "radius": 80, "center": [lat, lon] } to set it by hand.
export function hintArea(p, center, settings, loc) {
  if (p.hint === false) return null;
  const radius = p.hint?.radius ?? settings.hintRadius;
  if (p.hint?.center) return { type: 'circle', center: loc(p.hint.center), radius };
  const slack = Math.max(0, radius - p.radius - 3);
  const h = hash(p.id);
  const angle = (h % 3600) / 3600 * Math.PI * 2;
  const d = slack * (0.4 + 0.6 * (((h >>> 12) % 1000) / 1000));
  return { type: 'circle', center: { x: center.x + Math.cos(angle) * d, y: center.y + Math.sin(angle) * d }, radius };
}

function hash(str) {
  let h = 2166136261;
  for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
