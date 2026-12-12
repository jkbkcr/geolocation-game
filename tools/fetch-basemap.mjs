// Builds data/basemap.json (streets, buildings, water, green areas) from
// OpenStreetMap, in local metres around the game origin. Run once, commit
// the result; the app then draws it fully offline.
//
//   node tools/fetch-basemap.mjs                 # download via Overpass API
//   node tools/fetch-basemap.mjs --input osm.json  # convert a saved Overpass response
//                                                   # or an OSM API map.json (api.openstreetmap.org/api/0.6/map.json?bbox=…)
//
// Multipolygons (e.g. the castle with its courtyard) are kept with their
// holes: such an area is { r: [outer, inner, …] } instead of a flat array.
//   node tools/fetch-basemap.mjs --half 600        # area: origin ± 600 m (default 450)
//   node tools/fetch-basemap.mjs --query           # print the Overpass query (e.g. for curl behind a proxy)
//
// Data © OpenStreetMap contributors, ODbL. The app shows this attribution.
import { readFileSync, writeFileSync } from 'node:fs';
import { toLocal, toLatLon } from '../core/geo.js';

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const root = new URL('../', import.meta.url);
const game = JSON.parse(readFileSync(new URL('data/game.json', root)));
const o = game.origin;
const half = Number(arg('--half', 450));

const sw = toLatLon(o, -half, -half), ne = toLatLon(o, half, half);
const bb = `${sw.lat.toFixed(5)},${sw.lon.toFixed(5)},${ne.lat.toFixed(5)},${ne.lon.toFixed(5)}`;
const query = `[out:json][timeout:60];
(
  way["highway"](${bb});
  way["building"](${bb});
  way["natural"="water"](${bb});
  way["waterway"~"river|stream|canal"](${bb});
  relation["natural"="water"](${bb});
  relation["type"="multipolygon"]["building"](${bb});
  relation["type"="multipolygon"]["leisure"~"park|garden|pitch"](${bb});
  relation["type"="multipolygon"]["landuse"~"grass|meadow|forest|cemetery"](${bb});
  relation["type"="multipolygon"]["natural"="wood"](${bb});
  way["leisure"~"park|garden|pitch"](${bb});
  way["landuse"~"grass|meadow|forest|cemetery"](${bb});
  way["natural"="wood"](${bb});
);
out geom;`;

if (args.includes('--query')) { console.log(query); process.exit(0); }

let osm;
if (arg('--input')) {
  osm = withGeometry(JSON.parse(readFileSync(arg('--input'))));
} else {
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'geogame-basemap/0.1' },
    body: 'data=' + encodeURIComponent(query),
  });
  if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
  osm = await res.json();
}

const r = (v) => Math.round(v * 2) / 2; // 0.5 m precision
const line = (geom) => geom.flatMap((g) => { const p = toLocal(o, g.lat, g.lon); return [r(p.x), r(p.y)]; });

const ROAD = {
  primary: 'major', secondary: 'major', tertiary: 'major', trunk: 'major',
  primary_link: 'major', secondary_link: 'major', tertiary_link: 'major',
  residential: 'minor', unclassified: 'minor', living_street: 'minor', service: 'service',
  pedestrian: 'path', footway: 'path', path: 'path', steps: 'path', cycleway: 'path', track: 'path',
};

const out = { attribution: '© OpenStreetMap contributors', half, roads: [], buildings: [], water: [], waterways: [], green: [] };
const areaKind = (t) => t.building ? 'buildings' : t.natural === 'water' ? 'water'
  : (/^(park|garden|pitch)$/.test(t.leisure ?? '') || /^(grass|meadow|forest|cemetery)$/.test(t.landuse ?? '') || t.natural === 'wood') ? 'green' : null;
const inRelation = new Set();
for (const el of osm.elements) {
  if (el.type !== 'relation' || el.tags?.type !== 'multipolygon') continue;
  const kind = areaKind(el.tags);
  if (!kind) continue;
  const outer = rings((el.members ?? []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry));
  const inner = rings((el.members ?? []).filter((m) => m.type === 'way' && m.role === 'inner' && m.geometry).map((m) => m.geometry));
  for (const m of el.members ?? []) if (m.type === 'way') inRelation.add(m.ref);
  // each outer ring with the holes that lie inside it
  for (const o of outer) {
    const holes = inner.filter((h) => pointInRing(h[0], o));
    out[kind].push(holes.length ? { r: [line(o), ...holes.map(line)] } : line(o));
  }
}
for (const el of osm.elements) {
  if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;
  const t = el.tags ?? {};
  const pts = line(el.geometry);
  if (t.highway && ROAD[t.highway]) out.roads.push({ k: ROAD[t.highway], n: t.name, p: pts });
  else if (t.waterway && /^(river|stream|canal)$/.test(t.waterway)) out.waterways.push({ k: t.waterway, p: pts });
  else if (areaKind(t) && !(inRelation.has(el.id) && !t.building)) out[areaKind(t)].push(pts);
}
writeFileSync(new URL('data/basemap.json', root), JSON.stringify(out));
console.log(`basemap.json: ${out.roads.length} roads, ${out.buildings.length} buildings, ${out.water.length} water, ${out.waterways.length} waterways, ${out.green.length} green`);
console.log('Remember to bump VERSION in sw.js.');

// Join way pieces into closed rings (a multipolygon's outer can be split into several ways).
function rings(parts) {
  const key = (g) => `${g.lat},${g.lon}`;
  const left = parts.map((p) => [...p]);
  const done = [];
  while (left.length) {
    let ring = left.shift();
    let grown = true;
    while (key(ring[0]) !== key(ring[ring.length - 1]) && grown) {
      grown = false;
      for (let i = 0; i < left.length; i++) {
        const p = left[i], end = key(ring[ring.length - 1]);
        if (key(p[0]) === end) ring = ring.concat(p.slice(1));
        else if (key(p[p.length - 1]) === end) ring = ring.concat([...p].reverse().slice(1));
        else continue;
        left.splice(i, 1); grown = true; break;
      }
    }
    if (ring.length >= 4) done.push(ring);
  }
  return done;
}

function pointInRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.lat > pt.lat) !== (b.lat > pt.lat) && pt.lon < ((b.lon - a.lon) * (pt.lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}

// OSM API map.json (nodes + ways with node ids) -> Overpass "out geom" shape.
function withGeometry(data) {
  if (!data.elements?.some((e) => e.type === 'node')) return data;
  const nodes = new Map(data.elements.filter((e) => e.type === 'node').map((n) => [n.id, { lat: n.lat, lon: n.lon }]));
  const ways = new Map();
  for (const w of data.elements.filter((e) => e.type === 'way')) {
    const g = (w.nodes ?? []).map((id) => nodes.get(id)).filter(Boolean);
    ways.set(w.id, g);
  }
  return { elements: data.elements.filter((e) => e.type !== 'node').map((e) => e.type === 'way'
    ? { ...e, geometry: ways.get(e.id) }
    : { ...e, members: (e.members ?? []).map((m) => (m.type === 'way' && ways.get(m.ref)?.length ? { ...m, geometry: ways.get(m.ref) } : m)) }) };
}
