// LES: wandering forest with monsters
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from '../core/game.js';
import { loadLab } from '../core/lab.js';
import { toLatLon } from '../core/geo.js';
import { initialState, reduce } from '../core/state.js';
import { view } from '../core/rules.js';
import { forestsAt, monstersAt } from '../core/mech/forest.js';

const g = loadGame(JSON.parse(readFileSync(new URL('../data/game.json', import.meta.url))));
const labData = JSON.parse(readFileSync(new URL('../data/lab.json', import.meta.url)));
// Pin the forest timing these tests were written for (defaults may change)
Object.assign(labData.forest, { at: 5, radius: 70, speed: 10, spawnEvery: 2, lifeMin: 12 });
loadLab(g, labData);
const fix = (p) => ({ ...toLatLon(g.origin, p.x, p.y), accuracy: 3 });
const begin = () => {
  let s = initialState(g);
  for (const m of ['score', 'inventory', 'forest']) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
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

test('forest grows at `at` and moves; monsters only visible from inside', () => {
  const s = begin();
  assert.equal(forestsAt(s, g, 4 * 60000).forests.length, 0);
  const a = forestsAt(s, g, 6 * 60000).forests[0], b = forestsAt(s, g, 16 * 60000).forests[0];
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 20, 'it moves');
  assert.ok(monstersAt(s, g, 6 * 60000).length >= 1);
  assert.equal(view(s, g, 6 * 60000).lab.mech.forest.monsters.length, 0, 'hidden from outside');
});

test('sword kills a wolf (points + pelt, sold on the market); no sword = hurt', () => {
  let s = begin();
  const ms = monstersAt(s, g, 12 * 60000);
  const wolf = ms.find((m) => m.type.id === 'wolf');
  assert.ok(wolf, ms.map((m) => m.type.id).join());
  // without a sword: hurt
  let h = chase(s, wolf.k, 12 * 60000, 30);
  assert.ok((h.lab.forest?.hurtMs ?? 0) > 20000);
  // with a sword: killed
  s = reduce(s, { type: 'lab:give', id: 'sword', t: 1 }, g);
  s = chase(s, wolf.k, 12 * 60000, 10);
  assert.ok(s.lab.forest.killed.includes(wolf.k));
  assert.equal(s.lab.log.filter((e) => e.src === 'forest').at(-1).pts, 10);
  assert.ok(s.lab.items.some((x) => x.id === 'pelt'));
  // Elfí kápě: no harm even without a fitting sword
  let k = begin();
  k = reduce(k, { type: 'lab:give', id: 'mask', t: 1 }, g);
  k = chase(k, wolf.k, 12 * 60000, 20);
  assert.equal(k.lab.forest?.hurtMs ?? 0, 0);
});
