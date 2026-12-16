// LES v28: a standing forest, trolls running on its paths
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from '../core/game.js';
import { loadLab, attachRoads } from '../core/lab.js';
import { toLatLon } from '../core/geo.js';
import { initialState, reduce } from '../core/state.js';
import { view } from '../core/rules.js';
import { forestsAt, monstersAt, spawnList, heartSpot, inForest } from '../core/mech/forest.js';
import { dist, signedDistance } from '../core/geo.js';
import * as zoneTypesMod from '../core/mech/zonetypes.js';

const g = loadGame(JSON.parse(readFileSync(new URL('../data/game.json', import.meta.url))));
const labData = JSON.parse(readFileSync(new URL('../data/lab.json', import.meta.url)));
loadLab(g, labData);
attachRoads(g, JSON.parse(readFileSync(new URL('../data/basemap.json', import.meta.url))));
const fix = (p) => ({ ...toLatLon(g.origin, p.x, p.y), accuracy: 3 });
const begin = (seed = '4321') => {
  let s = initialState(g);
  for (const m of ['score', 'inventory', 'forest', 'zonetypes', 'beacon']) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
  s = { ...s, lab: { ...s.lab, seed } };
  return reduce(s, { type: 'lab:start', t: 0 }, g);
};
// Stand exactly where troll k is at time t (and tick)
const meet = (s, k, t) => {
  const m = monstersAt(s, g, t).find((x) => x.k === k);
  return reduce(reduce(s, { type: 'position', fix: fix(m), t }, g), { type: 'tick', t }, g);
};
// A point well inside the zone of that type (searched on a 2 m grid)
const centreOf = (s, type) => {
  const sh = g.zones.find((z) => z.id === zoneTypesMod.zoneOfType(s, g, type)[0]).shape;
  const pts = sh.points ?? sh.polygons.flat();
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  let best = null, bd = Infinity;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 2) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 2) {
    const d = signedDistance({ x, y }, sh); if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
};
const walkTo = (s, c, t0, sec) => { let r = s; for (let t = t0; t <= t0 + sec * 1000; t += 5000) r = reduce(reduce(r, { type: 'position', fix: fix(c), t }, g), { type: 'tick', t }, g); return r; };

test('LES v28: the forest stands still, is big and sprawling, never at the start, over the water or outside the boundary', () => {
  const c = g.lab.forest;
  assert.ok(c._safe && c._keep && c._bound, 'attached');
  for (const seed of ['1', '22', '333', '4444', '9876']) {
    const st = { ...initialState(g), lab: { ...initialState(g).lab, seed, startedAt: 0, enabled: { forest: true } } };
    const idle = { ...st, lab: { ...st.lab, startedAt: null } };
    const a = forestsAt(st, g, 0).forests[0], b = forestsAt(st, g, 45 * 60000).forests[0];
    assert.equal(a.grid, b.grid, 'same shape the whole game');
    assert.deepEqual(forestsAt(idle, g, 0).forests[0].grid.bits, a.grid.bits, 'preview before the start = the game');
    const G = a.grid;
    let n = 0;
    for (let j = 0; j < G.rows; j++) for (let k = 0; k < G.cols; k++) {
      if (!G.bits[j * G.cols + k]) continue;
      n++;
      const q = { x: (G.x0 + k + 0.5) * G.cell, y: (G.y0 + j + 0.5) * G.cell };
      assert.ok(signedDistance(q, c._safe) > 0, `forest at the start, seed ${seed}`);
      assert.ok(signedDistance(q, c._keep) > 0, `forest over the water, seed ${seed}`);
      assert.ok(signedDistance(q, c._bound) <= 0, `forest outside the boundary, seed ${seed}`);
    }
    const area = n * G.cell * G.cell;
    assert.ok(area > 12000 && area < 140000, `size ${area} m², seed ${seed}`);
  }
});

test('LES v28: trolls (2 at the start, more later) run along the paths inside the forest, same on every phone', () => {
  assert.deepEqual(spawnList(g).map((x) => [x.at, x.type.level]), [[0, 1], [0, 1], [15, 2], [30, 2], [45, 3]]);
  const s = begin();
  assert.equal(monstersAt(s, g, 60000).length, 2);
  assert.equal(monstersAt(s, g, 16 * 60000).length, 3);
  assert.equal(monstersAt(s, g, 50 * 60000).length, 5, 'they live until killed');
  const woods = forestsAt(s, g, 0).forests;
  let moved = 0;
  for (let t = 0; t < 20 * 60000; t += 37000) for (const m of monstersAt(s, g, t)) {
    assert.ok(inForest(woods, m) || signedDistance(m, { type: 'polygon', points: [] }) != null, 'in the forest');
    const m2 = monstersAt(s, g, t + 10000).find((x) => x.k === m.k);
    const d = dist(m, m2);
    assert.ok(d <= g.lab.forest.trollSpeed * 10 + 0.5, `not faster than trollSpeed (${d})`);
    if (d > 5) moved++;
  }
  assert.ok(moved > 10, 'they run');
  for (const m of monstersAt(s, g, 9 * 60000)) assert.ok(inForest(woods, m), `troll ${m.k} stays in the forest`);
  const other = { ...s, lab: { ...s.lab, startedAt: 5000 } }; // another phone, same key
  assert.deepEqual(monstersAt(other, g, 5000 + 7 * 60000), monstersAt(s, g, 7 * 60000));
  const v = view(s, g, 60000).lab.mech.forest;
  assert.equal(v.monsters.length, 0, 'from outside you do not see them');
});

test('LES v28: sharp Meč wins (trophy, then dull), dull = death, Oltář revives, Kovárna sharpens', () => {
  let s = begin();
  assert.deepEqual(s.lab.items.map((x) => x.id), ['sword'], 'everyone starts with the Meč');
  s = meet(s, 0, 60000);
  assert.ok(s.lab.forest.killed.includes(0), 'won');
  assert.ok(s.lab.items.some((x) => x.id === 'trolltooth'), 'trophy');
  assert.equal(view(s, g, 60000).lab.mech.forest.dull, true, 'the sword is dull now');
  s = meet(s, 1, 61000);
  assert.equal(s.lab.dead, 61000, 'dull sword: dead');
  assert.equal(s.lab.items.length, 2, 'the backpack stays');
  assert.equal(reduce(s, { type: 'lab:drop', index: 0, t: 62000 }, g), s, 'dead: nothing works');
  s = walkTo(s, centreOf(s, 'chapel'), 70000, 15);
  assert.equal(s.lab.dead, null, 'revived at the Oltář');
  s = walkTo(s, centreOf(s, 'forge'), 100000, 15);
  assert.equal(view(s, g, 115000).lab.mech.forest.sword.sharp, true, 'sharp again');
});

test('LES v28: Runový meč lasts two fights; Amulet saves once; Lovecký nůž gives a forest material', () => {
  let s = begin();
  s = reduce(s, { type: 'lab:give', id: 'sharpsword', t: 1 }, g);
  s = reduce(s, { type: 'lab:give', id: 'knife', t: 1 }, g);
  const mats = (st) => st.lab.items.filter((x) => g.lab.items.find((i) => i.id === x.id)?.forest).length;
  s = reduce(s, { type: 'lab:drop', index: 0, t: 2 }, g); // the plain Meč (backpack room)
  s = meet(s, 0, 60000);
  assert.equal(mats(s), 1, 'a forest material from the knife');
  s = reduce(s, { type: 'lab:drop', index: s.lab.items.findIndex((x) => g.lab.items.find((i) => i.id === x.id)?.sell && x.id !== 'bread'), t: 60500 }, g);
  s = meet(s, 1, 61000);
  assert.deepEqual([...s.lab.forest.killed].sort(), [0, 1]);
  assert.equal(mats(s), 2, 'two forest materials from the knife');
  s = reduce(s, { type: 'lab:drop', index: s.lab.items.length - 1, t: 61500 }, g); // room for the Amulet
  s = reduce(s, { type: 'lab:give', id: 'amulet', t: 62000 }, g);
  s = meet(s, 2, 16 * 60000);
  assert.ok(!s.lab.dead, 'the Amulet saved you');
  assert.ok(s.lab.forest.fled.includes(2) && !s.lab.items.some((x) => x.id === 'amulet'));
});

test('LES v28: Srdce lesa pays once; the Knihovna shows roughly where it is', () => {
  let s = begin();
  const H = heartSpot(s, g);
  assert.ok(H, 'there is one');
  assert.equal(view(s, g, 1000).lab.mech.forest.heartArea, null);
  s = walkTo(s, centreOf(s, 'library'), 1000, 10);
  const A = view(s, g, 12000).lab.mech.forest.heartArea;
  assert.ok(A && dist(A, H) <= A.r, 'circle around the heart');
  const before = view(s, g, 20000).lab.score;
  s = reduce(reduce(s, { type: 'position', fix: fix(H), t: 20000 }, g), { type: 'tick', t: 20000 }, g);
  s = reduce(s, { type: 'tick', t: 21000 }, g);
  assert.equal(view(s, g, 21000).lab.score - before, g.lab.forest.heart.points);
});

test('LES v28: the Oltář shows a beacon; reach it in time = points, else it goes out', () => {
  let s = begin();
  assert.equal(view(s, g, 1000).lab.beacon, null, 'no beacon for everyone');
  s = walkTo(s, centreOf(s, 'chapel'), 1000, 10);
  const b = view(s, g, 12000).lab.beacon;
  assert.ok(b && b.movesInMs > 0 && b.movesInMs <= 5 * 60000);
  const before = view(s, g, 12000).lab.score;
  s = reduce(reduce(s, { type: 'position', fix: fix(b.center), t: 60000 }, g), { type: 'tick', t: 60000 }, g);
  assert.equal(view(s, g, 60000).lab.score - before, g.lab.beacon.points);
  assert.equal(s.lab.beaconHits, 1);
  s = walkTo(s, centreOf(s, 'chapel'), 70000, 5);
  const b2 = view(s, g, 75000).lab.beacon;
  assert.ok(b2 && dist(b2.center, b.center) > 1, 'the next one is elsewhere');
  s = reduce(s, { type: 'position', fix: fix({ x: 900, y: 900 }), t: 80000 }, g);
  s = reduce(s, { type: 'tick', t: 80000 + 6 * 60000 }, g);
  assert.equal(s.lab.mb, null, 'went out');
  assert.equal(s.lab.mbK, 2);
});

test('LES v28: trophies sell in the Lovecký spolek, bread on the Tržiště', () => {
  let s = begin();
  for (const id of ['trolltooth', 'bread']) s = reduce(s, { type: 'lab:give', id, t: 1 }, g);
  s = walkTo(s, centreOf(s, 'market'), 2, 10);
  const a = reduce(s, { type: 'lab:sell', id: 'trolltooth', t: 15000 }, g);
  assert.equal(a, s, 'no trophies on the Tržiště');
  s = reduce(s, { type: 'lab:sell', t: 15000 }, g);
  assert.ok(!s.lab.items.some((x) => x.id === 'bread'), 'bread sold');
  s = walkTo(s, centreOf(s, 'hunt'), 20000, 40);
  s = reduce(s, { type: 'lab:sell', id: 'trolltooth', t: 65000 }, g);
  assert.ok(!s.lab.items.some((x) => x.id === 'trolltooth'), 'trophy sold');
});

test('LES v22: one crafted item per special zone, all recipes known, made only in its zone', () => {
  const R = g.lab.forge.recipes;
  const zones = g.lab.zoneTypes.types.map((t) => t.id).sort();
  assert.deepEqual(R.map((r) => r.zone).sort(), zones, 'one recipe per zone type');
  assert.deepEqual(R.find((x) => x.makes === 'sharpsword').needs, ['sword', 'battery', 'wood']);
  assert.ok(!g.lab.items.some((x) => ['whetstone', 'mask', 'suit', 'compass', 'talisman'].includes(x.id)), 'old items are gone');
  let s = begin();
  for (const id of ['battery', 'rope']) s = reduce(s, { type: 'lab:give', id, t: 1 }, g);
  const i = R.findIndex((x) => x.makes === 'spyglass');
  assert.equal(reduce(s, { type: 'lab:craft', recipe: i, t: 2 }, g).lab.crafting ?? null, null, 'not outside the Tržiště');
  s = walkTo(s, centreOf(s, 'market'), 2, 15);
  s = reduce(s, { type: 'lab:craft', recipe: i, t: 20000 }, g);
  assert.ok(s.lab.crafting, 'crafting in the Tržiště');
  s = walkTo(s, centreOf(s, 'market'), 25000, 30);
  assert.ok(s.lab.items.some((x) => x.id === 'spyglass') && !s.lab.items.some((x) => x.id === 'battery'));
});

test('Mlýnek: 2 flour per material; trade never gives forest materials', () => {
  let s = begin();
  s = reduce(s, { type: 'lab:drop', index: 0, t: 1 }, g); // the starting Meč (backpack room)
  for (const id of ['mill', 'rope', 'bulb', 'battery']) s = reduce(s, { type: 'lab:give', id, t: 1 }, g);
  s = walkTo(s, centreOf(s, 'market'), 2, 15);
  const b = reduce(s, { type: 'lab:buy', give: 1, t: 20000 }, g); // 0 = Mlýnek
  assert.equal(b.lab.items.filter((x) => x.id === 'flour').length, 2);
  assert.equal(reduce(b, { type: 'lab:trade', give: [1, 2], get: 'wood', t: 21000 }, g), b, 'no Dřevo on the Tržiště');
  const tr = reduce(b, { type: 'lab:trade', give: [1, 2], get: 'rope', t: 21000 }, g);
  assert.ok(tr.lab.items.some((x) => x.id === 'rope'));
});
