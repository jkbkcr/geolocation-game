import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from '../core/game.js';
import { loadLab, hashCode } from '../core/lab.js';
import { toLatLon, signedDistance as signedDistanceT } from '../core/geo.js';
import { initialState, reduce } from '../core/state.js';
import { view } from '../core/rules.js';
import { tickOutage, outageView, outageZone } from '../core/mech/outage.js';
import { journalEntries, reduceNote } from '../core/mech/journal.js';

const mk = (lab) => {
  const g = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  loadLab(g, { seed: 'TEST', ...lab });
  return g;
};
const at = (g, id) => { const z = g.zones.find((x) => x.id === id); return z.shape.type === 'circle' ? z.shape.center : z.shape.points.reduce((a, p, _, l) => ({ x: a.x + p.x / l.length, y: a.y + p.y / l.length }), { x: 0, y: 0 }); };
const fix = (g, p) => ({ ...toLatLon(g.origin, p.x, p.y), accuracy: 5 });
const start = (g) => reduce(initialState(g), { type: 'lab:start', t: 0 }, g);
const walk = (g, s, p, t0, t1, fn) => { for (let t = t0; t <= t1; t += 5000) { s = reduce(s, { type: 'position', fix: fix(g, p), t }, g); s = fn(s, t, 5000); } return s; };
const far = { x: 900, y: 900 };
// Points inside a zone on an 8 m grid (for walking into it)
const cellsOf = (z) => {
  const P = z.shape.points ?? [{ x: z.shape.center.x - z.shape.radius, y: z.shape.center.y - z.shape.radius }, { x: z.shape.center.x + z.shape.radius, y: z.shape.center.y + z.shape.radius }];
  const xs = P.map((p) => p.x), ys = P.map((p) => p.y), out = [];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 4) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 4) if (signedDistanceT({ x, y }, z.shape) < 0) out.push({ x, y });
  return out;
};

import { itemForCode } from '../core/mech/inventory.js';
const idOf = (g, name) => itemForCode(g, name)?.id;

test('outage: fixed when you get there in time, -10 when you do not', () => {
  const g = mk({ outage: { at: 1, every: 10, deadline: 3, fixSec: 10, penalty: 10 } });
  let s = start(g);
  const z0 = outageZone(s, g, 0);
  s = walk(g, s, far, 0, 59000, (s, t, dt) => tickOutage(s, g, t, dt));
  assert.equal(outageView(s, g, 60000).active, true);
  s = walk(g, s, at(g, z0), 60000, 90000, (s, t, dt) => tickOutage(s, g, t, dt));
  assert.equal(s.lab.outage.result[0], 'fixed');
  assert.equal(outageView(s, g, 90000).active, false);
  const fixedT = s.lab.outage.fixedAt[0];
  assert.equal(outageView(s, g, fixedT + 2000).justFixed, true, '"opravena" shows briefly');
  assert.equal(outageView(s, g, fixedT + 9000).justFixed, false, '…and then goes away');
  // second outage at 11 min: stay away until its deadline (14 min) passes
  s = walk(g, s, far, 95000, 15 * 60000, (s, t, dt) => tickOutage(s, g, t, dt));
  assert.equal(s.lab.outage.result[1], 'failed');
  assert.deepEqual(s.lab.log.map((e) => e.pts), [0, -10]); // fix logged (0 b) for the history
});

test('outage: same seed = same zones, other seed may differ', () => {
  const a = mk({ outage: { at: 1, every: 10 } }), b = mk({ outage: { at: 1, every: 10 } });
  const sa = start(a), sb = reduce(initialState(b), { type: 'lab:start', t: 12345 }, b);
  for (let k = 0; k < 5; k++) assert.equal(outageZone(sa, a, k), outageZone(sb, b, k));
});

test('integration: tick runs outage, first zone visit pays, journal notes', () => {
  const g = mk({
    points: { perZoneVisit: 10, visitSec: 10 },
    items: [{ id: 'sword', name: 'Meč' }],
    outage: { at: 100, every: 100, deadline: 3 },
  });
  let s = initialState(g);
  for (const m of ['score', 'outage', 'journal']) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  s = reduce(s, { type: 'lab:toggle', mechanic: 'inventory', on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:give', id: 'sword', t: 0 }, g);
  s = walk(g, s, at(g, 'namesti'), 0, 60000, (s, t) => reduce(s, { type: 'tick', t }, g));
  const v = view(s, g, 60000);
  assert.equal(s.lab.log.filter((e) => e.src === 'zone').length, 1, 'one first-visit reward');
  assert.equal(v.lab.score, 10);
  s = reduce(s, { type: 'lab:note', text: 'ahoj', t: 127000 }, g);
  assert.equal(view(s, g, 128000).lab.mech.journal.at(-1).text, 'ahoj');
});

test('first visit of a zone: flat points, no sword needed', () => {
  const g = mk({ points: { perZoneVisit: 10, visitSec: 10 } });
  let s = initialState(g);
  for (const m of ['score', 'inventory']) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  s = walk(g, s, at(g, 'north'), 0, 60000, (s, t) => reduce(s, { type: 'tick', t }, g));
  assert.deepEqual(s.lab.log.filter((e) => e.src === 'zone').map((e) => e.pts), [10]);
});

test('forge: craft a mask from filter + rag', () => {
  const sq = (x0, y0, d) => [[x0, y0], [x0 + d, y0], [x0 + d, y0 + d], [x0, y0 + d]].map(([x, y]) => { const ll = toLatLon(game0.origin, x, y); return [ll.lat, ll.lon]; });
  const game0 = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  const g = mk({
    items: [
      { id: 'rag', name: 'Hadr', kind: 'base', codes: [hashCode('Hadr')] },
      { id: 'filter', name: 'Filtr', kind: 'part', codes: [hashCode('Filtr')] },
      { id: 'mask', name: 'Plynová maska', kind: 'crafted', hidden: true },
    ],
    forge: { polygon: sq(300, 300, 30), craftSec: 20, recipes: [{ makes: 'mask', needs: ['filter', 'rag'] }] },
  });
  let s = initialState(g);
  for (const m of ['score', 'inventory']) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  s = reduce(s, { type: 'lab:give', id: idOf(g, 'hadr'), t: 1 }, g);
  s = reduce(s, { type: 'lab:give', id: idOf(g, 'hadr'), t: 2 }, g);
  assert.equal(s.lab.items.length, 2, 'codes work again and again');
  s = reduce(s, { type: 'lab:craft', recipe: 0, t: 3 }, g);
  assert.equal(s.lab.crafting, null, 'missing filter');
  s = reduce(s, { type: 'lab:give', id: idOf(g, 'FILTR'), t: 4 }, g);
  s = reduce(s, { type: 'lab:craft', recipe: 0, t: 5 }, g);
  assert.equal(s.lab.crafting, null, 'not in the forge');
  s = walk(g, s, { x: 315, y: 315 }, 5000, 10000, (s, t) => reduce(s, { type: 'tick', t }, g));
  assert.equal(s.lab.inForge, true);
  s = reduce(s, { type: 'lab:craft', recipe: 0, t: 10000 }, g);
  s = walk(g, s, { x: 315, y: 315 }, 15000, 35000, (s, t) => reduce(s, { type: 'tick', t }, g));
  assert.deepEqual(s.lab.items.map((x) => x.id), ['rag', 'mask']);
});

test('boundary: warning outside (with slack), beacon catch gives a base item', () => {
  const sqLL = (g, x0, y0, d) => [[x0, y0], [x0 + d, y0], [x0 + d, y0 + d], [x0, y0 + d]].map(([x, y]) => { const ll = toLatLon(g.origin, x, y); return [ll.lat, ll.lon]; });
  const g0 = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  const g = mk({ boundary: { polygon: sqLL(g0, -50, -50, 100), warnMargin: 5 } });
  let s = reduce(start(g), { type: 'lab:toggle', mechanic: 'boundary', on: true, t: 0 }, g);
  s = reduce(s, { type: 'position', fix: fix(g, { x: 53, y: 0 }), t: 1000 }, g);
  assert.equal(view(s, g, 1000).lab.mech.boundary.outside, false, 'within slack');
  s = reduce(s, { type: 'position', fix: fix(g, { x: 70, y: 0 }), t: 2000 }, g);
  s = reduce(s, { type: 'position', fix: fix(g, { x: 70, y: 0 }), t: 3000 }, g);
  const v = view(s, g, 3000);
  assert.equal(v.lab.mech.boundary.outside, true);
  assert.ok(v.lab.alerts.some((a) => a.kind === 'danger'));
});

test('fixed outage: the player picks one of the parts', async () => {
  const { reducePickPart } = await import('../core/mech/inventory.js');
  const g = mk({ items: [{ id: 'filter', kind: 'part' }, { id: 'bulb', kind: 'part' }, { id: 'sword', kind: 'base' }] });
  let s = reduce(start(g), { type: 'lab:toggle', mechanic: 'inventory', on: true, t: 0 }, g);
  s = { ...s, lab: { ...s.lab, partsToPick: 1 } };
  assert.equal(reducePickPart(s, g, { id: 'sword', t: 1 }), s, 'only parts');
  s = reducePickPart(s, g, { id: 'bulb', t: 1 });
  assert.deepEqual(s.lab.items.map((x) => x.id), ['bulb']);
  assert.equal(reducePickPart(s, g, { id: 'filter', t: 2 }), s, 'only one pick per repair');
});

test('part pick only while still in the zone where the outage was fixed', async () => {
  const { reducePickPart, partFence } = await import('../core/mech/inventory.js');
  const g = mk({ items: [{ id: 'filter', kind: 'part' }] });
  let s = reduce(start(g), { type: 'lab:toggle', mechanic: 'inventory', on: true, t: 0 }, g);
  s = { ...s, zones: { z1: { inside: true } }, lab: { ...s.lab, partsToPick: 1, partZone: 'z1' } };
  assert.equal(partFence(s, g, 1), s, 'still inside: nothing happens');
  const out = { ...s, zones: { z1: { inside: false } } };
  assert.equal(reducePickPart(out, g, { id: 'filter', t: 1 }), out, 'outside: no pick');
  const gone = partFence(out, g, 1);
  assert.equal(gone.lab.partsToPick, 0, 'leaving loses the part');
  assert.equal(reducePickPart(s, g, { id: 'filter', t: 1 }).lab.items.length, 1, 'inside: pick works');
});

test('review: outage never in the Kaple or a dark zone', async () => {
  const { readFileSync } = await import('node:fs');
  const { loadGame } = await import('../core/game.js');
  const { loadLab, darkNow, initialLab } = await import('../core/lab.js');
  const { outageNow } = await import('../core/mech/outage.js');
  const { safeZones } = await import('../core/mech/zonetypes.js');
  const g = loadGame(JSON.parse(readFileSync(new URL('../data/game.json', import.meta.url))));
  loadLab(g, JSON.parse(readFileSync(new URL('../data/lab.json', import.meta.url))));
  let outs = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const st = { zones: {}, lab: { ...initialLab({ dark: true, outage: true, zonetypes: true }), startedAt: seed * 1e7, seed: String(seed) } };
    const safe = safeZones(st, g);
    for (let m = 0; m < 60; m += 0.5) {
      const now = st.lab.startedAt + m * 60000;
      const o = outageNow(st, g, now), d = darkNow(st, g, now);
      if (o.active) { outs++; assert.ok(d?.zone !== o.zone && !safe.includes(o.zone), `outage in busy zone, seed ${seed} min ${m}`); }
    }
  }
  assert.ok(outs > 0);
});

test('new items: backpack limit, battery runs out and recharges, library, market, chapel', async () => {
  const { readFileSync } = await import('node:fs');
  const { loadGame } = await import('../core/game.js');
  const { loadLab } = await import('../core/lab.js');
  const { initialState, reduce } = await import('../core/state.js');
  const { view } = await import('../core/rules.js');
  const g = loadGame(JSON.parse(readFileSync(new URL('../data/game.json', import.meta.url))));
  loadLab(g, JSON.parse(readFileSync(new URL('../data/lab.json', import.meta.url))));
  let s = reduce(initialState(g), { type: 'lab:toggle', mechanic: 'inventory', on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  for (const c of ['Baterie', 'Žárovka', 'Baterie', 'Lano', 'Hadr', 'Meč']) s = reduce(s, { type: 'lab:give', id: idOf(g, c), t: 1 }, g);
  assert.equal(s.lab.items.length, 5, 'backpack holds 5');
  assert.match(s.lab.log.at(-1).label, /Batoh je plný/);
  // Svítilna (known from the start): craft it in the forge
  // zone types are off here: the fallback fixed forge polygon (zone 0's shape)
  g.lab.forge.shape = g.zones[0].shape;
  const fx = g.zones[0].shape.points.reduce((a, p, _, l) => ({ x: a.x + p.x / l.length, y: a.y + p.y / l.length }), { x: 0, y: 0 });
  const { toLatLon } = await import('../core/geo.js');
  const ll = toLatLon(g.origin, fx.x, fx.y);
  s = reduce(s, { type: 'position', fix: { ...ll, accuracy: 5 }, t: 2 }, g);
  const iFlash = g.lab.forge.recipes.findIndex((r) => r.makes === 'flashlight');
  s = reduce(s, { type: 'lab:craft', recipe: iFlash, t: 3 }, g);
  for (let t = 5000; t <= 30000; t += 5000) s = reduce(s, { type: 'tick', t }, g);
  const fl = s.lab.items.findIndex((x) => x.id === 'flashlight');
  assert.ok(fl >= 0, 'crafted');
  // Runs out after 20 min
  for (let t = 35000; t <= 21 * 60000; t += 5000) s = reduce(s, { type: 'tick', t }, g);
  let v = view(s, g, 21 * 60000);
  assert.equal(v.lab.mech.inventory.items.find((x) => x.id === 'flashlight').works, false);
  // Recharge only in the Rozvodna: empty → full in powerChargeMin, bit by bit
  {
    const { tickZoneTypes, zoneOfType } = await import('../core/mech/zonetypes.js');
    let z = reduce(s, { type: 'lab:toggle', mechanic: 'zonetypes', on: true, t: 21 * 60000 }, g);
    const pz = zoneOfType(z, g, 'power')[0];
    assert.ok(pz, 'power zone exists'); {
      z = { ...z, zones: { ...z.zones, [pz]: { ...z.zones[pz], inside: true } } };
      const fl2 = () => z.lab.items.find((x) => x.id === 'flashlight').charge;
      const need = (g.lab.zoneTypes.powerChargeMin ?? 3) * 60000;
      z = tickZoneTypes(z, g, 21 * 60000, need / 2);
      assert.ok(fl2() > 0 && fl2() < 20 * 60000, 'half way');
      z = tickZoneTypes(z, g, 21 * 60000, need);
      assert.equal(fl2(), 20 * 60000, 'full');
    }
  }
  // Zone types on: Rádio is unknown until learnt in the Knihovna
  s = reduce(s, { type: 'lab:toggle', mechanic: 'zonetypes', on: true, t: 21 * 60000 }, g);
  v = view(s, g, 21 * 60000 + 2);
  const iRadio = g.lab.forge.recipes.findIndex((r) => r.makes === 'radio');
  assert.equal(v.lab.mech.inventory.forge.recipes[iRadio].known, false);
  assert.equal(v.lab.mech.inventory.forge.recipes.find((r) => r.makes?.id === 'mask').known, true);
  const { zoneOfType } = await import('../core/mech/zonetypes.js');
  const { signedDistance } = await import('../core/geo.js');
  const go = (typeId, t) => {
    const z = g.zones.find((x) => x.id === zoneOfType(s, g, typeId)[0]);
    const cells = cellsOf(z);
    const c = cells.find((p) => signedDistance(p, z.shape) < -6) ?? cells[0];
    const ll2 = toLatLon(g.origin, c.x, c.y);
    for (let k = 0; k < 3; k++) s = reduce(s, { type: 'position', fix: { ...ll2, accuracy: 5 }, t: t + k }, g);
  };
  const T = 22 * 60000;
  go('library', T);
  s = reduce(s, { type: 'lab:learn', recipe: iRadio, t: T + 10 }, g);
  assert.ok(s.lab.known.includes(iRadio), 'learnt');
  const iTools = g.lab.forge.recipes.findIndex((r) => r.makes === 'tools');
  s = reduce(s, { type: 'lab:learn', recipe: iTools, t: T + 20 }, g);
  assert.ok(!s.lab.known.includes(iTools), 'one per visit');
  go('chapel', T + 30000);
  assert.ok(s.lab.library.readyAt > T, 'cooldown started on leaving');
  // Market: 2 base items for 1
  s = reduce(s, { type: 'lab:give', id: idOf(g, 'Hadr'), t: T + 2000 }, g);
  s = reduce(s, { type: 'lab:give', id: idOf(g, 'Lano'), t: T + 2001 }, g);
  go('market', T + 60000);
  const n0 = s.lab.items.length;
  const give = s.lab.items.map((x, i) => [x.id, i]).filter(([id]) => id === 'rag' || id === 'rope').map(([, i]) => i).slice(0, 2);
  s = reduce(s, { type: 'lab:trade', give, get: 'compass', t: T + 70000 }, g);
  assert.equal(s.lab.items.length, n0 - 1);
  assert.ok(s.lab.items.some((x) => x.id === 'compass'));
});

test('market + bakery: buy flour for an item, bake bread, sell it', async () => {
  const { readFileSync } = await import('node:fs');
  const { loadGame } = await import('../core/game.js');
  const { loadLab } = await import('../core/lab.js');
  const { initialState, reduce } = await import('../core/state.js');
  const { view } = await import('../core/rules.js');
  const { zoneOfType } = await import('../core/mech/zonetypes.js');
  const { toLatLon, signedDistance } = await import('../core/geo.js');
  const g = loadGame(JSON.parse(readFileSync(new URL('../data/game.json', import.meta.url))));
  loadLab(g, JSON.parse(readFileSync(new URL('../data/lab.json', import.meta.url))));
  let s = initialState(g);
  for (const m of ['inventory', 'zonetypes', 'codes', 'score']) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  const go = (typeId, t) => {
    const z = g.zones.find((x) => x.id === zoneOfType(s, g, typeId)[0]);
    const c = cellsOf(z).reduce((b, p) => (signedDistance(p, z.shape) < signedDistance(b, z.shape) ? p : b));
    const ll = toLatLon(g.origin, c.x, c.y);
    for (let k = 0; k < 3; k++) s = reduce(s, { type: 'position', fix: { ...ll, accuracy: 5 }, t: t + k * 1000 }, g);
  };
  go('market', 0);
  s = reduce(s, { type: 'lab:buy', give: 0, t: 5000 }, g);
  assert.ok(!s.lab.items.some((x) => x.id === 'flour'), 'nothing to pay with');
  s = reduce(s, { type: 'lab:give', id: idOf(g, 'Lano'), t: 5500 }, g);
  s = reduce(s, { type: 'lab:buy', give: 0, t: 6000 }, g);
  assert.deepEqual(s.lab.items.map((x) => x.id), ['flour'], 'paid with the rope');
  go('bakery', 30000);
  s = reduce(s, { type: 'lab:bake', t: 33000 }, g);
  for (let t = 35000; t <= 100000; t += 5000) s = reduce(s, { type: 'tick', t }, g);
  assert.ok(s.lab.items.some((x) => x.id === 'bread'), 'baked');
  go('market', 130000);
  const before = view(s, g, 133000).lab.points.total;
  s = reduce(s, { type: 'lab:sell', t: 134000 }, g);
  const { breadPrice, breadDistance } = await import('../core/mech/zonetypes.js');
  const price = breadPrice(s, g);
  assert.equal(price, Math.max(10, Math.round(breadDistance(s, g) / 100 * 8)), 'price from the distance');
  assert.equal(view(s, g, 135000).lab.points.total - before, price);
});

test('explored clues give a base item or a recipe, half and half, once each', async () => {
  const { readFileSync } = await import('node:fs');
  const { loadGame } = await import('../core/game.js');
  const { loadLab } = await import('../core/lab.js');
  const { initialState, reduce } = await import('../core/state.js');
  const g = loadGame(JSON.parse(readFileSync(new URL('../data/game.json', import.meta.url))));
  loadLab(g, { ...JSON.parse(readFileSync(new URL('../data/lab.json', import.meta.url))), backpack: 99 });
  let drops = 0;
  const n = g.points.filter((p) => !p.unlock).length * 20;
  for (let seed = 1; seed <= 20; seed++) {
    let s = reduce(initialState(g), { type: 'lab:toggle', mechanic: 'inventory', on: true, t: 0 }, g);
    s = reduce(s, { type: 'lab:toggle', mechanic: 'zonetypes', on: true, t: 0 }, g);
    s = reduce(s, { type: 'lab:start', t: seed * 1000 }, g);
    const inv = Object.fromEntries(g.points.filter((p) => !p.unlock).map((p) => [p.id, { startedAt: 0, revealAt: seed * 1000 + 1 }]));
    s = { ...s, investigations: inv };
    s = reduce(s, { type: 'tick', t: seed * 1000 + 5000 }, g);
    s = reduce(s, { type: 'tick', t: seed * 1000 + 10000 }, g);
    drops += s.lab.items.length;
    // every clue gave exactly one thing: an item or a recipe (or an item once all recipes are known)
    assert.equal(s.lab.items.length + (s.lab.known ?? []).length, n / 20);
  }
  assert.ok(drops > n * 0.25 && drops < n * 0.9, `drops ${drops} of ${n}`);
});
