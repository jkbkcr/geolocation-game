// Builds data/basemap.json (streets, buildings, water, green areas) from
// OpenStreetMap, in local metres around the game origin. Run once, commit
// the result; the app then draws it fully offline.
//
//   node tools/fetch-basemap.mjs                 # download via Overpass API
//   node tools/fetch-basemap.mjs --input osm.json  # convert a saved Overpass response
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
  way["leisure"~"park|garden|pitch"](${bb});
  way["landuse"~"grass|meadow|forest|cemetery"](${bb});
  way["natural"="wood"](${bb});
);
out geom;`;

if (args.includes('--query')) { console.log(query); process.exit(0); }

let osm;
if (arg('--input')) {
  osm = JSON.parse(readFileSync(arg('--input')));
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
for (const el of osm.elements) {
  const t = el.tags ?? {};
  const geoms = el.type === 'way' ? [el.geometry] : (el.members ?? []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry);
  for (const g of geoms) {
    if (!g || g.length < 2) continue;
    const pts = line(g);
    if (t.highway && ROAD[t.highway]) out.roads.push({ k: ROAD[t.highway], n: t.name, p: pts });
    else if (t.building) out.buildings.push(pts);
    else if (t.natural === 'water') out.water.push(pts);
    else if (t.waterway) out.waterways.push({ k: t.waterway, p: pts });
    else if (t.leisure || t.landuse || t.natural === 'wood') out.green.push(pts);
  }
}
writeFileSync(new URL('data/basemap.json', root), JSON.stringify(out));
console.log(`basemap.json: ${out.roads.length} roads, ${out.buildings.length} buildings, ${out.water.length} water, ${out.waterways.length} waterways, ${out.green.length} green`);
console.log('Remember to bump VERSION in sw.js.');
