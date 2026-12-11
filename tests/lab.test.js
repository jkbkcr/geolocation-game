import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from '../core/game.js';
import { loadLab, hashCode } from '../core/lab.js';
import { toLatLon } from '../core/geo.js';
import { initialState, reduce } from '../core/state.js';
import { view } from '../core/rules.js';

const game = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
loadLab(game, {
  points: { perZoneMinute: 1, perClue: 10, perRiddle: 15 },
  dark: { at: 2, every: 20, duration: 10, zones: ['namesti'] },
  beacon: { every: 1, radius: 25, points: 20, spots: [[game.origin.lat, game.origin.lon], [49.33, 13.71]] },
  clues: { p1: { type: 'riddle', question: '?', answers: ['Měsíc'] } },
  codes: [{ hash: hashCode('SVETLO'), points: 15 }],
});
const fix = (x, y) => ({ ...toLatLon(game.origin, x, y), accuracy: 5 });
const all = (s, t) => ['dark', 'score', 'beacon', 'clues', 'codes'].reduce((s, m) => reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t }, game), s);

test('lab: zone time scores, zone goes dark and locks its clue, beacon pays on move', () => {
  let s = all(initialState(game), 0);
  s = reduce(s, { type: 'lab:start', t: 0 }, game);
  // Stand at p1 (-25, 5), inside 'square'
  for (let t = 0; t <= 90000; t += 5000) {
    s = reduce(s, { type: 'position', fix: fix(-24, 5), t }, game);
    s = reduce(s, { type: 'tick', t }, game);
  }
  let v = view(s, game, 90000);
  assert.ok(v.lab.zoneMin >= 1.4 && v.lab.zoneMin <= 1.6, `zone minutes ${v.lab.zoneMin}`);
  assert.equal(v.lab.beaconHits, 1, 'inside the origin beacon when it moved at 1 min');
  assert.equal(v.focus.canInvestigate, true);
  // After 2 min the square is dark: no more zone time, clue locked
  for (let t = 95000; t <= 180000; t += 5000) {
    s = reduce(s, { type: 'position', fix: fix(-24, 5), t }, game);
    s = reduce(s, { type: 'tick', t }, game);
  }
  v = view(s, game, 180000);
  assert.deepEqual(v.lab.dark, ['namesti']);
  assert.ok(v.lab.zoneMin < 2.1);
  assert.equal(v.focus.canInvestigate, false);
  assert.equal(v.focus.locked, true);
});

test('lab: codes add points once', () => {
  let s = all(initialState(game), 0);
  s = reduce(s, { type: 'lab:start', t: 0 }, game);
  s = reduce(s, { type: 'lab:code', code: 'světlo', t: 3 }, game);
  s = reduce(s, { type: 'lab:code', code: 'SVETLO', t: 4 }, game);
  s = reduce(s, { type: 'lab:code', code: 'nope', t: 5 }, game);
  const v = view(s, game, 10);
  assert.equal(v.lab.score, 15);
});

test('lab is inert without lab config', () => {
  const g2 = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  const v = view(initialState(g2), g2, 0);
  assert.equal(v.lab, null);
});

test('clock: relative and fixed times, start code', async () => {
  const { resolveAt } = await import('../core/lab.js');
  const day = Date.UTC(2026, 11, 18); // stands in for local midnight
  assert.equal(resolveAt(45, 1000, day), 1000 + 45 * 60000);
  assert.equal(resolveAt('+45', 1000, day), 1000 + 45 * 60000);
  assert.equal(resolveAt('+45', null, day), null, 'relative needs a start');
  assert.equal(resolveAt('21:30', null, day), day + (21 * 60 + 30) * 60000, 'fixed works before start');
  assert.equal(resolveAt('00:15', null, day), day + (24 * 60 + 15) * 60000, 'after midnight');

  const g = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  loadLab(g, { end: { at: '+30' }, messages: [{ at: '+1', text: 'a' }] }, { dayStartMs: day });
  let s = reduce(initialState(g), { type: 'lab:toggle', mechanic: 'messages', on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 1000 }, g);
  s = reduce(s, { type: 'investigate', pointId: g.points[0].id, t: 2000 }, g);
  s = { ...s, trail: [[0, 0], [5, 5]] };
  // Vynulovat: back to "not started", progress gone, switches kept
  s = reduce(s, { type: 'lab:reset', t: 3000 }, g);
  assert.equal(s.lab.startedAt, null);
  assert.equal(s.lab.enabled.messages, true);
  assert.deepEqual(s.investigations, {}); assert.deepEqual(s.trail, []);
  s = reduce(s, { type: 'lab:start', t: 5000 }, g);
  assert.equal(s.lab.startedAt, 5000);
  let v = view(s, g, 5000 + 60000);
  assert.equal(v.lab.messages.length, 1);
  assert.equal(v.lab.end.inMs, 29 * 60000);
  v = view(s, g, 5000 + 31 * 60000);
  assert.ok(v.lab.messages.some((m) => m.id.startsWith('end')));
  assert.equal(v.lab.ended, true);
});

test('clock: pause freezes game time, resume continues, end stops scoring', () => {
  const g = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  loadLab(g, { messages: [{ at: 1, every: 2, text: 'opakuj' }] });
  let s = reduce(initialState(g), { type: 'lab:toggle', mechanic: 'messages', on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  s = reduce(s, { type: 'lab:pause', t: 60000 }, g);
  assert.equal(view(s, g, 10 * 60000).lab.elapsedMs, 60000, 'frozen while paused');
  s = reduce(s, { type: 'lab:resume', t: 10 * 60000 }, g);
  assert.equal(view(s, g, 11 * 60000).lab.elapsedMs, 2 * 60000);
  // messages repeat: at game minute 1, 3, 5 …
  assert.deepEqual(view(s, g, 12.5 * 60000).lab.messages.map((m) => m.id), ['m0-0', 'm0-1'], 'history keeps every repetition');
  s = reduce(s, { type: 'lab:end', t: 13 * 60000 }, g);
  const v = view(s, g, 20 * 60000);
  assert.equal(v.lab.status, 'ended');
  assert.equal(v.lab.elapsedMs, 4 * 60000);
});

test('dark rotation: one zone at a time, comes back', () => {
  const g = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  loadLab(g, { dark: { at: 5, every: 20, duration: 10, zones: ['namesti', 'north', 'east'] } });
  let s = reduce(initialState(g), { type: 'lab:toggle', mechanic: 'dark', on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  const at = (min) => view(s, g, min * 60000).lab;
  assert.deepEqual(at(4).dark, []);
  assert.equal(at(4).darkInfo.next.zone, 'Náměstí');
  assert.deepEqual(at(6).dark, ['namesti']);
  assert.deepEqual(at(16).dark, [], 'back after 10 min');
  assert.deepEqual(at(26).dark, ['north']);
  assert.deepEqual(at(66).dark, ['namesti'], 'cycles');
});

test('random beacon: inside a zone, same seed = same places, new start = new places', async () => {
  const { beaconSpot } = await import('../core/lab.js');
  const { signedDistance } = await import('../core/geo.js');
  const g = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  loadLab(g, { beacon: { mode: 'random', seed: 'noc1', every: 5, radius: 25, spots: [] } });
  const s = { lab: { startedAt: 1 } };
  const a = [0, 1, 2, 3].map((k) => beaconSpot(s, g, k));
  const b = [0, 1, 2, 3].map((k) => beaconSpot({ lab: { startedAt: 999 } }, g, k));
  assert.deepEqual(a, b, 'seed wins over start time');
  for (const p of a) assert.ok(g.zones.some((z) => signedDistance(p, z.shape) <= 0));
  g.lab.beacon.seed = '';
  const c = beaconSpot({ lab: { startedAt: 1 } }, g, 0), d = beaconSpot({ lab: { startedAt: 2 } }, g, 0);
  assert.notDeepEqual(c, d);
});

test('area beacon: on a street within the radius; move button jumps it', async () => {
  const { beaconSpot, attachRoads, reduceLab } = await import('../core/lab.js');
  const g = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  loadLab(g, { beacon: { mode: 'area', areaRadius: 200, seed: 'x', every: 5, radius: 25, spots: [] } });
  // no street data: anywhere in the circle
  for (let k = 0; k < 20; k++) { const p = beaconSpot({ lab: {} }, g, k); assert.ok(Math.hypot(p.x, p.y) <= 200); }
  attachRoads(g, { roads: [{ p: [-500, 50, 500, 50] }, { p: [0, -1000, 0, -900] }] });
  for (let k = 0; k < 20; k++) {
    const p = beaconSpot({ lab: {} }, g, k);
    assert.ok(Math.abs(p.y - 50) < 1e-9 && Math.hypot(p.x, p.y) <= 200, 'on the nearby street');
  }
  const s0 = { lab: { beaconShift: 0 } };
  const { reduce } = await import('../core/state.js');
  const s1 = reduce(s0, { type: 'lab:beaconMove' }, g);
  assert.equal(s1.lab.beaconShift, 1);
  assert.notDeepEqual(beaconSpot(s0, g, 3), beaconSpot(s1, g, 3));
});

test('points overview: log + zones + clues; fixed start waits; one seed for all', async () => {
  const { pointsOverview, addPoints, gameRng } = await import('../core/lab.js');
  const g = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  loadLab(g, { seed: 'abc', points: { perZoneMinute: 2 }, beacon: { mode: 'area', count: 3, every: 0.5, radius: 25, spots: [] } });
  let s = reduce(initialState(g), { type: 'lab:toggle', mechanic: 'score', on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  s = { ...s, lab: { ...s.lab, zoneMs: { namesti: 150000 } } };
  s = addPoints(s, 'outage', -10, 'Porucha', 1000);
  const o = pointsOverview(s, g, 5000);
  assert.equal(o.total, -5);  // 2.5 min * 2 b = 5, porucha -10
  assert.deepEqual(o.bySrc.map((b) => b.src).sort(), ['outage', 'zone']);
  assert.equal(o.log[0].label, 'Porucha');
  // same seed -> same numbers, whatever the start time
  const a = gameRng(s, g, 'x')(), b = gameRng({ lab: { startedAt: 99 } }, g, 'x')();
  assert.equal(a, b);
  // three beacons at once, every 30 s
  s = reduce(s, { type: 'lab:toggle', mechanic: 'beacon', on: true, t: 0 }, g);
  const v = view(s, g, 40000).lab.beacon;
  assert.equal(v.centers.length, 3); assert.equal(v.period, 1);
  // fixed start time in the future: waiting, game time 0
  g.lab.startAt = '23:00'; g.lab.dayStartMs = 0;
  const s2 = reduce(initialState(g), { type: 'lab:start', t: 22 * 3600000 }, g);
  assert.equal(view(s2, g, 22.5 * 3600000).lab.waitingMs, 1800000);
  assert.equal(view(s2, g, 23.5 * 3600000).lab.elapsedMs, 1800000);
});
