// One entry point for the mechanics in this folder, so core/lab.js only
// needs a few one-line hooks: actions, tick, score sources, view.
import { tickOutage, outageView, initialOutage, reduceRemoteFix } from './outage.js';
import { tickContamination, contaminationView, contaminationPoints, suitPoints, isContaminated } from './contamination.js';
import { journalEntries, reduceNote } from './journal.js';
import { attachPlaces, isPointHidden } from './places.js';
import { attachPaint, paintAt, paintScore, paintView } from './paint.js';
import { giveItem, zoneRate, inventoryView, attachForge, forgeFence, reduceCraft, tickForge, giveRandom, effect, tickBattery, reduceDrop, reducePickPart, partFence } from './inventory.js';
import { libraryFence, reduceBank, reduceLearn, reduceTrade, reduceBuy, reduceSell, reduceBake, tickZoneTypes, zoneTypesView } from './zonetypes.js';
import { outageZone } from './outage.js';
import { attachBoundary, boundaryFence, boundaryView, insideBoundary } from './boundary.js';
import { zoneEarns, isPlaying, addPoints } from '../lab.js';
import { tickEvents, eventsView, visitFactor } from './events.js';
import { tickQuests, questsView } from './quests.js';
import { tickForest, forestView, forestPoints, forestPayPoints } from './forest.js';

export { isContaminated, isPointHidden, giveItem, giveRandom, effect, insideBoundary };

// Called once from loadLab: precompute shapes for the mechanics here.
export function attachMech(game, data) {
  attachPlaces(game, data.codes ?? []);
}
export function attachMechAfter(game) {
  attachPaint(game); attachForge(game); attachBoundary(game);
}
export const MECH_ACTIONS = ['lab:note', 'lab:noteDelete', 'lab:craft', 'lab:drop', 'lab:learn', 'lab:trade', 'lab:buy', 'lab:sell', 'lab:bake', 'lab:pickPart', 'lab:bank', 'lab:remoteFix'];
export const initialMech = () => ({ outage: initialOutage(), contamMs: {}, notes: [], painted: {}, items: [], got: {}, zoneBonusMs: {}, inForge: false, crafting: null, outside: false, outsideCount: 0 });

const on = (state, m) => !!state.lab?.enabled?.[m];

export function reduceMech(state, action, game) {
  if (action.type === 'lab:craft') return reduceCraft(state, game, action);
  if (action.type === 'lab:drop') return reduceDrop(state, game, action);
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
  let s = state;
  if (on(s, 'outage')) s = tickOutage(s, game, t, dt);
  if (on(s, 'contamination')) s = tickContamination(s, game, t, dt);
  if (on(s, 'forest')) s = tickForest(s, game, t, dt);
  if (on(s, 'events')) s = tickEvents(s, game, t);
  if (on(s, 'quests')) s = tickQuests(s, game, t);
  if (on(s, 'inventory')) s = tickZoneTypes(tickBattery(tickForge(s, game, t, dt), game, dt), game, t, dt); // Pekárna, Svatyně
  // Items (e.g. the sword): zones pay faster; Ochranný oblek: contaminated
  // zones pay more. The extra is kept apart so the overview shows it as its own line.
  if (!on(s, 'score')) return s;
  s = zoneVisits(s, game, t);
  if (!(game.lab?.points?.perZoneMinute > 0)) return s; // old rule: points for time in zones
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

// First visit of a zone: a one-off reward once you've been inside visitSec
// (so walking past the edge doesn't count). Meč / Ostrý meč multiply it;
// event "Hon na čas" halves it after its time limit.
function zoneVisits(state, game, t) {
  const P = game.lab?.points ?? {};
  if (!(P.perZoneVisit > 0)) return state;
  let s = state;
  for (const z of game.zones) {
    if (s.lab.visited?.[z.id] != null || (s.lab.zoneMs?.[z.id] ?? 0) < (P.visitSec ?? 10) * 1000) continue;
    const pts = Math.round(P.perZoneVisit * zoneRate(s, game) * visitFactor(s, game, t));
    s = { ...s, lab: { ...s.lab, visited: { ...(s.lab.visited ?? {}), [z.id]: t } } };
    s = addPoints(s, 'zone', pts, `Nová zóna: ${z.name}`, t);
  }
  return s;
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
  const fp = on(state, 'forest') ? forestPoints(state, game) : 0;
  if (fp) items.push({ src: 'forest', pts: fp, label: 'Zranění od příšer' });
  const fpay = on(state, 'forest') ? forestPayPoints(state, game) : 0;
  if (fpay) items.push({ src: 'item', pts: fpay, label: 'Lovecká zbroj v Lese' });
  const c = contaminationPoints(state, game);
  if (c) items.push({ src: 'contamination', pts: c, label: 'Čas v zamoření' });
  const sp = suitPoints(state, game);
  if (sp) items.push({ src: 'item', pts: sp, label: 'Ochranný oblek v zamoření' });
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
  if (C?.inside) out.push(C.suit ? { kind: 'info', text: `🥼 Jsi v zamoření – oblek tě chrání a dostáváš ${C.suitPerMinute} b/min` }
    : C.protected ? { kind: 'warn', text: '😷 Jsi v zamoření – plynová maska tě chrání' }
    : { kind: 'danger', text: `☢ JSI V ZAMOŘENÍ! Ztrácíš ${C.perMinute} b/min – uteč z mraku. (ztraceno ${C.lost} b)` });
  if (O?.active) out.push({ kind: O.progress > 0 ? 'warn' : 'danger', text: O.progress > 0
    ? `⚠ Lámeš kletbu: ${Math.round(O.progress * 100)} % – zůstaň v zóně ${O.zoneName}`
    : `⚠ KLETBA v zóně ${O.zoneName}! Dojdi tam do ${mmss(O.endsInMs)}, jinak −${O.penalty} b.` });
  else if (O?.justFixed) out.push({ kind: 'info', text: '✓ Kletba zlomena.' });
  if (C?.clouds?.length && !C.inside && C.nearM != null && C.nearM < 60) out.push({ kind: 'warn', text: `☢ Mrak zamoření je ${C.nearM} m od tebe` });
  // Rádio: what's coming
  const F2 = m?.forecast;
  if (F2 && O?.next && !O.active && O.next.inMs <= F2 * 60000) out.push({ kind: 'info', text: `📻 Za ${mmss(O.next.inMs)} vypukne kletba v zóně ${O.next.zoneName}` });
  if (F2 && C?.startsInMs > 0 && C.startsInMs <= F2 * 60000) out.push({ kind: 'info', text: `📻 Za ${mmss(C.startsInMs)} se objeví mraky zamoření` });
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
      const fix = P.used ? 'zlomení na dálku už jsi využil' : O?.remote ? 'lámeš kletbu na dálku – zůstaň tu' : O?.canRemote ? 'můžeš zlomit kletbu na dálku (tlačítko v Inventáři, jen jednou za hru)' : 'jednou za hru tu můžeš zlomit kletbu na dálku';
      out.push({ kind: 'info', text: `✨ Svatyně – ${fix}${P.charging ? ' · nabíjíš předměty s krystalem' : ''}` });
    }
    else if (h.id === 'bakery') out.push({ kind: 'info', text: Z.bakery?.progress != null ? `🍞 Pečeš chléb: ${Math.round(Z.bakery.progress * 100)} % – zůstaň v Pekárně` : `🍞 Pekárna – z mouky tu v Inventáři upečeš chléb (prodáš za ${Z.breadPrice} b)` });
    else if (h.id === 'chapel') out.push({ kind: 'info', text: `🕯 Kaple – bezpečí a skrýš na 1 předmět (${Z.chapel?.bank ? `ukryto: ${Z.chapel.bank.name}` : 'prázdná'})` });
  }
  if (Z?.bakery && !Z.bakery.inside && Z.bakery.progress != null) out.push({ kind: 'warn', text: `🍞 Pečení přerušeno – vrať se do Pekárny (${Math.round(Z.bakery.progress * 100)} %)` });
  if ((m?.partsToPick ?? 0) > 0) out.push({ kind: 'warn', text: '🔧 Vyber si díl v Inventáři hned – když odejdeš ze zóny, propadne' });
  if (Z && !Z.library.inside && Z.library.readyInMs > 0) out.push({ kind: 'info', text: `📚 Další recept v Knihovně za ${mmss(Z.library.readyInMs)}` });
  for (const it of m?.inventory?.items ?? []) if (it.battery && !it.works) out.push({ kind: 'warn', text: `🔋 ${it.name}: vyčerpaný krystal – nabij ji v Svatyni` });
  // Les
  const L = m?.forest;
  if (L?.near) out.push(L.near.canKill
    ? { kind: 'warn', text: `⚔ Bojuješ: ${L.near.icon} ${L.near.name} – ${Math.round(L.near.progress * 100)} %, zůstaň u něj` }
    : L.near.hidden ? { kind: 'info', text: `🧝 ${L.near.icon} ${L.near.name} tě v kápi nevidí. Na něj potřebuješ lepší meč.` }
    : { kind: 'danger', text: `${L.near.icon} ${L.near.name} TĚ NAPADL! Ztrácíš ${L.hurtPerMinute} b/min – uteč, na něj potřebuješ lepší meč.` });
  else if (L?.inside) out.push({ kind: 'info', text: `🌲 Jsi v Lese – vidíš, co se v něm skrývá${L.monsters.length ? ` (${L.monsters.length}× příšera)` : ''}` });
  else if (L?.startsInMs > 0 && (L.startsInMs <= 60000 || (m?.forecast && L.startsInMs <= m.forecast * 60000))) out.push({ kind: 'info', text: `🌲 Za ${mmss(L.startsInMs)} vyroste Les` });
  // Výprava
  const Q = m?.quests;
  if (Q?.open) out.push({ kind: 'warn', text: `🧭 VÝPRAVA ${Q.open.k + 1}/${Q.open.n}: dojdi na označené místo do ${mmss(Q.open.endsInMs)} (+${Q.open.pts} b)` });
  else if (Q?.nextInMs != null && Q.nextInMs <= 60000) out.push({ kind: 'info', text: `🧭 Další výprava za ${mmss(Q.nextInMs)}` });
  // Náhodná událost
  const E = m?.event;
  if (E?.active) out.push({ kind: 'warn', text: `${E.icon ?? '❗'} ${E.name}${E.endsInMs != null ? ` – ještě ${mmss(E.endsInMs)}` : ''}: ${E.text}` });
  else if (E?.announce) out.push({ kind: 'info', text: `${E.icon ?? '❗'} Událost této hry: ${E.name}${E.startMin ? ` (od ${E.startMin}. minuty)` : ''} – ${E.text}` });
  else if (E && E.startsInMs > 0 && E.startsInMs <= 60000) out.push({ kind: 'info', text: `${E.icon ?? '❗'} Za ${mmss(E.startsInMs)} začne událost: ${E.name}` });
  return out;
}

export function mechView(state, game, now) {
  const O = on(state, 'outage') ? outageView(state, game, now) : null;
  const C = on(state, 'contamination') ? contaminationView(state, game, now) : null;
  const zn = (id) => game.zones.find((z) => z.id === id)?.name ?? id;
  // What comes next (for the Rádio forecast)
  if (O?.nextInMs != null && O.k != null) O.next = { inMs: O.nextInMs, zoneName: zn(outageZone(state, game, O.k + 1)) };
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
    quests: on(state, 'quests') ? questsView(state, game, now) : null,
    forest: on(state, 'forest') ? forestView(state, game, now) : null,
    event: on(state, 'events') ? eventsView(state, game, now) : null,
    forgeAt: (() => { const q = game.lab?.forge?.shape?.points; return q?.length ? { x: q.reduce((a, b) => a + b.x, 0) / q.length, y: q.reduce((a, b) => a + b.y, 0) / q.length } : null; })(),
  };
}
