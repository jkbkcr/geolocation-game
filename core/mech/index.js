// One entry point for the mechanics in this folder, so core/lab.js only
// needs a few one-line hooks: actions, tick, score sources, view.
import { tickOutage, outageView, initialOutage } from './outage.js';
import { tickContamination, contaminationView, contaminationPoints, isContaminated } from './contamination.js';
import { journalEntries, reduceNote } from './journal.js';
import { attachPlaces, isPointHidden } from './places.js';
import { attachPaint, paintAt, paintScore, paintView } from './paint.js';
import { itemForCode, reduceItemCode, zoneRate, inventoryView, attachForge, forgeFence, reduceCraft, tickForge, giveRandom, effect, tickBattery, reduceRecharge, reduceDrop, reducePickPart, partFence } from './inventory.js';
import { libraryFence, reduceLearn, reduceTrade, reduceBuy, reduceSell, reduceBake, tickZoneTypes, zoneTypesView } from './zonetypes.js';
import { outageZone } from './outage.js';
import { contaminationZones } from './contamination.js';
import { attachBoundary, boundaryFence, boundaryView, insideBoundary } from './boundary.js';
import { zoneEarns, isPlaying } from '../lab.js';

export { isContaminated, isPointHidden, itemForCode, reduceItemCode, giveRandom, effect, insideBoundary };

// Called once from loadLab: precompute shapes for the mechanics here.
export function attachMech(game, data) {
  attachPlaces(game, data.codes);
}
export function attachMechAfter(game) {
  attachPaint(game); attachForge(game); attachBoundary(game);
}
export const MECH_ACTIONS = ['lab:note', 'lab:noteDelete', 'lab:craft', 'lab:recharge', 'lab:drop', 'lab:learn', 'lab:trade', 'lab:buy', 'lab:sell', 'lab:bake', 'lab:pickPart'];
export const initialMech = () => ({ outage: initialOutage(), contamMs: {}, notes: [], painted: {}, items: [], got: {}, zoneBonusMs: {}, inForge: false, crafting: null, outside: false, outsideCount: 0 });

const on = (state, m) => !!state.lab?.enabled?.[m];

export function reduceMech(state, action, game) {
  if (action.type === 'lab:craft') return reduceCraft(state, game, action);
  if (action.type === 'lab:recharge') return reduceRecharge(state, game, action);
  if (action.type === 'lab:drop') return reduceDrop(state, game, action);
  if (action.type === 'lab:learn') return reduceLearn(state, game, action);
  if (action.type === 'lab:trade') return reduceTrade(state, game, action);
  if (action.type === 'lab:buy') return reduceBuy(state, game, action);
  if (action.type === 'lab:sell') return reduceSell(state, game, action);
  if (action.type === 'lab:bake') return reduceBake(state, game, action);
  if (action.type === 'lab:pickPart') return reducePickPart(state, game, action);
  return reduceNote(state, action);
}

// From the lab tick while the game runs.
export function tickMech(state, game, t, dt) {
  let s = state;
  if (on(s, 'outage')) s = tickOutage(s, game, t, dt);
  if (on(s, 'contamination')) s = tickContamination(s, game, t, dt);
  if (on(s, 'inventory')) s = tickZoneTypes(tickBattery(tickForge(s, game, t, dt), game, dt), game, t, dt); // Pekárna, Rozvodna
  // Items (e.g. the sword): zones pay faster; Ochranný oblek: contaminated
  // zones pay more. The extra is kept apart so the overview shows it as its own line.
  if (!on(s, 'score')) return s;
  const contam = on(s, 'contamination') ? effect(s, game, 'contamPays') : null;
  const bonus = { ...(s.lab.zoneBonusMs ?? {}) };
  let changed = false;
  for (const z of game.zones) {
    if (!s.zones[z.id]?.inside || !zoneEarns(s, game, z.id, t)) continue;
    const rate = zoneRate(s, game) * (contam && isContaminated(s, game, z.id, t) ? contam : 1);
    if (rate !== 1) { bonus[z.id] = (bonus[z.id] ?? 0) + dt * (rate - 1); changed = true; }
  }
  return changed ? { ...s, lab: { ...s.lab, zoneBonusMs: bonus } } : s;
}

// After every position fix (core/state.js): paint zones, forge, boundary.
export function onPositionMech(state, game) {
  if (!game.lab || !state.lab || !state.position) return state;
  let s = state;
  if (on(s, 'inventory')) s = partFence(forgeFence(s, game), game, s.position.t);
  s = libraryFence(s, game, s.position.t); // Knihovna: visits and cooldown
  if (!isPlaying(s, game, s.position.t)) return s;
  if (on(s, 'boundary')) s = boundaryFence(s, game);
  if (on(s, 'paint') && !(on(s, 'boundary') && s.lab.outside)) s = paintAt(s, game, s.position, s.position.accuracy ?? 0);
  return s;
}

// Score items for the points overview (SCORE_SOURCES in core/lab.js).
// Outage points are one-off entries in the points log already.
export function mechScore(state, game, { now }) {
  const items = [];
  if (on(state, 'paint')) items.push(...paintScore(state, game));
  const pb = Math.floor((state.lab?.paintBonus ?? 0) * (game.lab?.paint?.perCell ?? 0.5));
  if (on(state, 'paint') && pb) items.push({ src: 'item', pts: pb, label: 'Barevný válec' });
  const bonusMin = Object.values(state.lab?.zoneBonusMs ?? {}).reduce((a, b) => a + b, 0) / 60000;
  const bonus = Math.floor(bonusMin * (game.lab?.points?.perZoneMinute ?? 1));
  if (bonus) items.push({ src: 'item', pts: bonus, label: 'Rychlejší body v zónách' });
  const c = contaminationPoints(state, game);
  if (c) items.push({ src: 'contamination', pts: c, label: 'Čas v zamořené zóně' });
  if (on(state, 'codes')) {
    for (const p of game.points) {
      const inv = state.investigations?.[p.id];
      if (p.unlock && !isPointHidden(state, game, p) && inv && now >= inv.revealAt) items.push({ src: 'place', pts: p.points ?? 0, label: p.title, t: inv.revealAt });
    }
  }
  return items;
}

// Text warnings for the bar over the map.
const mmss = (ms) => { const s = Math.max(0, Math.round((ms ?? 0) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function mechAlerts(m) {
  const out = [];
  const C = m?.contamination, O = m?.outage, B = m?.boundary, F = m?.inventory?.forge;
  if (B?.outside) out.push({ kind: 'danger', text: `🚧 JSI MIMO HERNÍ ÚZEMÍ${B.distance ? ` (${B.distance} m za hranicí)` : ''}! Vrať se zpátky.` });
  if (F?.crafting) out.push({ kind: F.inside ? 'info' : 'warn', text: F.inside
    ? `⚒ Kuješ ${F.crafting.makes?.name ?? ''}: ${Math.round(F.crafting.progress * 100)} % – zůstaň v kovárně`
    : `⚒ Kování přerušeno – vrať se do kovárny (${Math.round(F.crafting.progress * 100)} %)` });
  else if (F?.inside) out.push({ kind: 'info', text: '⚒ Jsi v kovárně – otevři Inventář a vykuj si předmět' });
  if (C?.inside) out.push(C.protected
    ? { kind: 'warn', text: `😷 Zamořená zóna ${C.insideName} – plynová maska tě chrání` }
    : { kind: 'danger', text: `☢ ZAMOŘENÁ ZÓNA ${C.insideName}! Ztrácíš ${C.perMinute} b/min – odejdi. (ztraceno ${C.lost} b)` });
  if (O?.active) out.push({ kind: O.progress > 0 ? 'warn' : 'danger', text: O.progress > 0
    ? `⚠ Opravuješ poruchu: ${Math.round(O.progress * 100)} % – zůstaň v zóně ${O.zoneName}`
    : `⚠ PORUCHA v zóně ${O.zoneName}! Dojdi tam do ${mmss(O.endsInMs)}, jinak −${O.penalty} b.` });
  else if (O?.justFixed) out.push({ kind: 'info', text: '✓ Porucha opravena.' });
  if (C?.zones.length && !C.inside) out.push({ kind: 'warn', text: `☢ Zamořeno: ${C.names.join(', ')} – ještě ${mmss(C.endsInMs)}` });
  // Rádio: what's coming
  const F2 = m?.forecast;
  if (F2 && O?.next && !O.active && O.next.inMs <= F2 * 60000) out.push({ kind: 'info', text: `📻 Za ${mmss(O.next.inMs)} vypukne porucha v zóně ${O.next.zoneName}` });
  if (F2 && C?.next && !C.zones.length && C.next.inMs <= F2 * 60000) out.push({ kind: 'info', text: `📻 Za ${mmss(C.next.inMs)} bude zamořeno: ${C.next.names.join(', ')}` });
  // Zone types: what you can do where you stand
  const Z = m?.zoneTypes;
  for (const h of Z?.here ?? []) {
    if (h.id === 'library') {
      const L = Z.library;
      out.push({ kind: 'info', text: L.canLearn ? '📚 Jsi v Knihovně – otevři Inventář a nauč se jeden recept'
        : L.learned ? '📚 Recept naučen. Další můžeš až za chvíli po odchodu z Knihovny.'
        : `📚 Knihovna: další recept se můžeš naučit za ${mmss(L.readyInMs)}` });
    } else if (h.id === 'market') out.push({ kind: 'info', text: `🏪 Tržiště – v Inventáři vyměníš ${Z.market?.give ?? 2} základní předměty za 1` });
    else if (h.id === 'power') {
      const P = Z.power;
      const fix = P.used ? 'opravu na dálku už jsi využil' : O?.active ? 'odtud opravuješ poruchu na dálku (jen jednou za hru)' : 'jednou za hru tu opravíš poruchu na dálku';
      out.push({ kind: 'info', text: `⚡ Rozvodna – ${fix}${P.charging ? ` · nabíjení baterií ${Math.round(P.charging * 100)} %` : ''}` });
    }
    else if (h.id === 'bakery') out.push({ kind: 'info', text: Z.bakery?.progress != null ? `🍞 Pečeš chléb: ${Math.round(Z.bakery.progress * 100)} % – zůstaň v Pekárně` : '🍞 Pekárna – z mouky tu v Inventáři upečeš chléb' });
    else if (h.id === 'chapel') out.push({ kind: 'info', text: '🕯 Kaple – tady jsi v bezpečí' });
  }
  if (Z?.bakery && !Z.bakery.inside && Z.bakery.progress != null) out.push({ kind: 'warn', text: `🍞 Pečení přerušeno – vrať se do Pekárny (${Math.round(Z.bakery.progress * 100)} %)` });
  if ((m?.partsToPick ?? 0) > 0) out.push({ kind: 'warn', text: '🔧 Vyber si díl v Inventáři hned – když odejdeš ze zóny, propadne' });
  if (Z && !Z.library.inside && Z.library.readyInMs > 0) out.push({ kind: 'info', text: `📚 Další recept v Knihovně za ${mmss(Z.library.readyInMs)}` });
  for (const it of m?.inventory?.items ?? []) if (it.battery && !it.works) out.push({ kind: 'warn', text: `🔋 ${it.name}: vybitá baterie – vyměň ji v Inventáři` });
  return out;
}

export function mechView(state, game, now) {
  const O = on(state, 'outage') ? outageView(state, game, now) : null;
  const C = on(state, 'contamination') ? contaminationView(state, game, now) : null;
  const zn = (id) => game.zones.find((z) => z.id === id)?.name ?? id;
  // What comes next (for the Rádio forecast)
  if (O?.nextInMs != null && O.k != null) O.next = { inMs: O.nextInMs, zoneName: zn(outageZone(state, game, O.k + 1)) };
  if (C?.nextInMs != null && C.k != null) C.next = { inMs: C.nextInMs, names: contaminationZones(state, game, C.k + 1).map(zn) };
  return {
    outage: O,
    contamination: C,
    forecast: effect(state, game, 'forecast'),
    hintsInFog: !!effect(state, game, 'hintsInFog'), // Svítilna
    partsToPick: on(state, 'inventory') ? state.lab?.partsToPick ?? 0 : 0,
    zoneTypes: on(state, 'zonetypes') ? zoneTypesView(state, game, now) : null,
    journal: on(state, 'journal') ? journalEntries(state, game, now) : null,
    paint: on(state, 'paint') ? paintView(state, game) : null,
    inventory: on(state, 'inventory') ? inventoryView(state, game, now) : null,
    boundary: on(state, 'boundary') ? boundaryView(state, game) : null,
    compass: !!effect(state, game, 'compass'),
    places: game.points.filter((p) => p.unlock && !isPointHidden(state, game, p)).map((p) => ({ id: p.id, title: p.title })),
    
  };
}
