// One entry point for the mechanics in this folder, so core/lab.js only
// needs a few one-line hooks: actions, tick, score sources, view.
import { tickOutage, outageView, initialOutage, reduceRemoteFix } from './outage.js';
import { journalEntries, reduceNote } from './journal.js';
import { attachZoneClues, isPointHidden } from './places.js';
import { giveItem, inventoryView, attachForge, forgeFence, reduceCraft, tickForge, giveRandom, effect, tickBattery, reduceDrop, reduceMoveItem, reducePickPart, partFence } from './inventory.js';
import { inactiveZones, isZoneActive, zoneOfType } from './zonetypes.js';
import { libraryFence, reduceBank, reduceLearn, reduceTrade, reduceBuy, reduceSell, reduceBake, tickZoneTypes, zoneTypesView } from './zonetypes.js';
import { outageZone } from './outage.js';
import { attachBoundary, boundaryFence, boundaryView, insideBoundary } from './boundary.js';
import { zoneEarns, isPlaying, addPoints } from '../lab.js';
import { tickEvents, eventsView } from './events.js';
import { tickQuests, questsView } from './quests.js';
import { tickForest, forestView, forestPayPoints, reduceSharpen } from './forest.js';

export { inactiveZones, isZoneActive, isPointHidden, giveItem, giveRandom, effect, insideBoundary };

// Called once from loadLab: precompute shapes for the mechanics here.
export function attachMech(game, data) {
  attachZoneClues(game);
}
export function attachMechAfter(game) {
  attachForge(game); attachBoundary(game);
}
export const MECH_ACTIONS = ['lab:note', 'lab:noteDelete', 'lab:craft', 'lab:drop', 'lab:learn', 'lab:trade', 'lab:buy', 'lab:sell', 'lab:bake', 'lab:pickPart', 'lab:bank', 'lab:remoteFix', 'lab:moveItem', 'lab:sharpen'];
export const initialMech = () => ({ outage: initialOutage(), notes: [], items: [], got: {}, inForge: false, crafting: null, outside: false, outsideCount: 0 });

const on = (state, m) => !!state.lab?.enabled?.[m];

// Dead (killed by a troll, forest.js): no inventory, zones or trades until
// revived in the Kaple. Only notes in the Deník still work.
export const isDead = (state) => state.lab?.dead != null;

export function reduceMech(state, action, game) {
  if (isDead(state) && action.type !== 'lab:note' && action.type !== 'lab:noteDelete') return state;
  if (action.type === 'lab:sharpen') return reduceSharpen(state, game, action);
  if (action.type === 'lab:craft') return reduceCraft(state, game, action);
  if (action.type === 'lab:drop') return reduceDrop(state, game, action);
  if (action.type === 'lab:moveItem') return reduceMoveItem(state, game, action);
  if (action.type === 'lab:learn') return reduceLearn(state, game, action);
  if (action.type === 'lab:trade') return reduceTrade(state, game, action);
  if (action.type === 'lab:buy') return reduceBuy(state, game, action);
  if (action.type === 'lab:sell') return reduceSell(state, game, action);
  if (action.type === 'lab:bake') return reduceBake(state, game, action);
  if (action.type === 'lab:pickPart') return reducePickPart(state, game, action);
  if (action.type === 'lab:bank') return reduceBank(state, game, action);
  if (action.type === 'lab:remoteFix') return reduceRemoteFix(state, game);
  return reduceNote(state, action);
}

// From the lab tick while the game runs.
export function tickMech(state, game, t, dt) {
  // While dead the rest of the game goes on (curses run out, the event,
  // forging and baking stop), but the player is "nowhere": no zone, no
  // position. Only the forest sees the real position (revival in the Kaple).
  const dead = isDead(state);
  let s = dead ? { ...state, zones: {}, position: null, lab: { ...state.lab, inForge: false } } : state;
  if (on(s, 'outage')) s = tickOutage(s, game, t, dt);
  if (on(s, 'events')) s = tickEvents(s, game, t);
  if (on(s, 'quests')) s = tickQuests(s, game, t);
  if (on(s, 'inventory')) s = tickZoneTypes(tickBattery(tickForge(s, game, t, dt), game, dt), game, t, dt); // Pekárna, Svatyně
  if (on(s, 'score')) s = zoneVisits(s, game, t, dt);
  if (dead) s = { ...s, zones: state.zones, position: state.position, lab: { ...s.lab, inForge: state.lab.inForge } };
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
    if (s.lab.visited?.[z.id] != null || !isZoneActive(s, game, z.id)) continue;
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
  if (on(s, 'inventory')) s = partFence(forgeFence(s, game), game, s.position.t);
  s = libraryFence(s, game, s.position.t); // Knihovna: visits and cooldown
  if (!isPlaying(s, game, s.position.t)) return s;
  if (on(s, 'boundary')) s = boundaryFence(s, game);
  return s;
}

// Score items for the points overview (SCORE_SOURCES in core/lab.js).
// Outage points are one-off entries in the points log already.
export function mechScore(state, game, { now }) {
  const items = [];
  const fpay = on(state, 'forest') ? forestPayPoints(state, game) : 0;
  if (fpay) items.push({ src: 'item', pts: fpay, label: 'Lovecká zbroj v Lese' });
  return items;
}

// Text warnings for the bar over the map.
const mmss = (ms) => { const s = Math.max(0, Math.round((ms ?? 0) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function mechAlerts(m) {
  const out = [];
  const O = m?.outage, B = m?.boundary, F = m?.inventory?.forge;
  if (B?.outside) out.push({ kind: 'danger', text: `🚧 JSI MIMO HERNÍ ÚZEMÍ${B.distance ? ` (${B.distance} m za hranicí)` : ''}! Vrať se zpátky.` });
  // Inside a special zone its panel on the map says everything; here only
  // what matters once you have left (interrupted forging / baking).
  if (F?.crafting && !F.inside) out.push({ kind: 'warn', text: `⚒ Kování přerušeno – vrať se do kovárny (${Math.round(F.crafting.progress * 100)} %)` });
  if (O?.active) out.push({ kind: O.progress > 0 ? 'warn' : 'danger', text: O.progress > 0
    ? `⚠ Lámeš kletbu: ${Math.round(O.progress * 100)} % – zůstaň v zóně ${O.zoneName}`
    : `⚠ KLETBA v zóně ${O.zoneName}! Dojdi tam do ${mmss(O.endsInMs)}, jinak −${O.penalty} b.` });
  else if (O?.justFixed) out.push({ kind: 'info', text: '✓ Kletba zlomena.' });
  // Rádio: what's coming
  const F2 = m?.forecast;
  if (F2 && O?.next && !O.active && O.next.inMs <= F2 * 60000) out.push({ kind: 'info', text: `📻 Za ${mmss(O.next.inMs)} vypukne kletba v zóně ${O.next.zoneName}` });
  const Z = m?.zoneTypes;
  if (Z?.bakery && !Z.bakery.inside && Z.bakery.progress != null) out.push({ kind: 'warn', text: `🍞 Pečení přerušeno – vrať se do Pekárny (${Math.round(Z.bakery.progress * 100)} %)` });
  for (const it of m?.inventory?.items ?? []) if (it.battery && !it.works) out.push({ kind: 'warn', text: `🔋 ${it.name}: vyčerpaný krystal – nabij ji v Svatyni` });
  // Les
  const L = m?.forest;
  if (L?.dead) out.push({ kind: 'danger', text: `💀 ${L.dead.by ? `${L.dead.by} tě zabil. ` : ''}JSI MRTVÝ – nemůžeš nic dělat, dokud nedojdeš do Kaple 🕯 (tam ožiješ).` });
  else if (L?.near) out.push(L.near.canKill
    ? { kind: 'warn', text: `⚔ Bojuješ: ${L.near.icon} ${L.near.name} – ${Math.round(L.near.progress * 100)} %, zůstaň u něj` }
    : { kind: 'info', text: `🧝 ${L.near.icon} ${L.near.name} tě nevidí.` });
  else if (L?.inside) out.push({ kind: 'info', text: `🌲 Jsi v Lese – vidíš jen to, co je v něm${L.monsters.length ? ` (${L.monsters.length}× troll)` : ''}` });
  if (L?.dull && !L?.dead) out.push({ kind: 'warn', text: '🪨 Meč je po boji tupý – naostři ho Brouskem v Inventáři, jinak tě další troll zabije.' });
  else if (L?.startsInMs > 0 && (L.startsInMs <= 60000 || (m?.forecast && L.startsInMs <= m.forecast * 60000))) out.push({ kind: 'info', text: `🌲 Za ${mmss(L.startsInMs)} vyroste Les` });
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
  const O = on(state, 'outage') ? outageView(state, game, now) : null;
  const zn = (id) => game.zones.find((z) => z.id === id)?.name ?? id;
  // What comes next (for the Rádio forecast)
  if (O?.nextInMs != null && O.k != null) O.next = { inMs: O.nextInMs, zoneName: zn(outageZone(state, game, O.k + 1)) };
  return {
    outage: O,
    forecast: effect(state, game, 'forecast'),
    hintsInFog: !!effect(state, game, 'hintsInFog'), // Svítilna
    partsToPick: on(state, 'inventory') ? state.lab?.partsToPick ?? 0 : 0,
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
