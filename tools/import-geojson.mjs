// Imports zones (polygons) and clue points from GeoJSON (e.g. exported from
// QGIS, CRS WGS84 / EPSG:4326) into data/game.json. Existing entries with the
// same id are replaced; everything else is kept.
//
//   node tools/import-geojson.mjs data/zones/namesti.geojson [more.geojson ...]
//   node tools/import-geojson.mjs file.geojson --name "Náměstí"   # name for a single feature
//   node tools/import-geojson.mjs file.geojson --dry              # show what would change
//   node tools/import-geojson.mjs zones.geojson pois.geojson --replace  # drop all old zones/clues first
//
// Optional attribute fields in QGIS (all may be left empty):
//   Polygon / MultiPolygon -> zone:  zone_id, name, color
//   Point                  -> clue:  zone_id, name (title), text, radius (m, default 25)
// Without zone_id, the id comes from the name, else the file name (+ -1, -2…).
// Names are shown with a capital first letter.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const bool = (k) => { const i = args.indexOf(k); if (i < 0) return false; args.splice(i, 1); return true; };
const dry = bool('--dry');
const replace = bool('--replace');
const nameOverride = flag('--name');
const gamePath = new URL('../data/game.json', import.meta.url);
const game = JSON.parse(readFileSync(gamePath));

const r6 = (v) => Math.round(v * 1e6) / 1e6;
const ring = (coords) => {
  const pts = coords.map(([lon, lat]) => [r6(lat), r6(lon)]);
  const [a, b] = [pts[0], pts[pts.length - 1]];
  if (a[0] === b[0] && a[1] === b[1]) pts.pop(); // GeoJSON repeats the first point
  return pts;
};
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const PALETTE = ['#3a5f8a', '#5a7a3a', '#7a4a6a', '#8a6a3a', '#3a7a7a', '#6a4a8a', '#7a3a3a', '#4a6a5a', '#6a6a3a', '#3a4a7a'];
const cap = (s) => s && s[0].toLocaleUpperCase('cs') + s.slice(1);
if (replace) {
  console.log(`--replace: removing ${game.zones.length} zones and ${game.points.length} clues`);
  game.zones = []; game.points = [];
}
const upsert = (list, item) => {
  const i = list.findIndex((x) => x.id === item.id);
  if (i >= 0) { console.log(`  replace ${item.id}`); list[i] = { ...list[i], ...item }; } else { console.log(`  add ${item.id}`); list.push(item); }
};

for (const file of args) {
  const gj = JSON.parse(readFileSync(file));
  const features = gj.type === 'FeatureCollection' ? gj.features : [gj];
  const base = slug(basename(file).replace(/\.(geo)?json$/i, ''));
  console.log(file);
  features.forEach((f, i) => {
    const p = f.properties ?? {};
    const name = cap((features.length === 1 && nameOverride) || p.name);
    const id = p.zone_id ? String(p.zone_id) : name ? slug(name) : features.length > 1 ? `${base}-${i + 1}` : base;
    const g = f.geometry;
    if (g.type === 'Polygon' || g.type === 'MultiPolygon') {
      if (g.type === 'MultiPolygon' && g.coordinates.length > 1) console.warn(`  ${id}: MultiPolygon has ${g.coordinates.length} parts, using the first`);
      const outer = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0];
      const zone = { id, polygon: ring(outer) };
      if (name) zone.name = name;
      if (p.color) zone.color = p.color;
      const existing = game.zones.find((z) => z.id === id);
      if (!existing && !zone.name) zone.name = id;
      if (!existing && !zone.color) zone.color = PALETTE[game.zones.length % PALETTE.length];
      upsert(game.zones, zone);
    } else if (g.type === 'Point') {
      const [lon, lat] = g.coordinates;
      const pt = { id, at: [r6(lat), r6(lon)], radius: Number(p.radius) || 25 };
      if (name) pt.title = name;
      if (p.text) pt.text = p.text;
      const existing = game.points.find((x) => x.id === id);
      if (!existing) { pt.title ??= id; pt.text ??= pt.title; }
      upsert(game.points, pt);
    } else {
      console.warn(`  skip feature ${i + 1}: ${g.type} not supported`);
    }
  });
}

// Sanity check: everything should be near the origin (catches wrong CRS).
for (const z of game.zones) for (const [lat, lon] of z.polygon ?? [z.center]) {
  if (Math.abs(lat - game.origin.lat) > 0.05 || Math.abs(lon - game.origin.lon) > 0.05) {
    console.error(`Zone ${z.id} is far from the origin: is the layer in WGS84 (EPSG:4326)?`); process.exit(1);
  }
}

if (dry) console.log('(dry run, nothing written)');
else { writeFileSync(gamePath, JSON.stringify(game, null, 2) + '\n'); console.log('data/game.json updated. Bump VERSION in sw.js.'); }
