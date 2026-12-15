// Pure geometry helpers. No browser APIs here, so this also runs in Node.
// Local coordinates: metres east (x) and north (y) of a fixed origin.
// Equirectangular projection is accurate to centimetres over a town centre.

const R = 6371000; // mean Earth radius, metres
const RAD = Math.PI / 180;

export function toLocal(origin, lat, lon) {
  const x = (lon - origin.lon) * RAD * R * Math.cos(origin.lat * RAD);
  const y = (lat - origin.lat) * RAD * R;
  return { x, y };
}

export function toLatLon(origin, x, y) {
  const lat = origin.lat + y / (R * RAD);
  const lon = origin.lon + x / (R * RAD * Math.cos(origin.lat * RAD));
  return { lat, lon };
}

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) &&
        p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function distToSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// Signed distance to a shape's edge in metres: negative inside, positive outside.
// shape: { type: 'circle', center: {x,y}, radius } | { type: 'polygon', points: [{x,y}...] }
export function signedDistance(p, shape) {
  if (shape.type === 'circle') return dist(p, shape.center) - shape.radius;
  if (shape.type === 'polygon') {
    let min = Infinity;
    const pts = shape.points;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      min = Math.min(min, distToSegment(p, pts[j], pts[i]));
    }
    return pointInPolygon(p, pts) ? -min : min;
  }
  if (shape.type === 'multi') return Math.min(...shape.parts.map((s) => signedDistance(p, s)));
  throw new Error(`Unknown shape type: ${shape.type}`);
}
