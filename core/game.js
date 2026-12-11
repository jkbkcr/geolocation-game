// Turns the raw JSON game data (lat/lon) into local-coordinate shapes.
import { toLocal } from './geo.js';

export function loadGame(data) {
  const { origin } = data;
  const loc = (ll) => toLocal(origin, ll[0], ll[1]);

  const zones = data.zones.map((z) => ({
    ...z,
    shape: z.polygon
      ? { type: 'polygon', points: z.polygon.map(loc) }
      : { type: 'circle', center: loc(z.center), radius: z.radius },
  }));

  const points = data.points.map((p) => ({
    ...p,
    shape: { type: 'circle', center: loc(p.at), radius: p.radius },
  }));

  return {
    id: data.id,
    origin,
    settings: { revealDelaySec: 10, ...data.settings },
    zones,
    points,
  };
}
