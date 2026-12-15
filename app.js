// Wires everything together. The only file that knows about all layers.
import { loadGame } from './core/game.js';
import { view } from './core/rules.js';
import { LocalTransport } from './transport/local.js';
import { GeolocationProvider } from './location/gps.js';
import { SimulatedWalker } from './location/simulated.js';
import { ShiftedGps } from './location/shifted.js';
import { MapView } from './ui/canvas.js';
import { Panel } from './ui/panel.js';
import { loadLab, attachRoads } from './core/lab.js';
import { applyOverrides } from './core/labconfig.js';
import { LabSettings, loadOverrides } from './ui/labsettings.js';
import { LabUI } from './ui/lab.js';
import { MechUI } from './ui/mech.js';
import './ui/mechsettings.js';

const params = new URLSearchParams(location.search);
// Location mode: gps (real), shift (real walking moved to the square),
// virtual (joystick / tap to jump), sim (walks the route). ?sim forces sim.
const MODES = ['gps', 'shift', 'virtual', 'sim'];
const stored = localStorage.getItem('geogame:loc');
const MODE = params.has('sim') ? 'sim' : MODES.includes(stored) ? stored : 'gps';
const SIM = MODE === 'sim';
const LAB = params.has('lab') || location.pathname.includes('/lab/');   // test version (?lab, or served at /lab/)

async function main() {
  let data = await (await fetch('data/game.json')).json();
  const gameDefaults = data;
  let labDefaults = null, labData = null;
  if (LAB) {
    // Lab: the organiser's settings (saved on this phone) over the defaults
    labDefaults = await (await fetch('data/lab.json')).json();
    ({ game: data, lab: labData } = applyOverrides(data, labDefaults, loadOverrides()));
  }
  const game = loadGame(data);
  if (LAB) {
    // Local midnight of the game evening (after midnight we're still on yesterday's evening)
    const d = new Date(); if (d.getHours() < 12) d.setDate(d.getDate() - 1); d.setHours(0, 0, 0, 0);
    loadLab(game, labData, { dayStartMs: d.getTime() });
  }
  // Lab keeps its own saved progress, so testing never touches the real game's.
  const transport = new LocalTransport(game, LAB ? { key: `geogame-lab:${game.id}` } : {});

  const map = new MapView(document.getElementById('map'), game);
  window.__map = map; // debug (tests)
  fetch('data/basemap.json').then((r) => r.json()).then((b) => { map.setBasemap(b); if (LAB) attachRoads(game, b); }).catch(() => {});
  const panel = new Panel(game, {
    onInvestigate: (pointId) => transport.sendAction({ type: 'investigate', pointId }),
    onReset: () => transport.sendAction({ type: 'reset' }),
    onClearTrail: () => transport.sendAction({ type: 'clearTrail' }),
  });

  const render = () => {
    const s = transport.getState();
    const v = view(s, game, Date.now());
    map.update(s, v);
    panel.update(s, v);
    labUI?.update(s, v);
    mechUI?.update(s, v);
  };
  const labUI = LAB ? new LabUI(game, (a) => transport.sendAction(a), { requestGps: () => requestGps?.() }) : null;
  let requestGps = null;
  const mechUI = LAB ? new MechUI(game, (a) => transport.sendAction(a)) : null;
  if (mechUI) panel.clueBody = (s, v) => mechUI.clueBody(s, v);
  if (LAB) new LabSettings(game, data, labData, { gameDefaults, labDefaults });
  transport.onState(render);
  // Countdown ticks without new state
  setInterval(() => { if (view(transport.getState(), game, Date.now()).focus?.status === 'pending') render(); }, 500);
  // Lab: game clock (zone time, beacon) every 5 s, status bar every second
  if (LAB) {
    setInterval(() => { if (transport.getState().lab?.startedAt != null) transport.sendAction({ type: 'tick' }); }, 5000);
    setInterval(() => { if (transport.getState().lab?.startedAt != null) render(); }, 1000);
  }

  // Map controls
  const followBtn = document.getElementById('follow');
  map.onFollowChange = (on) => followBtn.classList.toggle('on', on);
  // ◎ toggles following: on = the map moves with you, you stay in the middle
  followBtn.addEventListener('click', () => map.setFollow(!map.follow));
  document.getElementById('zin').addEventListener('click', () => map.zoom(1.4));
  document.getElementById('zout').addEventListener('click', () => map.zoom(1 / 1.4));

  // Location
  // ?sim walks the route in data/game.json; ?sim&speed=5 walks 5x faster
  const speed = Number(params.get('speed')) || 1;
  let provider;
  if (MODE === 'sim') {
    provider = new SimulatedWalker({ origin: game.origin, ...data.sim, speedMps: (data.sim?.speedMps ?? 1.4) * speed });
    map.onTap = (x, y) => provider.goTo(x, y);   // tap the map to walk there
  } else if (MODE === 'virtual') {
    provider = new SimulatedWalker({ origin: game.origin, noiseM: 1.5, intervalMs: 500 });
    provider.name = 'VIRT';
    try { const p = JSON.parse(localStorage.getItem('geogame:virtpos')); if (p) provider.jumpTo(p.x, p.y); } catch {}
    map.onTap = (x, y) => provider.jumpTo(x, y); // tap the map to jump there
    setInterval(() => localStorage.setItem('geogame:virtpos', JSON.stringify(provider.pos)), 2000);
    setupJoystick(provider);
  } else if (MODE === 'shift') {
    provider = new ShiftedGps({ origin: game.origin });
  } else {
    provider = new GeolocationProvider();
  }
  // A new location source (GPS <-> simulation) must not show the old position.
  if (localStorage.getItem('geogame:source') !== provider.name) {
    transport.sendAction({ type: 'resetPosition' });
    localStorage.setItem('geogame:source', provider.name);
  }
  panel.setSource(provider.name, { waiting: true });
  const startProvider = () => provider.start(
    (fix) => { panel.setSource(provider.name); transport.sendAction({ type: 'position', fix }); },
    (err) => panel.setSource(provider.name, { error: gpsError(err) }),
  );
  startProvider();
  requestGps = setupLocationMenu(provider, startProvider, panel);

  // Save on hide (Android may kill the tab in the background)
  addEventListener('visibilitychange', () => { if (document.hidden) transport.flush(); else keepAwake(); });
  addEventListener('pagehide', () => transport.flush());
  addEventListener('pointerdown', keepAwake, { once: true });

  document.getElementById('ver').textContent = `Hra: ${game.id}${MODE !== 'gps' ? ` · poloha ${provider.name}` : ''}${LAB ? ' · LAB' : ''}`;
  setupUpdates();
}

// Service worker: offline cache + updates. When a new version takes over,
// reload once so the new files are used straight away.
function setupUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  const hadController = !!sw.controller;
  let reloading = false;
  sw.addEventListener('controllerchange', () => {
    if (hadController && !reloading) { reloading = true; location.reload(); }
  });
  sw.addEventListener('message', (e) => {
    if (e.data?.version) { document.getElementById('ver').textContent += ` · ${e.data.version}`; document.body.dataset.ver = e.data.version; }
  });
  sw.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    sw.ready.then((r) => r.active?.postMessage('version'));
    addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});

  // Manual fallback: drop all caches and the worker, then reload from network.
  document.getElementById('update').addEventListener('click', async () => {
    document.getElementById('update').textContent = 'Aktualizuji…';
    try {
      for (const r of await sw.getRegistrations()) await r.unregister();
      for (const k of await caches.keys()) await caches.delete(k);
    } catch {}
    location.reload();
  });
}

// Keep the screen on while playing (Android Chrome supports this).
let wakeLock = null;
async function keepAwake() {
  try { if (!wakeLock && 'wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch {}
}

// ⋯ menu › Poloha: switch GPS/simulation (reloads with or without ?sim),
// show the browser's permission state, and ask for location on a tap.
function setupLocationMenu(provider, startProvider, panel) {
  const $ = (id) => document.getElementById(id);
  const go = (mode) => {
    localStorage.setItem('geogame:loc', mode);
    const p = new URLSearchParams(location.search); p.delete('sim'); p.delete('speed');
    const q = p.toString().replace(/=(&|$)/g, '$1'); location.href = location.pathname + (q ? `?${q}` : '');
  };
  // Tap the source label (GPS/POSUN/VIRT/SIM) in the status bar: open the menu at Poloha
  $('src').addEventListener('click', () => { $('menuBtn').click(); $('locmenu').scrollIntoView(); });
  for (const b of document.querySelectorAll('#locmenu [data-loc]')) {
    b.addEventListener('click', () => go(b.dataset.loc));
    b.classList.toggle('on', b.dataset.loc === MODE);
  }
  $('askGps').hidden = MODE === 'sim' || MODE === 'virtual';
  $('recenter').hidden = !(MODE === 'shift' || MODE === 'virtual');
  $('recenter').addEventListener('click', () => {
    if (MODE === 'virtual') provider.jumpTo(0, 0); else provider.recenter?.();
    $('menu').close();
  });
  const show = async () => {
    let perm = '';
    try { perm = (await navigator.permissions.query({ name: 'geolocation' })).state; } catch {}
    const P = { granted: 'povolena', denied: 'ZAKÁZÁNA – povol ji v Chrome: ⋮ › Nastavení › Nastavení webu › Poloha', prompt: 'zatím nepovolena (Chrome se zeptá)' };
    const perms = ` Oprávnění k poloze: ${P[perm] ?? (perm || 'neznámé')}.`;
    $('locstate').textContent = {
      gps: `Teď: skutečné GPS.${perms}`,
      shift: `Teď: posunuté GPS – chodíš doopravdy, ale ve hře jsi na náměstí.${perms}`,
      virtual: 'Teď: virtuální poloha – pohyb joystickem vlevo dole (tlačítko vedle mění rychlost 1× / 5× / 20× / 50×), klepnutím na mapu se přeneseš.',
      sim: 'Teď: simulace – chodec sám chodí po trase, klepnutím na mapu ho pošleš jinam.',
    }[MODE];
  };
  $('menuBtn').addEventListener('click', show);
  // Must run inside a tap so Chrome shows its location question.
  const ask = () => {
    if (MODE === 'sim' || MODE === 'virtual') return;
    navigator.geolocation?.getCurrentPosition(() => { provider.stop(); startProvider(); show(); }, (err) => { panel.setSource(provider.name, { error: gpsError(err) }); show(); }, { enableHighAccuracy: true, timeout: 20000 });
  };
  $('askGps').addEventListener('click', ask);
  return ask;
}

// Virtual position: on-screen joystick (drag = walk, further = faster),
// The speed button cycles 1× → 5× → 20× → 50× walking speed (remembered).
function setupJoystick(walker) {
  const host = document.getElementById('mapwrap') ?? document.body;
  host.insertAdjacentHTML('beforeend', '<div id="joy"><div id="joyKnob"></div></div><button id="joyFast" aria-label="Rychlost"></button>');
  const joy = document.getElementById('joy'), knob = document.getElementById('joyKnob'), fast = document.getElementById('joyFast');
  const R = 50, WALK = 1.4, SPEEDS = [1, 5, 20, 50];
  let speed = Number(localStorage.getItem('geogame:joySpeed')) || 5;
  const showSpeed = () => { fast.textContent = `${speed}×`; fast.classList.toggle('on', speed > 1); };
  showSpeed();
  let id = null;
  const move = (e) => {
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const k = speed * WALK / R;
    walker.setVelocity(dx * k, -dy * k);   // screen down = south
  };
  const end = () => { id = null; knob.style.transform = ''; walker.setVelocity(0, 0); };
  joy.addEventListener('pointerdown', (e) => { id = e.pointerId; joy.setPointerCapture(id); move(e); e.stopPropagation(); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
  fast.addEventListener('click', () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    localStorage.setItem('geogame:joySpeed', speed); showSpeed();
  });
}

function gpsError(err) {
  if (err?.code === 1) return 'Přístup k poloze je zakázaný. ⋯ › Poloha › Požádat o přístup, nebo povol v nastavení Chrome.';
  if (err?.code === 3) return 'GPS neodpovídá, zkus vyjít na otevřené místo.';
  return 'Poloha není dostupná.';
}

main().catch((e) => { document.getElementById('hint').textContent = `Chyba: ${e.message}`; console.error(e); });
