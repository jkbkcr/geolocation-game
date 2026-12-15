// LES: wandering forest with monsters
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from '../core/game.js';
import { loadLab } from '../core/lab.js';
import { toLatLon } from '../core/geo.js';
import { initialState, reduce } from '../core/state.js';
import { view } from '../core/rules.js';
import { forestsAt, monstersAt, spawnList } from '../core/mech/forest.js';
import * as zoneTypesMod from '../core/mech/zonetypes.js';

const g = loadGame(JSON.parse(readFileSync(new URL('../data/game.json', import.meta.url))));
const labData = JSON.parse(readFileSync(new URL('../data/lab.json', import.meta.url)));
// Pin the forest timing these tests were written for (defaults may change)
Object.assign(labData.forest, { at: 0, radius: 70, speed: 10, lifeMin: 5 });
loadLab(g, labData);
const fix = (p) => ({ ...toLatLon(g.origin, p.x, p.y), accuracy: 3 });
const begin = () => {
  let s = initialState(g);
  for (const m of ['score', 'inventory', 'forest', 'zonetypes']) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  return { ...s, lab: { ...s.lab, seed: '4321' } };
};
// Follow monster k (moves with the forest) for `sec` seconds from t0
const chase = (s, k, t0, sec) => {
  for (let t = t0; t <= t0 + sec * 1000; t += 1000) {
    const m = monstersAt(s, g, t).find((x) => x.k === k);
    if (!m) break;
    s = reduce(reduce(s, { type: 'position', fix: fix(m), t }, g), { type: 'tick', t }, g);
  }
  return s;
};

test('forest is there from minute 0 (and before the start as a preview) and moves; trolls only visible from inside', () => {
  const s = begin();
  const idle = { ...initialState(g), lab: { ...initialState(g).lab, seed: '4321', enabled: { forest: true } } };
  assert.equal(forestsAt(idle, g, 0).forests.length, 1, 'preview before the start');
  const a = forestsAt(s, g, 0).forests[0], b = forestsAt(s, g, 10 * 60000).forests[0];
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 20, 'it moves');
  assert.equal(monstersAt(s, g, 4 * 60000).length, 0, 'no troll before minute 5');
  assert.equal(monstersAt(s, g, 6 * 60000).length, 1);
  assert.equal(monstersAt(s, g, 11 * 60000).length, 0, 'it lives 5 minutes');
  assert.equal(view(s, g, 6 * 60000).lab.mech.forest.monsters.length, 0, 'hidden from outside');
});

test('trolls: levels 1–3 at 5…55 min; Meč kills level 1 (trophy only), dull until a Brousek, which stays', () => {
  assert.deepEqual(spawnList(g).map((x) => [x.at, x.type.level]), [[5, 1], [15, 1], [25, 1], [35, 2], [45, 2], [55, 3]]);
  let s = begin();
  s = reduce(s, { type: 'lab:give', id: 'sword', t: 1 }, g);
  s = reduce(s, { type: 'lab:give', id: 'whetstone', t: 1 }, g);
  const t1 = monstersAt(s, g, 6 * 60000)[0];
  s = chase(s, t1.k, 6 * 60000, 10);
  assert.ok(s.lab.forest.killed.includes(t1.k));
  assert.equal(s.lab.log.filter((e) => e.src === 'forest').at(-1).pts, 0, 'no points for the kill itself');
  assert.ok(s.lab.items.some((x) => x.id === 'trolltooth'));
  assert.equal(s.lab.forest.dull, true, 'dull after the fight');
  s = reduce(s, { type: 'lab:sharpen', t: 7 * 60000 }, g);
  assert.equal(s.lab.forest.dull, false);
  assert.ok(s.lab.items.some((x) => x.id === 'whetstone'), 'Brousek stays');
  // the level 2 troll needs the Runový meč: with a Meč you die
  const t2 = monstersAt(s, g, 36 * 60000)[0];
  assert.equal(t2.type.level, 2);
  const d = chase(s, t2.k, 36 * 60000, 3);
  assert.ok(d.lab.dead != null, 'killed by the troll');
  // dead: no inventory actions, clues locked; the Oltář revives
  assert.equal(reduce(d, { type: 'lab:sharpen', t: 37 * 60000 }, g), d);
  const { zoneOfType } = zoneTypesMod;
  const kz = g.zones.find((z) => z.id === zoneOfType(d, g, 'chapel')[0]);
  const c = kz.shape.points.reduce((a2, p) => ({ x: a2.x + p.x / kz.shape.points.length, y: a2.y + p.y / kz.shape.points.length }), { x: 0, y: 0 });
  let r = d;
  for (let t = 37 * 60000; t <= 37 * 60000 + 20000; t += 5000) r = reduce(reduce(r, { type: 'position', fix: fix(c), t }, g), { type: 'tick', t }, g);
  assert.equal(r.lab.dead, null, 'revived in the Oltář');
});

test('Elfí kápě: trolls do not see you', () => {
  let k = begin();
  k = reduce(k, { type: 'lab:give', id: 'mask', t: 1 }, g);
  const t1 = monstersAt(k, g, 6 * 60000)[0];
  k = chase(k, t1.k, 6 * 60000, 20);
  assert.equal(k.lab.dead ?? null, null);
});

test('Brousek hidden in the Oltář sharpens only while you stand in the Oltář', () => {
  let s = begin();
  s = reduce(s, { type: 'lab:give', id: 'whetstone', t: 1 }, g);
  s = { ...s, lab: { ...s.lab, bank: s.lab.items[0], items: [], forest: { ...(s.lab.forest ?? {}), dull: true } } };
  assert.equal(reduce(s, { type: 'lab:sharpen', t: 2 }, g).lab.forest.dull, true, 'not in the Oltář');
  const { zoneOfType } = zoneTypesMod;
  const id = zoneOfType(s, g, 'chapel')[0];
  const inK = { ...s, zones: { ...s.zones, [id]: { inside: true } } };
  const r = reduce(inK, { type: 'lab:sharpen', t: 2 }, g);
  assert.equal(r.lab.forest.dull, false);
  assert.equal(r.lab.bank.id, 'whetstone', 'stays in the hiding place');
});

test('Elfí kápě hides you from level 1 only, Lovecká zbroj from 2 and 3; hidden = no fight', async () => {
  const { hiddenFrom } = await import('../core/mech/forest.js');
  let s = begin();
  s = reduce(s, { type: 'lab:give', id: 'mask', t: 1 }, g);
  assert.ok(hiddenFrom(s, g, 1) && !hiddenFrom(s, g, 2) && !hiddenFrom(s, g, 3));
  s = reduce(s, { type: 'lab:give', id: 'sword', t: 1 }, g);
  const t1 = monstersAt(s, g, 6 * 60000)[0];
  const r = chase(s, t1.k, 6 * 60000, 10);
  assert.ok(!r.lab.forest?.killed?.includes(t1.k), 'with the kápě you do not fight');
  assert.equal(r.lab.dead ?? null, null, 'and you do not die');
  let z = begin();
  z = reduce(z, { type: 'lab:give', id: 'suit', t: 1 }, g);
  assert.ok(!hiddenFrom(z, g, 1) && hiddenFrom(z, g, 2) && hiddenFrom(z, g, 3));
  const sr = g.lab.forge.recipes.find((x) => x.makes === 'sharpsword');
  assert.deepEqual(sr.needs, ['sword', 'battery']);
  assert.equal(g.lab.beacon.every, 6);
});
