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
  dark: [{ zone: 'namesti', atMin: 2 }],
  beacon: { everyMin: 1, radius: 25, points: 20, spots: [[game.origin.lat, game.origin.lon], [49.33, 13.71]] },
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

test('lab: riddle answer and codes add points once', () => {
  let s = all(initialState(game), 0);
  s = reduce(s, { type: 'lab:start', t: 0 }, game);
  s = reduce(s, { type: 'lab:answer', pointId: 'p1', answer: 'slunce', t: 1 }, game);
  s = reduce(s, { type: 'lab:answer', pointId: 'p1', answer: ' mesic ', t: 2 }, game);
  s = reduce(s, { type: 'lab:code', code: 'světlo', t: 3 }, game);
  s = reduce(s, { type: 'lab:code', code: 'SVETLO', t: 4 }, game);
  s = reduce(s, { type: 'lab:code', code: 'nope', t: 5 }, game);
  const v = view(s, game, 10);
  assert.equal(s.lab.attempts.p1, 1);
  assert.equal(v.lab.score, 15 + 15);
});

test('lab is inert without lab config', () => {
  const g2 = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
  const v = view(initialState(g2), g2, 0);
  assert.equal(v.lab, null);
});
