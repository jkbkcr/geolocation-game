import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toLocal, toLatLon, signedDistance } from '../core/geo.js';
import { updateFence, initialFence } from '../core/geofence.js';
import { loadGame } from '../core/game.js';
import { initialState, reduce } from '../core/state.js';
import { view } from '../core/rules.js';

const data = JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url)));
const game = loadGame(data);
const o = game.origin;
const fixAt = (x, y, accuracy = 5) => { const { lat, lon } = toLatLon(o, x, y); return { lat, lon, accuracy }; };

test('toLocal/toLatLon round-trip and scale', () => {
  const p = toLocal(o, ...Object.values(toLatLon(o, 100, -50)));
  assert.ok(Math.abs(p.x - 100) < 0.01 && Math.abs(p.y + 50) < 0.01);
  const north = toLocal(o, o.lat + 0.001, o.lon); // ~111 m
  assert.ok(Math.abs(north.y - 111.2) < 0.5);
});

test('signedDistance circle and polygon', () => {
  assert.equal(signedDistance({ x: 0, y: 0 }, { type: 'circle', center: { x: 0, y: 0 }, radius: 10 }), -10);
  const sq = { type: 'polygon', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] };
  assert.equal(signedDistance({ x: 5, y: 5 }, sq), -5);
  assert.equal(signedDistance({ x: 15, y: 5 }, sq), 5);
});

test('fence: needs 2 fixes to enter, ignores inaccurate fixes, holds within margin', () => {
  let f = initialFence();
  f = updateFence(f, -1, 5); assert.equal(f.inside, false);
  f = updateFence(f, -1, 80); assert.equal(f.inside, false, 'bad fix ignored');
  f = updateFence(f, -1, 5); assert.equal(f.inside, true);
  // wobble just outside the edge: stays inside
  for (const d of [3, 8, -2, 9, 5]) { f = updateFence(f, d, 5); assert.equal(f.inside, true); }
  f = updateFence(f, 12, 5); assert.equal(f.inside, true, 'one far fix is not enough');
  f = updateFence(f, 12, 5); assert.equal(f.inside, false);
});

test('investigate only unlocks inside the hidden radius, reveals after delay', () => {
  let s = initialState(game);
  const t0 = 1_000_000;
  s = reduce(s, { type: 'position', fix: fixAt(60, 60), t: t0 }, game);
  s = reduce(s, { type: 'investigate', pointId: 'p1', t: t0 }, game);
  assert.deepEqual(s.investigations, {}, 'refused when outside');

  // p1 is at (-25, 5), radius 10. Positions are averaged over 3 fixes.
  s = reduce(s, { type: 'position', fix: fixAt(-20, 10), t: t0 + 1000 }, game);
  s = reduce(s, { type: 'position', fix: fixAt(-22, 8), t: t0 + 1500 }, game);
  s = reduce(s, { type: 'position', fix: fixAt(-27, 3), t: t0 + 1800 }, game);
  s = reduce(s, { type: 'position', fix: fixAt(-24, 6), t: t0 + 2000 }, game);
  let v = view(s, game, t0 + 2000);
  assert.equal(v.focus.id, 'p1');
  assert.equal(v.focus.canInvestigate, true);
  assert.ok(v.activeZones.includes('namesti'));

  s = reduce(s, { type: 'investigate', pointId: 'p1', t: t0 + 3000 }, game);
  v = view(s, game, t0 + 5000);
  assert.equal(v.focus.status, 'pending');
  assert.equal(v.found.length, 0);
  v = view(s, game, t0 + 13000);
  assert.equal(v.found.length, 1);
  assert.match(v.found[0].text, /kašnou/);

  const again = reduce(s, { type: 'investigate', pointId: 'p1', t: t0 + 20000 }, game);
  assert.equal(again, s, 'second investigate is a no-op');
});

test('trail thins points closer than 3 m and state is JSON-serialisable', () => {
  let s = initialState(game);
  for (let i = 0; i < 10; i++) s = reduce(s, { type: 'position', fix: fixAt(i, 0), t: i }, game);
  assert.ok(s.trail.length <= 4);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
});

test('hint areas contain the whole unlock radius but are off-centre', () => {
  for (const p of game.points) {
    const a = p.hintArea;
    const off = Math.hypot(a.center.x - p.shape.center.x, a.center.y - p.shape.center.y);
    assert.ok(off + p.shape.radius <= a.radius, `${p.id} fully inside`);
    assert.ok(off > 5, `${p.id} shifted (${off.toFixed(1)} m)`);
  }
});

test('10 m clue: noisy fixes around the spot unlock and do not flicker', () => {
  let s = initialState(game);
  // p1 at (-25, 5). Simulate standing 4 m away with ±8 m jitter.
  let rnd = 1; const r = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647 - 0.5) * 16;
  const states = [];
  for (let i = 0; i < 60; i++) {
    s = reduce(s, { type: 'position', fix: fixAt(-21 + r(), 5 + r(), 8), t: i * 1000 }, game);
    states.push(s.points.p1.inside);
  }
  const flips = states.slice(1).filter((v, i) => v !== states[i]).length;
  assert.ok(states.filter(Boolean).length > 40, 'mostly unlocked');
  assert.ok(flips <= 2, `flips: ${flips}`);
  // Walking 25 m away locks it again
  for (let i = 0; i < 6; i++) s = reduce(s, { type: 'position', fix: fixAt(0, 5, 8), t: 70000 + i * 1000 }, game);
  assert.equal(s.points.p1.inside, false);
});

test('resetPosition forgets position and fences but keeps progress', () => {
  let s = initialState(game);
  for (let i = 0; i < 4; i++) s = reduce(s, { type: 'position', fix: fixAt(-25, 5), t: i * 1000 }, game);
  s = reduce(s, { type: 'investigate', pointId: 'p1', t: 5000 }, game);
  s = reduce(s, { type: 'resetPosition', t: 6000 }, game);
  assert.equal(s.position, null);
  assert.equal(s.points.p1.inside, false);
  assert.ok(s.investigations.p1);
});
