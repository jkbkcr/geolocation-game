import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from '../core/game.js';
import { toLatLon } from '../core/geo.js';
import { LocalTransport } from '../transport/local.js';
import { SimulatedWalker } from '../location/simulated.js';

const game = loadGame(JSON.parse(readFileSync(new URL('./fixture-game.json', import.meta.url))));
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('LocalTransport persists investigations and restores them', () => {
  const storage = memStorage();
  let t = 0;
  const tr = new LocalTransport(game, { storage, now: () => t });
  const seen = [];
  tr.onState((s) => seen.push(s));
  const fix = (x, y) => ({ ...toLatLon(game.origin, x, y), accuracy: 5 });
  tr.sendAction({ type: 'position', fix: fix(-25, 5) }); t += 1000;
  tr.sendAction({ type: 'position', fix: fix(-24, 4) }); t += 1000;
  tr.sendAction({ type: 'investigate', pointId: 'p1' });
  assert.ok(seen.length >= 3);
  const restored = new LocalTransport(game, { storage });
  assert.ok(restored.getState().investigations.p1);
});

test('SimulatedWalker moves along its route at walking speed', () => {
  const w = new SimulatedWalker({ origin: game.origin, route: [[game.origin.lat, game.origin.lon], [toLatLon(game.origin, 100, 0).lat, toLatLon(game.origin, 100, 0).lon]], speedMps: 2, pauseSec: 0 });
  for (let i = 0; i < 10; i++) w.step(1);
  assert.ok(Math.abs(w.pos.x - 20) < 0.01);
  w.goTo(0, 50); w.wait = 0;
  for (let i = 0; i < 100; i++) w.step(1);
  assert.deepEqual(w.pos, { x: 0, y: 50 });
});
