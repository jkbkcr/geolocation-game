// LES v5 (playtest): Knihovna reveals the special zones, clues teach
// recipes, the Pekárna bakes all flour in a row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from '../core/game.js';
import { loadLab, gameMs } from '../core/lab.js';
import { toLatLon } from '../core/geo.js';
import { initialState, reduce } from '../core/state.js';
import { view } from '../core/rules.js';
import { zoneOfType } from '../core/mech/zonetypes.js';

const real = () => {
  const g = loadGame(JSON.parse(readFileSync(new URL('../data/game.json', import.meta.url))));
  loadLab(g, JSON.parse(readFileSync(new URL('../data/lab.json', import.meta.url))));
  return g;
};
const R = 6371000;
const local = (g, [lat, lon]) => ({ x: (lon - g.origin.lon) * Math.PI / 180 * R * Math.cos(g.origin.lat * Math.PI / 180), y: (lat - g.origin.lat) * Math.PI / 180 * R });
const start = (g) => {
  let s = initialState(g);
  for (const m of ['score', 'inventory', 'zonetypes']) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  return { ...s, lab: { ...s.lab, seed: '1234' } };
};
const go = (g, s, p, t) => reduce(reduce(s, { type: 'position', fix: { ...toLatLon(g.origin, p.x, p.y), accuracy: 5 }, t }, g), { type: 'tick', t }, g);
const at = (g, s, type) => { const z = g.zones.find((x) => x.id === zoneOfType(s, g, type)[0]); return local(g, z.point); };

test('Knihovna reveals one special zone every 5 min, at most 3 times', () => {
  const g = real();
  let s = start(g);
  assert.deepEqual(view(s, g, 1000).lab.mech.zoneTypes.revealed, []);
  const p = at(g, s, 'library');
  for (let t = 1000; t <= 20000; t += 5000) s = go(g, s, p, t);
  assert.equal(view(s, g, 21000).lab.mech.zoneTypes.revealed.length, 1, 'one piece right away');
  for (let t = 25000; t <= 4 * 60000; t += 30000) s = go(g, s, p, t);
  assert.equal(s.lab.mapZones.length, 1, 'not before 5 min');
  for (let t = 5 * 60000; t <= 30 * 60000; t += 30000) s = go(g, s, p, t);
  const z = view(s, g, 30 * 60000).lab.mech.zoneTypes;
  assert.equal(z.revealed.length, 3, 'at most 3');
  assert.equal(new Set(z.revealed).size, 3);
  assert.ok(z.revealed.every((id) => z.byZone[id] && z.byZone[id].id !== 'library'));
});

test('LES v22: a town clue gives a town material, a clue in the Les a forest one', async () => {
  const { forestsAt, inForest } = await import('../core/mech/forest.js');
  const g = real();
  let s = reduce(start(g), { type: 'lab:toggle', mechanic: 'forest', on: true, t: 0 }, g);
  const T = 20 * 60000;
  const woods = forestsAt(s, g, T).forests;
  const town = g.points.find((p) => !inForest(woods, p.shape.center));
  const wild = g.points.find((p) => inForest(woods, p.shape.center));
  s = { ...s, investigations: { [town.id]: { startedAt: 0, revealAt: 1000 }, ...(wild ? { [wild.id]: { startedAt: 0, revealAt: T - 1000 } } : {}) } };
  s = reduce(s, { type: 'tick', t: 2000 }, g);
  const forestIds = g.lab.items.filter((x) => x.forest).map((x) => x.id);
  assert.equal(s.lab.items.length, 1);
  assert.ok(!forestIds.includes(s.lab.items[0].id), 'town clue: town material');
  if (wild) {
    s = reduce(s, { type: 'tick', t: T }, g);
    assert.ok(forestIds.includes(s.lab.items.at(-1).id), 'forest clue: Dřevo or Houba');
  }
});

test('Pekárna bakes all the flour one after another', () => {
  const g = real();
  let s = start(g);
  s = { ...s, lab: { ...s.lab, items: [{ id: 'flour', t: 0 }, { id: 'flour', t: 0 }, { id: 'flour', t: 0 }] } };
  const p = at(g, s, 'bakery');
  s = go(g, s, p, 1000); s = go(g, s, p, 6000);
  s = reduce(s, { type: 'lab:bake', t: 6000 }, g);
  const sec = g.lab.zoneTypes.bakeSec ?? 60;
  for (let t = 6000; t <= 6000 + 3 * sec * 1000 + 10000; t += 5000) s = go(g, s, p, t);
  assert.equal(s.lab.items.filter((x) => x.id === 'bread').length, 3);
  assert.equal(s.lab.baking, null);
});

test('LES v7: organiser panel – game key and time slider (back = same key from 0)', () => {
  const g = real();
  let s = start(g);
  s = reduce(s, { type: 'lab:setSeed', seed: '7777', t: 1000 }, g);
  assert.equal(s.lab.seed, '7777');
  s = reduce(s, { type: 'lab:timeJump', min: 20, t: 2000 }, g);
  assert.equal(Math.floor(gameMs(s, 2000) / 60000), 20);
  s = reduce(s, { type: 'lab:timeJump', min: 10, t: 3000 }, g);
  assert.equal(Math.floor(gameMs(s, 3000) / 60000), 10);
  assert.equal(s.lab.seed, '7777', 'same key after jumping back');
});

test('LES v7: events Zatmění and Lovecký den replace Hon na čas and Zavřené brány', async () => {
  const { gameEvent, trophyMult, eclipseFog } = await import('../core/mech/events.js');
  const g = real();
  const ids = new Set();
  let hunt = null, ecl = null;
  for (let i = 0; i < 80; i++) {
    let s = reduce(initialState(g), { type: 'lab:toggle', mechanic: 'events', on: true, t: 0 }, g);
    s = reduce(s, { type: 'lab:setSeed', seed: String(5000 + i), t: 0 }, g);
    s = reduce(s, { type: 'lab:start', t: 0 }, g);
    const e = gameEvent(s, g); ids.add(e.id);
    if (e.id === 'huntDay') hunt = [s, e];
    if (e.id === 'eclipse') ecl = [s, e];
  }
  assert.ok(!ids.has('timeHunt') && !ids.has('gates'));
  assert.ok(ids.has('huntDay') && ids.has('eclipse'));
  assert.equal(trophyMult(hunt[0], g, hunt[1].startMs + 1000), 2);
  assert.equal(eclipseFog(ecl[0], g, ecl[1].startMs + 1000), 40);
});

test('LES v22: materials are base items; curse pick list', () => {
  const g = real();
  for (const id of ['battery', 'rope', 'bulb', 'wood', 'mushroom']) assert.equal(g.lab.items.find((i) => i.id === id).kind, 'base');
  assert.deepEqual(g.lab.outage.parts, ['battery', 'rope', 'bulb']);
});
