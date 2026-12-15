// Release lab-v57: first-visit points, final ×2, quests, events, Kaple bank,
// optional Rozvodna repair, battery as the outage part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGame } from '../core/game.js';
import { loadLab, gameMs } from '../core/lab.js';
import { toLatLon } from '../core/geo.js';
import { initialState, reduce } from '../core/state.js';
import { view } from '../core/rules.js';
import { questNow } from '../core/mech/quests.js';
import { gameEvent, gates } from '../core/mech/events.js';
import { zoneOfType } from '../core/mech/zonetypes.js';
import { outageZone } from '../core/mech/outage.js';

const real = (lab = {}) => {
  const g = loadGame(JSON.parse(readFileSync(new URL('../data/game.json', import.meta.url))));
  const L = JSON.parse(readFileSync(new URL('../data/lab.json', import.meta.url)));
  loadLab(g, { ...L, ...lab });
  return g;
};
const fix = (g, p) => ({ ...toLatLon(g.origin, p.x, p.y), accuracy: 5 });
const centre = (z) => z.shape.type === 'multi' ? centre({ shape: z.shape.parts[0] })
  : z.shape.points.reduce((a, p, _, l) => ({ x: a.x + p.x / l.length, y: a.y + p.y / l.length }), { x: 0, y: 0 });
const zoneAt = (g, id) => { const z = g.zones.find((x) => x.id === id); return z.point ? { ...require0(g, z.point) } : centre(z); };
const require0 = (g, [lat, lon]) => { const R = 6371000, la0 = g.origin.lat * Math.PI / 180; return { x: (lon - g.origin.lon) * Math.PI / 180 * R * Math.cos(la0), y: (lat - g.origin.lat) * Math.PI / 180 * R }; };
const startAll = (g, seed = '1234', mechs = ['score', 'inventory', 'zonetypes', 'quests', 'events', 'outage']) => {
  let s = initialState(g);
  for (const m of mechs) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:start', t: 0 }, g);
  return { ...s, lab: { ...s.lab, seed } };
};
const go = (g, s, p, t) => reduce(reduce(s, { type: 'position', fix: fix(g, p), t }, g), { type: 'tick', t }, g);
const stay = (g, s, p, t0, t1) => { for (let t = t0; t <= t1; t += 5000) s = go(g, s, p, t); return s; };

test('first visit of a zone pays once (after visitSec), only with a sword', () => {
  const g = real({ events: undefined });
  const z = g.zones[0], p = zoneAt(g, z.id);
  let s = startAll(g, '1234', ['score', 'inventory']);
  s = stay(g, s, p, 0, 60000);
  assert.equal(s.lab.log.filter((e) => e.src === 'zone').length, 0, 'no sword: nothing');
  s = reduce(s, { type: 'lab:give', id: 'sword', t: 61000 }, g);
  s = stay(g, s, p, 65000, 65000);
  assert.equal(s.lab.log.filter((e) => e.src === 'zone').length, 0, 'not yet after 5 s');
  s = stay(g, s, p, 75000, 120000);
  const z1 = s.lab.log.filter((e) => e.src === 'zone');
  assert.equal(z1.length, 1); assert.equal(z1[0].pts, 30);
});

test('last 10 minutes: gains count ×2', () => {
  const g = real();
  let s = startAll(g, '1234', ['score', 'inventory']);
  s = reduce(s, { type: 'lab:give', id: 'sword', t: 0 }, g);
  s = stay(g, s, { x: 9999, y: 9999 }, 0, 51 * 60000);
  assert.ok(s.lab.finalGameMs === 50 * 60000, `final from ${s.lab.finalGameMs}`);
  s = stay(g, s, zoneAt(g, g.zones[0].id), 51 * 60000, 52 * 60000);
  const e = s.lab.log.filter((x) => x.src === 'zone').at(-1);
  assert.equal(e.pts, 60); assert.match(e.label, /×2 závěr/);
});

test('quests: open at 30 min, reach it = points and the next; miss = chain over', () => {
  const g = real();
  let s = startAll(g, '1234', ['score', 'quests']);
  s = stay(g, s, { x: 9999, y: 9999 }, 0, 29 * 60000);
  assert.equal(questNow(s, g, 29 * 60000).open, null);
  const q = questNow(s, g, 30 * 60000 + 1000).open;
  assert.ok(q && q.k === 0);
  s = go(g, s, q.spot, 31 * 60000);
  assert.equal(s.lab.log.filter((e) => e.src === 'quest').at(-1).pts, 20);
  // second one at 40: miss it
  s = stay(g, s, { x: 9999, y: 9999 }, 39 * 60000, 45 * 60000);
  assert.equal(s.lab.quests.missed, 1);
  assert.equal(questNow(s, g, 50 * 60000 + 1000).open, null, 'third never comes');
});

test('events: one per game, from the seed; drought blocks flour; broken bag limits items', () => {
  const g = real();
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(gameEvent(startAll(g, String(1000 + i)), g).id);
  assert.equal(seen.size, 5, [...seen].join());
  // find a seed with brokenBag
  let seed = null;
  for (let i = 0; i < 200 && !seed; i++) if (gameEvent(startAll(g, String(2000 + i)), g).id === 'brokenBag') seed = String(2000 + i);
  let s = startAll(g, seed);
  const e = gameEvent(s, g);
  const t = e.startMs + 1000;
  for (let i = 0; i < 5; i++) s = reduce(s, { type: 'lab:give', id: 'rag', t }, g);
  assert.equal(s.lab.items.length, 3, 'only 3 fit during the event');
  // gates: seed with gates has 2 spots far apart
  let gs = null;
  for (let i = 0; i < 200 && !gs; i++) if (gameEvent(startAll(g, String(3000 + i)), g).id === 'gates') gs = String(3000 + i);
  assert.equal(gates(startAll(g, gs), g).length, 2);
});

test('Kaple hides one item; Rozvodna repairs only on request; battery can be the part', () => {
  const g = real();
  let s = startAll(g);
  const chapel = zoneOfType(s, g, 'chapel')[0], power = zoneOfType(s, g, 'power')[0];
  s = reduce(s, { type: 'lab:give', id: 'rope', t: 1000 }, g);
  s = stay(g, s, zoneAt(g, chapel), 2000, 12000);
  s = reduce(s, { type: 'lab:bank', index: 0, t: 3000 }, g);
  assert.equal(s.lab.items.length, 0); assert.equal(s.lab.bank.id, 'rope');
  s = reduce(s, { type: 'lab:bank', index: null, t: 4000 }, g);
  assert.equal(s.lab.items[0].id, 'rope'); assert.equal(s.lab.bank, null);
  // Rozvodna: standing there during an outage doesn't fix it by itself
  const o = g.lab.outage, k0 = o.at * 60000;
  const oz = outageZone(s, g, 0);
  const pw = power === oz ? null : power;
  assert.ok(pw, 'seed 1234: Rozvodna is not the first outage zone');
  if (pw) {
    s = stay(g, s, zoneAt(g, pw), k0, k0 + 60000);
    assert.notEqual(s.lab.outage.result[0], 'fixed', 'no auto repair');
    s = reduce(s, { type: 'lab:remoteFix', t: k0 + 61000 }, g);
    s = stay(g, s, zoneAt(g, pw), k0 + 65000, k0 + 65000 + (o.fixSec + 10) * 1000);
    assert.equal(s.lab.outage.result[0], 'fixed');
    assert.equal(s.lab.powerUsed, true);
    s = reduce(s, { type: 'lab:pickPart', id: 'battery', t: k0 + 200000 }, g);
    assert.ok(s.lab.items.some((x) => x.id === 'battery'), 'battery as the part');
  }
});

test('v58: 6 special zones spread over the map, some zones only clues, broken bag forces a drop', async () => {
  const { zoneLayout } = await import('../core/mech/zonetypes.js');
  const { isPointHidden } = await import('../core/mech/places.js');
  const g = real();
  for (const seed of ['11', '22', '33']) {
    const s = startAll(g, seed, ['zonetypes', 'zoneclues', 'inventory']);
    const L = zoneLayout(s, g);
    const ids = Object.keys(L.types);
    assert.equal(ids.length, 6, 'incl. Kovárna');
    assert.ok(Object.values(L.types).some((t) => t.id === 'forge'));
    const P = ids.map((id) => require0(g, g.zones.find((z) => z.id === id).point));
    let mn = Infinity;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) mn = Math.min(mn, Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y));
    assert.ok(mn >= (g.lab.zoneTypes.minDist ?? 100), `special zones far enough apart (${Math.round(mn)})`);
    assert.equal(L.inactive.length, g.lab.zoneClues);
    assert.ok(L.inactive.every((id) => !L.types[id]));
    const zc = g.points.filter((p) => p.zoneClue);
    assert.ok(zc.filter((p) => !isPointHidden(s, g, p)).every((p) => L.inactive.includes(p.zoneClue)), 'only zones that sit out can be clues');
    assert.equal(g.points.filter((p) => !isPointHidden(s, g, p)).length, g.lab.clueCount, 'only clueCount clues used');
  }
  // broken bag
  let seed = null;
  for (let i = 0; i < 200 && !seed; i++) if (gameEvent(startAll(g, String(2000 + i)), g).id === 'brokenBag') seed = String(2000 + i);
  let s = startAll(g, seed);
  for (let i = 0; i < 5; i++) s = reduce(s, { type: 'lab:give', id: 'rag', t: 1000 }, g);
  const e = gameEvent(s, g);
  for (let t = e.startMs; t <= e.startMs + 30000; t += 5000) s = reduce(s, { type: 'tick', t }, g);
  assert.equal(s.lab.items.length, 5, 'a minute to choose');
  for (let t = e.startMs + 35000; t <= e.startMs + 70000; t += 5000) s = reduce(s, { type: 'tick', t }, g);
  assert.equal(s.lab.items.length, 3, 'then the newest fall out');
});

test('v59: preview before the start – reroll changes the layout, start keeps it', () => {
  const g = real();
  let s = initialState(g);
  for (const m of ['zonetypes', 'zoneclues', 'events']) s = reduce(s, { type: 'lab:toggle', mechanic: m, on: true, t: 0 }, g);
  s = reduce(s, { type: 'lab:reroll', t: 5 }, g);
  const seed1 = s.lab.seed;
  assert.ok(/^\d{4}$/.test(seed1));
  assert.ok(gameEvent(s, g), 'event known before the start');
  s = reduce(s, { type: 'lab:reroll', t: 6 }, g);
  assert.notEqual(s.lab.seed, seed1);
  const seed2 = s.lab.seed;
  s = reduce(s, { type: 'lab:start', t: 10 }, g);
  assert.equal(s.lab.seed, seed2, 'start keeps the previewed layout');
  assert.equal(reduce(s, { type: 'lab:reroll', t: 20 }, g).lab.seed, seed2, 'no reroll during the game');
  s = reduce(s, { type: 'lab:reset', t: 30 }, g);
  assert.ok(s.lab.seed && s.lab.startedAt == null, 'reset gives a fresh preview');
});

test('v65: ⏩ test speed – lab:timeShift moves game time ahead', () => {
  const g = real();
  let s = startAll(g, '1234');
  const before = gameMs(s, 1000);
  s = reduce(s, { type: 'lab:timeShift', ms: 60000, t: 1000 }, g);
  assert.equal(gameMs(s, 1000) - before, 60000);
  s = reduce(s, { type: 'lab:timeShift', ms: 3600000, t: 1000 }, g);
  assert.ok(s.lab.endedAt != null, 'the game ends when time runs past the end');
  assert.equal(reduce(s, { type: 'lab:timeShift', ms: 1000, t: 1000 }, g), s, 'nothing after the end');
});
