// One entry point for the mechanics in this folder, so core/lab.js only
// needs a few one-line hooks: actions, tick, score sources, view.
import { journalEntries, reduceNote } from './journal.js';
import { attachZoneClues, isPointHidden } from './places.js';
import { giveItem, inventoryView, attachForge, forgeFence, reduceCraft, tickForge, giveRandom, effect, reduceDrop, reduceMoveItem } from './inventory.js';
import { inactiveZones, isZoneActive, zoneOfType } from './zonetypes.js';
import { libraryFence, libraryFind, reduceBank, reduceTrade, reduceBuy, reduceSell, reduceBake, tickZoneTypes, zoneTypesView } from './zonetypes.js';
import { attachBoundary, boundaryFence, boundaryView, insideBoundary } from './boundary.js';
import { zoneEarns, isPlaying, addPoints } from '../lab.js';
import { tickEvents, eventsView } from './events.js';
import { tickQuests, questsView } from './quests.js';
import { tickForest, forestView, forestsAt, inForest, attachForest } from './forest.js';
import { tickAltarBeacon, altarBeaconView } from './beacon.js';

export { inactiveZones, isZoneActive, isPointHidden, giveItem, giveRandom, effect, insideBoundary, forestsAt, inForest };

// Called once from loadLab: precompute shapes for the mechanics here.
export function attachMech(game, data) {
  attachZoneClues(game);
}
export function attachMechAfter(game) {
  attachForge(game); attachBoundary(game); attachForest(game);
}
export const MECH_ACTIONS = ['lab:note', 'lab:noteDelete', 'lab:craft', 'lab:drop', 'lab:trade', 'lab:buy', 'lab:sell', 'lab:bake', 'lab:bank', 'lab:moveItem'];
export const initialMech = () => ({ notes: [], items: [], got: {}, inForge: false, crafting: null, outside: false, outsideCount: 0 });

const on = (state, m) => !!state.lab?.enabled?.[m];

// Dead (killed by a troll, forest.js): no inventory, zones or trades until
// revived in the Oltář. Only notes in the Deník still work.
export const isDead = (state) => state.lab?.dead != null;

export function reduceMech(state, action, game) {
  if (isDead(state) && action.type !== 'lab:note' && action.type !== 'lab:noteDelete') return state;
  if (action.type === 'lab:craft') return reduceCraft(state, game, action);
  if (action.type === 'lab:drop') return reduceDrop(state, game, action);
  if (action.type === 'lab:moveItem') return reduceMoveItem(state, game, action);
  if (action.type === 'lab:trade') return reduceTrade(state, game, action);
  if (action.type === 'lab:buy') return reduceBuy(state, game, action);
  if (action.type === 'lab:sell') return reduceSell(state, game, action);
  if (action.type === 'lab:bake') return reduceBake(state, game, action);
  if (action.type === 'lab:bank') return reduceBank(state, game, action);
  return reduceNote(state, action);
}

// From the lab tick while the game runs.
export function tickMech(state, game, t, dt) {
  // While dead the rest of the game goes on (the event; forging and baking
  // stop), but the player is "nowhere": no zone, no
  // position. Only the forest sees the real position (revival in the Oltář).
  const dead = isDead(state);
  let s = dead ? { ...state, zones: {}, position: null, lab: { ...state.lab, inForge: false } } : state;
  if (on(s, 'events')) s = tickEvents(s, game, t);
  if (on(s, 'quests')) s = tickQuests(s, game, t);
  if (on(s, 'inventory')) s = tickZoneTypes(tickForge(s, game, t, dt), game, t, dt); // výroba, Pekárna
  if (on(s, 'score')) s = zoneVisits(s, game, t, dt);
  if (dead) s = { ...s, zones: state.zones, position: state.position, lab: { ...s.lab, inForge: state.lab.inForge } };
  if (on(s, 'beacon')) s = tickAltarBeacon(s, game, t);
  if (on(s, 'forest')) s = tickForest(s, game, t, dt);
  return s;
}

// First visit of a zone: a flat one-off reward (points.perZoneVisit) once
// you've been inside visitSec (walking past the edge doesn't count).
function zoneVisits(state, game, t, dt) {
  const P = game.lab?.points ?? {};
  if (!(P.perZoneVisit > 0)) return state;
  // Time of the current stay in each zone (starts again after leaving)
  const vm = {};
  for (const z of game.zones) if (state.zones[z.id]?.inside) vm[z.id] = (state.lab.visitMs?.[z.id] ?? 0) + dt;
  let s = { ...state, lab: { ...state.lab, visitMs: vm } };
  for (const z of game.zones) {
    if (s.lab.visited?.[z.id] != null || !isZoneActive(s, game, z.id) || z.id === game.lab?.start?.zone) continue;
    if (!s.zones[z.id]?.inside || (s.lab.visitMs?.[z.id] ?? 0) < (P.visitSec ?? 10) * 1000) continue;
    const pts = P.perZoneVisit;
    s = { ...s, lab: { ...s.lab, visited: { ...(s.lab.visited ?? {}), [z.id]: t } } };
    s = addPoints(s, 'zone', pts, `Nová zóna: ${z.name}`, t);
  }
  return s;
}

// After every position fix (core/state.js): forge, Knihovna, boundary.
export function onPositionMech(state, game) {
  if (!game.lab || !state.lab || !state.position || isDead(state)) return state;
  let s = state;
  if (on(s, 'inventory')) s = forgeFence(s, game);
  s = libraryFence(s, game); // Knihovna: inside or not
  s = libraryFind(s, game, s.position.t); // Knihovna: a piece of the map every 5 min
  if (!isPlaying(s, game, s.position.t)) return s;
  if (on(s, 'boundary')) s = boundaryFence(s, game);
  return s;
}

// Score items for the points overview (SCORE_SOURCES in core/lab.js).
export function mechScore(state, game, { now }) {
  const items = [];
  return items;
}

// Text warnings for the bar over the map.
const mmss = (ms) => { const s = Math.max(0, Math.round((ms ?? 0) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function mechAlerts(m) {
  const out = [];
  const B = m?.boundary, F = m?.inventory?.forge;
  if (B?.outside) out.push({ kind: 'danger', text: `🚧 JSI MIMO HERNÍ ÚZEMÍ${B.distance ? ` (${B.distance} m za hranicí)` : ''}! Vrať se zpátky.` });
  // Inside a special zone its panel on the map says everything; here only
  // what matters once you have left (interrupted forging / baking).
  if (F?.crafting && !F.crafting.inside) out.push({ kind: 'warn', text: `⚒ Výroba přerušena – vrať se do zóny ${F.crafting.zoneName} (${Math.round(F.crafting.progress * 100)} %)` });
  const Z = m?.zoneTypes;
  if (Z?.bakery && !Z.bakery.inside && Z.bakery.progress != null) out.push({ kind: 'warn', text: `🍞 Pečení přerušeno – vrať se do Pekárny (${Math.round(Z.bakery.progress * 100)} %)` });
  // Maják (from the Oltář)
  const MB = m?.altarBeacon;
  if (MB?.active) out.push({ kind: 'warn', text: `✦ Maják: doběhni k němu do ${mmss(MB.endsInMs)} (+${MB.points} b, ${MB.dist} m)` });
  // Les
  const L = m?.forest;
  if (L?.dead) out.push({ kind: 'danger', text: `💀 ${L.dead.by ? `${L.dead.by} tě zabil. ` : ''}JSI MRTVÝ – nemůžeš nic dělat, dokud nedojdeš k Oltáři 🕯 (tam ožiješ).` });
  else if (L?.heard) out.push({ kind: L.sword?.sharp ? 'warn' : 'danger', text: `👣 Slyšíš kroky… ${L.heard.icon} ${L.heard.name} je ${L.heard.d} m od tebe${L.sword?.sharp ? ' (meč máš ostrý)' : ' – NEMÁŠ OSTRÝ MEČ!'}` });
  if (L?.dull && !L?.dead) out.push({ kind: 'warn', text: '⚒ Meč je po boji tupý – naostří se sám v Kovárně, jinak tě další troll zabije.' });
  // Výprava
  const Q = m?.quests;
  if (Q?.open) out.push({ kind: 'warn', text: `🧭 VÝPRAVA ${Q.open.k + 1}/${Q.open.n}: dojdi na označené místo do ${mmss(Q.open.endsInMs)} (+${Q.open.pts} b)` });
  else if (Q?.nextInMs != null && Q.nextInMs <= 60000) out.push({ kind: 'info', text: `🧭 Další výprava za ${mmss(Q.nextInMs)}` });
  // Náhodná událost
  const E = m?.event;
  if (E?.bag && E.bag.have > E.bag.slots) out.push({ kind: 'danger', text: `🎒 ROZBITÝ BATOH: vejdou se jen ${E.bag.slots} předměty, máš ${E.bag.have}. Vyhoď je v Inventáři${E.bag.dropInMs != null ? `, jinak za ${mmss(E.bag.dropInMs)} vypadnou nejnovější` : ''}.` });
  if (E?.active) out.push({ kind: 'warn', text: `${E.icon ?? '❗'} ${E.name}${E.endsInMs != null ? ` – ještě ${mmss(E.endsInMs)}` : ''}: ${E.text}` });
  else if (E && E.startsInMs > 0 && E.startsInMs <= 60000) out.push({ kind: 'info', text: `${E.icon ?? '❗'} Za ${mmss(E.startsInMs)} začne událost: ${E.name}` });
  return out;
}

export function mechView(state, game, now) {
  return {
    altarBeacon: on(state, 'beacon') ? altarBeaconView(state, game, now) : null,
    zoneTypes: on(state, 'zonetypes') ? zoneTypesView(state, game, now) : null,
    journal: on(state, 'journal') ? journalEntries(state, game, now) : null,
    inventory: on(state, 'inventory') ? inventoryView(state, game, now) : null,
    boundary: on(state, 'boundary') ? boundaryView(state, game) : null,
    compass: !!effect(state, game, 'compass'),
    quests: on(state, 'quests') ? questsView(state, game, now) : null,
    forest: on(state, 'forest') ? forestView(state, game, now) : null,
    event: on(state, 'events') ? eventsView(state, game, now) : null,
    forgeAt: (() => { // Kovárna: its zone (zone types) or the fixed polygon
      const z = game.zones.find((x) => x.id === zoneOfType(state, game, 'forge')[0]);
      const q = z ? z.shape.points : game.lab?.forge?.shape?.points;
      return q?.length ? { x: q.reduce((a, b) => a + b.x, 0) / q.length, y: q.reduce((a, b) => a + b.y, 0) / q.length } : null; })(),
  };
}
