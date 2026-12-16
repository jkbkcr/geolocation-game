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

const centreOf = (s, type) => {
  const kz = g.zones.find((z) => z.id === zoneTypesMod.zoneOfType(s, g, type)[0]);
  return kz.shape.points.reduce((a2, p) => ({ x: a2.x + p.x / kz.shape.points.length, y: a2.y + p.y / kz.shape.points.length }), { x: 0, y: 0 });
};
const walkTo = (s, c, t0, sec) => { let r = s; for (let t = t0; t <= t0 + sec * 1000; t += 5000) r = reduce(reduce(r, { type: 'position', fix: fix(c), t }, g), { type: 'tick', t }, g); return r; };

test('trolls: levels 1–3 at 5…55 min; Meč kills level 1 (trophy only), dull until you walk into the Kovárna', () => {
  assert.deepEqual(spawnList(g).map((x) => [x.at, x.type.level]), [[5, 1], [15, 1], [25, 1], [35, 2], [45, 2], [55, 3]]);
  let s = begin();
  s = reduce(s, { type: 'lab:give', id: 'sword', t: 1 }, g);
  const t1 = monstersAt(s, g, 6 * 60000)[0];
  s = chase(s, t1.k, 6 * 60000, 10);
  assert.ok(s.lab.forest.killed.includes(t1.k));
  assert.equal(s.lab.log.filter((e) => e.src === 'forest').at(-1).pts, 0, 'no points for the kill itself');
  assert.ok(s.lab.items.some((x) => x.id === 'trolltooth'));
  assert.equal(s.lab.forest.dull, true, 'dull after the fight');
  s = walkTo(s, centreOf(s, 'forge'), 7 * 60000, 20);
  assert.equal(s.lab.forest.dull, false, 'the Kovárna sharpens it');
  // the level 2 troll needs the Runový meč: with a Meč you die
  const t2 = monstersAt(s, g, 36 * 60000)[0];
  assert.equal(t2.type.level, 2);
  const d = chase(s, t2.k, 36 * 60000, 3);
  assert.ok(d.lab.dead != null, 'killed by the troll');
  // dead: no inventory actions; the Oltář revives
  assert.equal(reduce(d, { type: 'lab:drop', index: 0, t: 37 * 60000 }, g), d);
  const r = walkTo(d, centreOf(d, 'chapel'), 37 * 60000, 20);
  assert.equal(r.lab.dead, null, 'revived in the Oltář');
});

test('Amulet saves you once from a troll you cannot beat: it breaks, the troll flees', () => {
  let s = begin();
  s = reduce(s, { type: 'lab:give', id: 'amulet', t: 1 }, g);
  const t1 = monstersAt(s, g, 6 * 60000)[0];
  s = chase(s, t1.k, 6 * 60000, 10);
  assert.equal(s.lab.dead ?? null, null, 'alive');
  assert.ok(!s.lab.items.some((x) => x.id === 'amulet'), 'the amulet broke');
  assert.ok(s.lab.forest.fled.includes(t1.k) && !monstersAt(s, g, 7 * 60000).some((m) => m.k === t1.k), 'the troll fled');
  assert.ok(!s.lab.items.some((x) => x.id === 'trolltooth'), 'no trophy');
  const t2 = monstersAt(s, g, 16 * 60000)[0];
  assert.ok(chase(s, t2.k, 16 * 60000, 3).lab.dead != null, 'only once');
});

test('LES v22: one crafted item per special zone, all recipes known, made only in its zone', () => {
  const R = g.lab.forge.recipes;
  const zones = g.lab.zoneTypes.types.map((t) => t.id).sort();
  assert.deepEqual(R.map((r) => r.zone).sort(), zones, 'one recipe per zone type');
  assert.deepEqual(R.find((x) => x.makes === 'sharpsword').needs, ['sword', 'battery', 'wood']);
  assert.ok(!g.lab.items.some((x) => ['whetstone', 'mask', 'suit', 'compass'].includes(x.id)), 'old items are gone');
  let s = begin();
  for (const id of ['battery', 'rope']) s = reduce(s, { type: 'lab:give', id, t: 1 }, g);
  const i = R.findIndex((x) => x.makes === 'spyglass');
  assert.equal(reduce(s, { type: 'lab:craft', recipe: i, t: 2 }, g).lab.crafting ?? null, null, 'not outside the Tržiště');
  s = walkTo(s, centreOf(s, 'market'), 2, 15);
  s = reduce(s, { type: 'lab:craft', recipe: i, t: 20000 }, g);
  assert.ok(s.lab.crafting, 'crafting in the Tržiště');
  s = walkTo(s, centreOf(s, 'market'), 25000, 30);
  assert.ok(s.lab.items.some((x) => x.id === 'spyglass') && !s.lab.items.some((x) => x.id === 'battery'));
  assert.equal(g.lab.beacon.every, 6);
});

test('Mlýnek: 2 flour per material; trade never gives forest materials', () => {
  let s = begin();
  for (const id of ['mill', 'rope', 'bulb', 'battery']) s = reduce(s, { type: 'lab:give', id, t: 1 }, g);
  s = walkTo(s, centreOf(s, 'market'), 2, 15);
  const b = reduce(s, { type: 'lab:buy', give: 1, t: 20000 }, g);
  assert.equal(b.lab.items.filter((x) => x.id === 'flour').length, 2);
  assert.equal(reduce(b, { type: 'lab:trade', give: [1, 2], get: 'wood', t: 21000 }, g), b, 'no Dřevo on the Tržiště');
  const tr = reduce(b, { type: 'lab:trade', give: [1, 2], get: 'rope', t: 21000 }, g);
  assert.ok(tr.lab.items.some((x) => x.id === 'rope'));
});

test('LES v25: the Les never covers the start circle or the start side of the water', async () => {
  const { signedDistance } = await import('../core/geo.js');
  const c = g.lab.forest;
  assert.ok(c._safe && c._keep, 'attached');
  for (const seed of ['1', '22', '333', '4444', '9876']) {
    const st = { ...initialState(g), lab: { ...initialState(g).lab, seed, startedAt: 0, enabled: { forest: true } } };
    for (let m = 0; m <= 60; m += 3) {
      for (const f of forestsAt(st, g, m * 60000).forests) {
        const G = f.grid;
        for (let j = 0; j < G.rows; j++) for (let k = 0; k < G.cols; k++) {
          if (!G.bits[j * G.cols + k]) continue;
          const q = { x: (G.x0 + k + 0.5) * G.cell, y: (G.y0 + j + 0.5) * G.cell };
          assert.ok(Math.hypot(q.x - c._safe.x, q.y - c._safe.y) > c._safe.r, `forest at the start, seed ${seed} min ${m}`);
          assert.ok(signedDistance(q, c._keep) > 0, `forest over the water, seed ${seed} min ${m}`);
        }
      }
    }
  }
});
