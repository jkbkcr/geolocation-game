import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOverrides } from '../core/labconfig.js';

test('overrides merge objects, replace arrays, change game settings', () => {
  const game = { settings: { revealDelaySec: 10 }, points: [{ id: 'a', radius: 8 }] };
  const lab = { dark: { at: 5, every: 20, duration: 10, zones: ['x', 'y'] }, messages: [{ at: 1, text: 'a' }] };
  const r = applyOverrides(game, lab, { game: { pointRadius: 12, revealDelaySec: 5 }, lab: { dark: { every: 15, zones: ['y'] }, messages: [] } });
  assert.deepEqual(r.lab.dark, { at: 5, every: 15, duration: 10, zones: ['y'] });
  assert.deepEqual(r.lab.messages, []);
  assert.equal(r.game.points[0].radius, 12);
  assert.equal(r.game.settings.revealDelaySec, 5);
  assert.equal(game.points[0].radius, 8, 'defaults untouched');
});

test('clues override replaces the whole map', () => {
  const r = applyOverrides({ settings: {}, points: [] }, { clues: { a: { type: 'fake' }, b: { type: 'riddle' } } }, { lab: { clues: { b: { type: 'fake' } } } });
  assert.deepEqual(r.lab.clues, { b: { type: 'fake' } });
});

test('items, recipes and trolls come only from lab.json (old saved copies ignored)', async () => {
  const { applyOverrides } = await import('../core/labconfig.js');
  const defs = { items: [{ id: 'sword' }, { id: 'rag' }], forge: { craftSec: 20, recipes: [{ makes: 'a' }] }, forest: { radius: 100, spawn: [{ at: 5 }], monsters: [{ id: 't' }] } };
  const r = applyOverrides({ settings: {}, points: [] }, defs, { lab: { savedWith: 69, items: [{ id: 'sword', zoneRate: 5 }], forge: { craftSec: 30, recipes: [] }, forest: { radius: 80, monsters: [] }, contamination: { at: 1 } } });
  assert.deepEqual(r.lab.items, defs.items);
  assert.deepEqual(r.lab.forge, { craftSec: 30, recipes: [{ makes: 'a' }] });
  assert.deepEqual(r.lab.forest, { radius: 80, spawn: [{ at: 5 }], monsters: [{ id: 't' }] });
  assert.equal(r.lab.contamination, undefined);
});

test('default messages added later show up in older saved settings', () => {
  const defs = { messages: [{ at: 1, text: 'a' }, { at: 3, text: 'm', image: 'x.jpg', added: 33 }] };
  const old = applyOverrides({ settings: {}, points: [] }, defs, { lab: { messages: [{ at: 2, text: 'mine' }] } });
  assert.deepEqual(old.lab.messages.map((m) => m.text), ['mine', 'm']);
  const newer = applyOverrides({ settings: {}, points: [] }, defs, { lab: { savedWith: 37, messages: [{ at: 2, text: 'mine' }] } });
  assert.deepEqual(newer.lab.messages.map((m) => m.text), ['mine'], 'deleted on purpose after v37 stays deleted');
});

test('saving keeps only values that differ from the defaults', async () => {
  const { diffOverrides } = await import('../core/labconfig.js');
  const gameData = { settings: { revealDelaySec: 10 }, points: [{ radius: 8 }] };
  const labData = { seed: undefined, beacon: { every: 5, radius: 30 }, messages: [{ at: 1, text: 'a' }], items: [{ id: 's', name: 'Meč', codes: ['x'] }] };
  const d = diffOverrides({ game: { pointRadius: 8, revealDelaySec: 5, hintRadius: 15 },
    lab: { savedWith: 38, seed: '', startAt: '', beacon: { every: 5, radius: 20 }, messages: [{ text: 'a', at: 1 }], items: [{ name: 'Meč', id: 's', codes: ['x'] }] } }, gameData, labData);
  assert.deepEqual(d, { game: { revealDelaySec: 5 }, lab: { savedWith: 38, beacon: { radius: 20 } } });
});

test('event types come from lab.json; saved copies keep only on/off and length', async () => {
  const fs = await import('node:fs');
  const defs = JSON.parse(fs.readFileSync(new URL('../data/lab.json', import.meta.url)));
  const saved = { events: { startMin: [20, 30], types: [
    { id: 'timeHunt', name: 'Hon na čas', durationMin: 10 }, { id: 'gates', name: 'Zavřené brány' },
    { id: 'drought', name: 'Sucho', durationMin: 7, on: false }] } };
  const r = applyOverrides({ settings: {}, points: [] }, defs, { lab: saved });
  const ids = r.lab.events.types.map((t) => t.id);
  assert.deepEqual(ids, defs.events.types.map((t) => t.id));
  assert.ok(!ids.includes('timeHunt') && !ids.includes('gates'));
  const d = r.lab.events.types.find((t) => t.id === 'drought');
  assert.equal(d.durationMin, 7); assert.equal(d.on, false);
  assert.deepEqual(r.lab.events.startMin, [20, 30]);
});
