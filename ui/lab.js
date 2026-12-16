// Lab (test version) UI: only created when the app is opened with ?lab.
// Layout:
//   HUD (top): game clock · real clock · total points (tap = overview) · ?
//   next line: what happens next (zone goes dark, beacon moves, end)
//   zone bar (over the map): which zone you're in, points earned there, warnings
//   bottom tools: Indicie · Kód · Zprávy · ⋯
//   🎛 (top right): organiser panel – game key, speed, pause/end/reset, time slider
//   ⋯ menu › Mechaniky (on/off + ⚙ settings), Testování
import { MECHANICS, resolveAt } from '../core/lab.js';
import { signedDistance } from '../core/geo.js';
import { MECH_LABELS, MECH_HELP } from './mech.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const dur = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
export const clock = (t) => new Date(t).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

// What each mechanic does (start screen, ? help). Other mechanics add theirs.
export const HELP = {
  fog: 'Mapa je černá. Vidíš jen okolí kolem sebe a místa, kudy jsi už prošel.',
  score: 'Body nahoře vpravo (klepni na ně pro přehled): za první návštěvu každé zóny (stačí v ní být 10 s), za indicie, maják, výpravy, zlomené kletby a prodej chleba a trollích trofejí na Tržišti. Posledních 10 minut hry se všechny získané body násobí ×2.',
  beacon: 'Oranžový kruh ✦ se každých 6 minut přesune jinam (10× za hru). Kdo v něm stojí ve chvíli přesunu, dostane body a surovinu.',
  ...MECH_HELP,
  messages: 'Občas přijde zpráva od vedoucího hry (telefon zavibruje). Nad mapou zmizí sama po 15 s, všechny zprávy s časem najdeš v Přehledu › Události a zprávy.',
};
export const LABELS = {
  fog: 'Mlha', score: 'Body',
  beacon: 'Putující maják', ...MECH_LABELS,
  messages: 'Zprávy od vedoucího',
};
const label = (m) => LABELS[m] ?? m;

// Map symbols (? help)
const LEGEND = [
  ['🔵', 'Ty (modrý bod) a světlejší kruh = přesnost GPS. Tlačítko ◎ vpravo: zelené = mapa se pohybuje s tebou, oranžové = mapa stojí (klepni a vrátí se na tebe).'],
  ['▱', 'Slabě obrysovaná plocha = zóna. ✓ = body za první návštěvu už máš.'],
  ['?', 'Žlutý čárkovaný kruh = tady někde je indicie. Projdi ho, až najdeš přesné místo, objeví se Prozkoumat.'],
  ['✦', 'Oranžový kruh = maják. Stůj v něm, až se přesune. Čárkovaně = kam půjde příště a 🧭 šipka na okraji = směr k němu (obojí s Dalekohledem).'],
  ['📚', 'Ikona v zóně = zvláštní zóna: ⚒️ Kovárna, 📚 Knihovna, ✨ Svatyně, 🏪 Tržiště, 🍞 Pekárna, 🕯️ Oltář. Čárkovaný obrys s ikonou = zóna odhalená v Knihovně.'],
  ['┄', 'Před začátkem: oranžová čárkovaná čára = vzdálenost Tržiště–Pekárna a cena chleba.'],
  ['⚠', 'Červená blikající zóna = kletba, dojdi ji zlomit.'],
  ['🌲', 'Tmavě zelená plocha = Les (před začátkem jen zelený obrys). Je pod mlhou jako zbytek mapy; zevnitř nevidíš ven, mapa je pak tmavá. Uvnitř bývá troll 🧌 (číslo = úroveň).'],
  ['┅', 'Červená čárkovaná čára = hranice hry.'],
  ['🔷', 'Modrá čárkovaná zóna „Start“ = odsud se vyráží. Les se jí vyhýbá.'],
  ['🚩', 'Po konci hry: místo srazu.'],
];

export class LabUI {
  constructor(game, send, { requestGps } = {}) {
    this.game = game;
    this.send = send;
    this.requestGps = requestGps;
    this.seenKey = `geogame:${game.id}:labmsg`;
    this.seen = new Set(JSON.parse(localStorage.getItem(this.seenKey) || '[]'));
    document.body.classList.add('lab');

    // --- HUD + map wrapper with the zone bar ---
    $('status').insertAdjacentHTML('afterend', `
      <div id="hud">
        <span id="hudGame" class="clk">–</span><span id="hudReal" class="clk"></span>
        <button id="hudScore" hidden>0 b</button>
        <button id="labHelpBtn" aria-label="Nápověda">?</button>
        <button id="orgBtn" aria-label="Ovládání hry">🎛</button>
      </div>
      <div id="orgPanel" hidden>
        <div class="row"><span class="small">Klíč</span><input id="orgSeed" inputmode="numeric" size="6"><button id="orgSeedGo">Použít</button><button id="orgReroll">🎲</button></div>
        <div class="row"><button id="orgStart">▶ Zahájit</button><button id="orgPause">Pauza</button><button id="orgEnd">Ukončit</button><button id="orgReset">Vynulovat</button></div>
        <div class="row">${[1, 5, 20, 60].map((f) => `<button data-speed="${f}">×${f}</button>`).join('')}</div>
        <div class="row orgTime"><input type="range" id="orgTime" min="0" max="60" step="1" value="0"><b id="orgTimeVal">0. min</b></div>
      </div>
      <div id="hudNext"></div>`);
    // One top row: GPS source and accuracy move into the HUD (zone name and
    // clue count are shown over the map and in the Deník)
    $('hud').prepend($('src'), $('acc'));
    const map = $('map'), wrap = document.createElement('div');
    wrap.id = 'mapwrap'; map.before(wrap); wrap.append(map);
    wrap.insertAdjacentHTML('beforeend', '<div id="zonebar"></div>');

    // --- Bottom tools ---
    $('cluesBtn').insertAdjacentHTML('afterend', '<button id="labMsgsBtn">Přehled<span id="msgBadge" hidden></span></button>');

    // --- Dialogs ---
    const helpList = () => this.mechanics().map((m) => `<li><b>${esc(label(m))}</b><br>${esc(HELP[m] ?? '')}</li>`).join('');
    // Pravidla v kostce: short rules from the current settings + this game's event
    const rulesHtml = () => {
      const L = this.game.lab, V = this.last?.[1].lab, E = V?.started || document.body.classList.contains('orgopen') ? V?.mech?.event : null; // no spoiler before the start (blind map)
      const min = (L.end?.at ?? '+60').toString().replace('+', '');
      const P = L.points ?? {}, F = L.final ?? {}, XM = V?.finalMult ?? 1;
      const PB = (n) => (XM > 1 ? `<span class="x2">${Math.round(n * XM)} b</span>` : `${n} b`);
      const types = (L.zoneTypes?.types ?? []).map((t) => `${t.icon} ${t.name}`).join(', ');
      return `<ul class="rules">
        <li>🔷 <b>Start:</b> hra začíná v zóně Start (Hřiště za vodou). Tam zmáčkni ▶ Zahájit hru; hra opravdu začne (mlha, Les, všechno), až ze Startu vyjdeš. Les na Start ani za vodu nikdy nepřijde.</li>
        <li>🎯 <b>Cíl:</b> co nejvíc bodů za ${esc(min)} minut. Posledních ${F.minutes ?? 10} minut se body násobí ×${F.mult ?? 2}.</li>
        <li>▱ <b>Zóny:</b> za každou zónu, do které poprvé přijdeš (stačí 10 s): +${PB(P.perZoneVisit ?? 10)}.</li>
        <li>❓ <b>Indicie</b> (čárkované kruhy): najdi přesné místo a prozkoumej: +${PB(P.perClue ?? 10)} a surovinu (indicie v Lese dá Dřevo nebo Houbu, ve městě Krystal, Lano nebo Svíci).</li>
        <li>✦ <b>Maják</b> se každých ${L.beacon?.every ?? 6} min přesune; kdo v něm stojí, dostane +${PB(L.beacon?.points ?? 12)} a surovinu.</li>
        <li>🧭 <b>Výpravy</b> ve ${(L.quests?.at ?? [30, 40, 50]).join('., ')}. minutě: dojdi na místo do ${L.quests?.windowMin ?? 4} min, jinak výpravy končí.</li>
        <li>⚠ <b>Kletba</b> (${L.outage?.at ?? 15}., ${(L.outage?.at ?? 15) + (L.outage?.every ?? 15)}. a ${(L.outage?.at ?? 15) + 2 * (L.outage?.every ?? 15)}. minuta): do ${L.outage?.deadline ?? 6} min dojdi do zóny a vydrž tam ${L.outage?.fixSec ?? 40} s: +${PB(L.outage?.reward ?? 15)} a surovinu (Krystal, Lano nebo Svíci). Nestihneš = −${L.outage?.penalty ?? 30} b.</li>
        <li>🌲 <b>Les</b> se toulá po mapě, je pod mlhou a zevnitř nevidíš ven. Trollové v něm: ${(L.forest?.spawn ?? []).map((x) => `${x.at}. min (${x.level})`).join(', ')}, každý žije ${L.forest?.lifeMin ?? 5} min. Úroveň 1 porazí Meč, 2 a 3 jen Runový meč (stůj u něj pár sekund): dostaneš trofej, body za ni (${(this.game.lab.items ?? []).filter((i) => /^troll/.test(i.id)).map((i) => i.sell).join(' / ')} b) až prodejem na Tržišti. Po boji je meč tupý, naostří se sám v Kovárně. Bez meče, s tupým nebo slabým tě troll zabije a než dojdeš k Oltáři, nemůžeš nic dělat. Amulet tě jednou zachrání.</li>
        <li>🏛 <b>Zvláštní zóny</b> (barevné s ikonou): ${esc(types)}. Kovárna brousí meč, Knihovna ti každých 5 min odhalí jednu zvláštní zónu (nejvýš 3×), Svatyně láme kletbu na dálku, Tržiště a Pekárna = chléb (${L.zoneTypes?.breadPer100m ?? 10} b za každých 100 m mezi nimi) a prodej trofejí, Oltář = bezpečí, oživení a skrýš.</li>
        <li>🎒 <b>Výroba:</b> všechny recepty znáš. V každé zvláštní zóně vyrobíš jeden předmět: ${(this.game.lab.forge?.recipes ?? []).map((r) => { const it = (this.game.lab.items ?? []).find((i) => i.id === r.makes), z = (L.zoneTypes?.types ?? []).find((x) => x.id === r.zone); return `${esc(it?.icon ?? '')} ${esc(it?.name ?? r.makes)} (${esc(z?.name ?? '')})`; }).join(', ')}. Do batohu se vejde ${L.backpack ?? 5} věcí.</li>
        <li>🌫 <b>Mlha:</b> vidíš ${L.fog?.radius ?? 80} m kolem sebe a kolem své stopy. Za hranicí hry body za zóny ani maják nejsou.</li>
        ${E ? `<li class="ev">${esc(E.icon ?? '❗')} <b>Událost této hry: ${esc(E.name)}</b>${E.startMin ? ` (od ${E.startMin}. minuty)` : ''} – ${esc(E.text)}</li>` : '<li class="ev">❗ <b>Náhodná událost:</b> jedna za hru, mezi 25. a 40. minutou. Kterou tahle hra má, vidíš nad mapou ještě před začátkem.</li>'}
      </ul>`;
    };
    document.body.insertAdjacentHTML('beforeend', `
      <dialog id="labintro">
        <h2>Testovací verze hry</h2>
        <p>Tady si můžeš vyzkoušet nové herní mechaniky. Běžná hra se tím nijak nemění.</p>
        <ol class="steps">
          <li>Klepni na <b>Zahájit hru</b> – začne běžet herní čas. Chrome se zeptá na polohu – <b>povol ji</b>.</li>
          <li>Nahoře je <b>herní čas</b> ⏱, <b>skutečný čas</b> 🕐 a <b>body</b> (klepnutím uvidíš, za co jsou).</li>
          <li>Hru ovládáš v <b>🎛</b> vpravo nahoře (klíč, rychlost, pauza, ukončit, vynulovat, posun času). Zapnutí a nastavení mechanik je v <b>⋯</b>.</li>
        </ol>
        <button id="labGo" class="big">Zahájit hru</button>
        <h3>Pravidla v kostce</h3><div data-rules></div>
        <details><summary>Podrobně: co která mechanika dělá</summary><ul class="help" data-help></ul></details>
        <button data-close>Jen se rozhlédnout</button>
      </dialog>
      <dialog id="labhelp"><h2>Pravidla v kostce</h2><div data-rules></div>
        <details><summary>Podrobně: co která mechanika dělá</summary><ul class="help" data-help></ul></details>
        <details><summary>Co znamenají značky na mapě</summary><ul class="help legend">${LEGEND.map(([s, t]) => `<li><span class="sym">${s}</span> ${t}</li>`).join('')}</ul></details>
        <button data-close>Zavřít</button></dialog>
      <dialog id="labfeed"><div class="tabs"><button data-tab="events">Události a zprávy</button><button data-tab="stats">Body a statistika</button></div>
        <div id="labfeedBody"></div><button data-close>Zavřít</button></dialog>
      <dialog id="labend"><h2>Konec hry</h2><div id="labendBody"></div><button data-close>Zavřít</button></dialog>`);
    const fillHelp = () => {
      for (const u of document.querySelectorAll('[data-help]')) u.innerHTML = helpList();
      for (const u of document.querySelectorAll('[data-rules]')) u.innerHTML = rulesHtml();
    };
    fillHelp();
    for (const b of document.querySelectorAll('#labintro [data-close], #labhelp > [data-close], #labfeed [data-close], #labend [data-close]')) {
      b.addEventListener('click', () => b.closest('dialog').close());
    }
    $('labHelpBtn').addEventListener('click', () => { fillHelp(); (this.last?.[1].lab.started ? $('labhelp') : $('labintro')).showModal(); });
    // Přehled: one place for everything that happened + live statistics
    const openFeed = (tab) => {
      this.tab = tab;
      if (tab === 'events') { for (const m of this.last?.[1].lab.messages ?? []) this.seen.add(m.id); this.saveSeen(); }
      this.renderFeed(); if (!$('labfeed').open) $('labfeed').showModal(); this.update(...this.last);
    };
    $('hudScore').addEventListener('click', () => openFeed('stats'));
    $('labMsgsBtn').addEventListener('click', () => openFeed('events'));
    $('labfeed').querySelector('.tabs').addEventListener('click', (e) => { const t = e.target.dataset.tab; if (t) openFeed(t); });

    // --- Start ---
    // Zahájit: only from "not started" (Vynulovat first to play again).
    // If no mechanic is switched on yet, all of them are.
    this.begin = (auto = false) => {
      if (this.last?.[0].lab?.startedAt != null) return;
      this.disarm();
      // No mechanic on yet: all of them. Mechanics new in this version: switched on too.
      const known = JSON.parse(localStorage.getItem('geogame-lab:knownMechs') ?? 'null');
      const none = !Object.values(this.last?.[0].lab?.enabled ?? {}).some(Boolean);
      for (const m of this.mechanics()) if (none || (known && !known.includes(m))) send({ type: 'lab:toggle', mechanic: m, on: true });
      localStorage.setItem('geogame-lab:knownMechs', JSON.stringify(this.mechanics()));
      this.seen.clear(); this.saveSeen();
      send({ type: 'lab:start', auto });
      this.requestGps?.();   // inside the tap, so Chrome shows its location question
      $('labintro').close(); $('menu').close();
    };
    // Player mode with real GPS: only at the start place (the chip says how far)
    $('labGo').addEventListener('click', () => this.tapStart());
    this.armed = localStorage.getItem('geogame-lab:armed') === '1';

    // --- ⋯ menu: game control, mechanics, test tools ---
    $('menu').querySelector('h2').insertAdjacentHTML('afterend', `
      <section id="labmenu">
        <h3>Hra</h3>
        <p id="labState" class="small"></p>
        <p class="small">Zahájit, pauzu, ukončení, vynulování, klíč, rychlost a posun času najdeš v 🎛 vpravo nahoře.</p>
        <h3>Mechaniky <span class="small">zapnout · ⚙ nastavit</span></h3>
        <div id="labMechs"></div>
        <h3>Testování</h3>
        <div class="row"><button data-set="">⚙ Všechna nastavení</button></div>
        <div class="row"><button id="labLog">💾 Uložit log hry</button><label class="cb"><input type="checkbox" id="labLogPos"> ukládat polohu</label></div>
        <p class="small">Stáhne soubor s průběhem hry (body, události, předměty, po 10 s zóna a skóre, se zaškrtnutím i poloha). Pošli mi ho a rozeberu, co potřebuje doladit.</p>
      </section>`);
    this.renderMechs();
    // --- 🎛 organiser panel (open/closed is remembered) ---
    // Open panel = the layout preview before the start (blind map otherwise)
    const orgShow = (open) => {
      $('orgPanel').hidden = !open; document.body.classList.toggle('orgopen', open);
      localStorage.setItem('geogame-lab:org', open ? '1' : '0');
      window.__map?.draw(); if (this.last) this.update(...this.last);
    };
    $('orgPanel').hidden = localStorage.getItem('geogame-lab:org') !== '1';
    document.body.classList.toggle('orgopen', !$('orgPanel').hidden);
    $('orgBtn').addEventListener('click', () => orgShow($('orgPanel').hidden));
    $('orgPause').addEventListener('click', () => send({ type: this.last?.[1].lab.status === 'paused' ? 'lab:resume' : 'lab:pause' }));
    $('orgEnd').addEventListener('click', () => send({ type: 'lab:end' }));
    $('orgStart').addEventListener('click', () => this.begin());
    $('orgReroll').addEventListener('click', () => send({ type: 'lab:reroll' }));
    $('orgSeedGo').addEventListener('click', () => { const v = $('orgSeed').value.trim(); if (v) send({ type: 'lab:setSeed', seed: v }); $('orgSeed').blur(); });
    // Speed: every 250 ms the game time jumps (f − 1) × 250 ms ahead
    this.speed = 1;
    $('orgPanel').addEventListener('click', (e) => {
      const b = e.target.closest('[data-speed]');
      if (b) this.setSpeed(Number(b.dataset.speed));
    });
    const slider = $('orgTime');
    slider.addEventListener('input', () => { this.sliding = true; $('orgTimeVal').textContent = `${slider.value}. min`; });
    slider.addEventListener('change', () => {
      this.sliding = false;
      if (!this.last?.[1].lab.started) this.begin();
      send({ type: 'lab:timeJump', min: Number(slider.value) });
    });
    $('labLog').addEventListener('click', () => this.saveLog());
    $('labLogPos').checked = localStorage.getItem('geogame-lab:logPos') !== '0';
    $('labLogPos').addEventListener('change', (e) => localStorage.setItem('geogame-lab:logPos', e.target.checked ? '1' : '0'));
    // Two taps, so it can't happen by accident
    const reset = $('orgReset');
    reset.addEventListener('click', () => {
      if (!reset.classList.contains('armed')) {
        reset.classList.add('armed'); reset.textContent = 'Opravdu? Klepni znovu';
        setTimeout(() => { reset.classList.remove('armed'); reset.textContent = 'Vynulovat'; }, 4000);
        return;
      }
      reset.classList.remove('armed'); reset.textContent = 'Vynulovat';
      this.setSpeed(1);
      this.seen.clear(); this.saveSeen();
      localStorage.removeItem(`geogame:${this.game.id}:labend`);
      localStorage.removeItem(`geogame:${this.game.id}:dismissed`);
      this.disarm(); send({ type: 'lab:reset' }); $('menu').close();
    });
    $('labmenu').addEventListener('change', (e) => {
      if (e.target.dataset.m) send({ type: 'lab:toggle', mechanic: e.target.dataset.m, on: e.target.checked });
    });
    $('labmenu').addEventListener('click', (e) => {
      const b = e.target.closest('[data-set]');
      if (!b) return;
      $('menu').close();
      document.dispatchEvent(new CustomEvent('labsettings', { detail: b.dataset.set }));
    });

    $('zonebar').addEventListener('click', (e) => {
      if (e.target.closest('.more')) { this.allBars = !this.allBars; this.update(...this.last); return; }
      if (!e.target.closest('.close')) return;
      this.seen.add(this.msgId); this.saveSeen(); this.update(...this.last);
    });
    $('hudNext').addEventListener('click', (e) => {
      if (e.target.closest('#hudReroll')) { send({ type: 'lab:reroll' }); return; }
      if (e.target.closest('#hudStart')) { this.tapStart(); return; }
      if (e.target.closest('#hudDisarm')) { this.disarm(); this.update(...this.last); return; }
      this.allChips = !this.allChips; this.update(...this.last); });
  }

  mechanics() { return MECHANICS; }

  // Real GPS in player mode: the game is played from the start zone
  // (lab.json start.zone). Virtual / shifted / simulated position: anywhere.
  realStart() {
    const mode = new URLSearchParams(location.search).has('sim') ? 'sim' : localStorage.getItem('geogame:loc') ?? 'gps';
    return mode === 'gps' && !!this.startZone() && !document.body.classList.contains('orgopen');
  }
  startZone() { const id = this.game.lab?.start?.zone; return id ? this.game.zones.find((z) => z.id === id) : null; }
  // Metres still to walk to the start zone, or null when you may start
  // (inside it, no start set, or not real GPS).
  startGap(state) {
    const Z = this.startZone();
    if (!Z || !this.realStart()) return null;
    const p = state?.position;
    if (!p) return '?';
    const d = signedDistance(p, Z.shape);
    return state.zones?.[Z.id]?.inside || d <= 0 ? null : Math.max(1, Math.round(d));
  }
  // ▶ in player mode with real GPS only "arms" the game: it really starts
  // (fog, forest, everything) the moment you walk out of the start zone.
  tapStart() {
    if (this.startGap(this.last?.[0]) != null) { this.requestGps?.(); $('labintro').close(); return; }
    if (this.realStart()) { this.armed = true; localStorage.setItem('geogame-lab:armed', '1'); this.requestGps?.(); $('labintro').close(); this.update(...this.last); return; }
    this.begin();
  }
  disarm() { this.armed = false; localStorage.removeItem('geogame-lab:armed'); }

  setSpeed(f) {
    this.speed = f;
    clearInterval(this.fastTimer); this.fastTimer = null;
    if (f > 1) this.fastTimer = setInterval(() => {
      if (this.last?.[1].lab.status !== 'running') return;
      this.send({ type: 'lab:timeShift', ms: (this.speed - 1) * 250 });
    }, 250);
    for (const b of document.querySelectorAll('[data-speed]')) b.classList.toggle('on', Number(b.dataset.speed) === f);
  }

  renderMechs() {
    $('labMechs').innerHTML = this.mechanics().map((m) => `<div class="mech"><label><input type="checkbox" data-m="${m}"> ${esc(label(m))}</label><button data-set="${m}" aria-label="Nastavit">⚙</button></div>`).join('');
  }

  saveSeen() { localStorage.setItem(this.seenKey, JSON.stringify([...this.seen])); }

  // Game time at a real moment t (only exact while nothing was paused since)
  gameAt(t) { const L = this.last[1].lab; return L.elapsedMs == null ? null : L.elapsedMs - (Date.now() - t); }
  when(t) { const g = this.gameAt(t); return `${clock(t)}${g != null && g > -5000 ? ` <span class="dim">· hra ${dur(Math.max(0, g))}</span>` : ''}`; }

  // Points overview: total, by source, per zone, history
  pointsHtml(P, withTotal = true) {
    const row = (a, b, c = '') => `<tr><td>${a}</td><td class="n">${c}</td><td class="n">${b}</td></tr>`;
    const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
    return `${withTotal ? `<p class="total">${P.total} b</p>` : ''}
      <table class="pts"><tbody>${P.bySrc.length ? P.bySrc.map((b) => row(esc(b.label), `<b>${sign(b.pts)}</b>`, `${b.count}×`)).join('') : row('Zatím žádné body', '')}</tbody></table>
      `;
  }
  msgHtml(m) { return `${m.image ? `<img src="${esc(m.image)}" alt="">` : ''}${m.text ? `<p>${esc(m.text)}</p>` : ''}`; }

  // Události: leader messages + every points event (clues, beacon, codes, outages…), newest first
  eventsHtml(L) {
    const sign = (n) => (n > 0 ? `+${n}` : n < 0 ? `${n}` : '✓');
    const items = [
      ...L.messages.map((m) => ({ t: m.at, html: `<span class="tag">📣 vedoucí</span>${this.msgHtml(m)}` })),
      ...L.points.log.map((l) => ({ t: l.t, html: `<span class="${l.pts < 0 ? 'bad' : 'ok'}">${sign(l.pts)}</span> ${esc(l.label ?? '')}` })),
    ].sort((a, b) => b.t - a.t);
    return items.length ? `<ul class="log">${items.map((i) => `<li><small>${this.when(i.t)}</small><br>${i.html}</li>`).join('')}</ul>` : '<p class="small">Zatím se nic nestalo.</p>';
  }
  renderFeed() {
    const L = this.last[1].lab;
    for (const b of document.querySelectorAll('#labfeed [data-tab]')) b.classList.toggle('on', b.dataset.tab === this.tab);
    const html = this.tab === 'stats' ? this.statsHtml(L) : this.eventsHtml(L);
    if ($('labfeedBody').dataset.html !== html) { $('labfeedBody').innerHTML = html; $('labfeedBody').dataset.html = html; }
  }

  renderEnd() { $('labendBody').innerHTML = this.statsHtml(this.last[1].lab); }

  statsHtml(L) {
    const S = L.stats, O = L.mech?.outage;
    return `${L.score != null ? `<p class="total">${L.score} b</p>` : ''}
      <table class="pts stats"><tbody>
        <tr><td>Odehraný čas</td><td class="n">${dur(S.playedMs ?? 0)}</td></tr>
        <tr><td>Ušlá vzdálenost</td><td class="n">${(S.walkedM / 1000).toFixed(2)} km</td></tr>
        <tr><td>Indicie</td><td class="n">${S.clues} / ${S.cluesTotal}</td></tr>
        <tr><td>Navštívené zóny</td><td class="n">${S.zones} / ${S.zonesTotal}</td></tr>
        ${L.enabled.beacon ? `<tr><td>Chycené majáky</td><td class="n">${S.beacons}</td></tr>` : ''}
        ${O ? `<tr><td>Kletby zlomené / nezlomené</td><td class="n">${O.fixed} / ${O.failed}</td></tr>` : ''}
        ${L.mech?.forest ? `<tr><td>Poražení trollové / smrti</td><td class="n">${L.mech.forest.killed} / ${L.mech.forest.deaths}</td></tr>` : ''}
        ${L.mech?.quests ? `<tr><td>Výpravy</td><td class="n">${L.mech.quests.done} / ${L.mech.quests.total}</td></tr>` : ''}
        ${L.mech?.event ? `<tr><td>Událost této hry</td><td class="n">${esc(L.mech.event.icon ?? '')} ${esc(L.mech.event.name)}</td></tr>` : ''}
      </tbody></table>
      ${L.mech?.event ? `<p class="small">${esc(L.mech.event.icon ?? '')} <b>${esc(L.mech.event.name)}</b>: ${esc(L.mech.event.text)}${L.mech.event.startsInMs > 0 ? ` Začne za ${dur(L.mech.event.startsInMs)}.` : ''}</p>` : ''}
      ${L.score != null ? `<h3>Body</h3>${this.pointsHtml(L.points, false)}` : ''}`;
  }

  // Game log for balancing: positions every 10 s while the game runs (kept in
  // localStorage, cleared on a new start), saved with the state as JSON.
  track(state, view) {
    const L = state.lab, p = state.position;
    if (L?.startedAt == null || !p || view.lab.status !== 'running') return;
    const key = 'geogame-lab:track';
    if (!this.trk || this.trk.start !== L.startedAt) {
      try { this.trk = JSON.parse(localStorage.getItem(key)); } catch { this.trk = null; }
      if (this.trk?.start !== L.startedAt) this.trk = { start: L.startedAt, pts: [] };
    }
    const last = this.trk.pts.at(-1);
    if (last && p.t - last[0] < 10000) return;
    const inZone = Object.entries(state.zones ?? {}).filter(([, z]) => z.inside).map(([id]) => id).join(',');
    const pos = localStorage.getItem('geogame-lab:logPos') !== '0'; // the player can turn position logging off
    this.trk.pts.push(pos ? [p.t, Math.round(p.x), Math.round(p.y), Math.round(p.accuracy ?? 0), inZone, view.lab.points?.total ?? null] : [p.t, null, null, null, inZone, view.lab.points?.total ?? null]);
    try { localStorage.setItem(key, JSON.stringify(this.trk)); } catch {}
  }

  saveLog() {
    const [state, view] = this.last ?? [];
    if (!state) return;
    const { basemap, ...labCfg } = this.game.lab ?? {};
    const L = state.lab ?? {};
    const data = {
      app: document.body.dataset.ver ?? '', savedAt: new Date().toISOString(), seed: view.lab.seed,
      status: view.lab.status, startedAt: L.startedAt, endedAt: L.endedAt, elapsedMs: view.lab.elapsedMs,
      points: view.lab.points, enabled: L.enabled,
      lab: L,
      investigations: state.investigations, positions: localStorage.getItem('geogame-lab:logPos') !== '0',
      track: (this.trk?.start === L.startedAt ? this.trk.pts : []).map((r) => (localStorage.getItem('geogame-lab:logPos') !== '0' ? r : [r[0], null, null, null, r[4], r[5]])),
      trackFormat: '[t, x, y, accuracy, zones, score]', settings: labCfg,
    };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `log-hry-${view.lab.seed || 'x'}-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json`;
    document.body.append(a); a.click(); a.remove();
  }

  update(state, view) {
    this.last = [state, view];
    this.track(state, view);
    const L = view.lab;
    const now = Date.now();
    for (const cb of document.querySelectorAll('#labMechs input')) cb.checked = !!L.enabled[cb.dataset.m];
    const ST = { idle: 'Hra neběží.', running: 'Hra běží.', paused: 'Hra je pozastavená (čas stojí).', ended: 'Hra skončila.' };
    $('labState').textContent = (L.waitingMs ? `Hra začne v ${clock(now + L.waitingMs)} (za ${dur(L.waitingMs)}).` : ST[L.status])
      + (L.started && !L.waitingMs ? ` Herní čas ${dur(L.elapsedMs)}.` : '') + (L.seed ? ` Herní klíč: ${L.seed}.` : '');
    // 🎛 panel
    $('orgStart').disabled = L.started;
    $('orgReset').disabled = !L.started;
    $('orgPause').textContent = L.status === 'paused' ? 'Pokračovat' : 'Pauza';
    $('orgPause').disabled = !(L.status === 'running' || L.status === 'paused');
    $('orgEnd').disabled = !(L.status === 'running' || L.status === 'paused');
    $('orgReroll').disabled = L.started || !!this.game.lab?.seed;
    if (document.activeElement !== $('orgSeed')) $('orgSeed').value = this.game.lab?.seed ?? L.seed ?? '';
    $('orgSeedGo').disabled = !!this.game.lab?.seed;
    const endMin = Number(String(this.game.lab?.end?.at ?? '+60').replace('+', '')) || 60;
    $('orgTime').max = endMin;
    if (!this.sliding) { const m = Math.floor((L.elapsedMs ?? 0) / 60000); $('orgTime').value = m; $('orgTimeVal').textContent = `${m}. min`; }
    $('orgTime').disabled = L.ended;

    // HUD: game clock, real clock, points
    const icon = L.status === 'paused' ? '⏸' : L.ended ? '■' : '⏱';
    $('hudGame').textContent = !L.started ? '⏱ nespuštěno' : L.waitingMs ? `⏳ start za ${dur(L.waitingMs)}` : `${icon} ${dur(L.elapsedMs)}`;
    $('hudReal').textContent = `🕐 ${clock(now)}`;
    $('hudGame').classList.toggle('paused', L.status === 'paused');
    const sc = $('hudScore');
    sc.hidden = L.score == null;
    if (L.score != null) {
      if (this.lastScore != null && L.score !== this.lastScore) { sc.classList.remove('up', 'down'); void sc.offsetWidth; sc.classList.add(L.score > this.lastScore ? 'up' : 'down'); }
      sc.textContent = `${L.score} b`;
      sc.classList.toggle('final', (L.finalMult ?? 1) > 1); // last minutes ×2: yellow
      this.lastScore = L.score;
    }

    // What happens next: only the nearest thing; tap the row to see all.
    // Each countdown has a coloured bar under it that shrinks like an
    // hourglass (total = known length, else the longest time seen for it).
    const chips = [], el = L.elapsedMs ?? 0;
    this.chipMax ??= {};
    const chip = (key, rem, total, cls, text) => {
      const M = this.chipMax[key];
      if (!M || rem > M.rem + 3000) this.chipMax[key] = { tot: Math.max(total ?? 0, rem, 1), rem };
      else M.rem = rem;
      const f = Math.max(0, Math.min(1, rem / this.chipMax[key].tot));
      chips.push([rem < 0 ? -1 : rem, `<span class="chip ${cls}">${text}<i class="cbar" style="width:${(f * 100).toFixed(1)}%"></i></span>`]);
    };
    if (L.started && !L.ended) {
      const Lc = this.game.lab;
      if (L.beacon?.movesInMs != null) chip('beacon', L.beacon.movesInMs, (Lc.beacon?.every ?? 3) * 60000, 'beacon', `✦ Maják se přesune za <b>${dur(L.beacon.movesInMs)}</b>`);
      const FN = Lc.final;
      if (L.end && L.end.inMs > 0 && FN?.minutes > 0) {
        const toFinal = L.end.inMs - FN.minutes * 60000;
        if (toFinal > 0) chip('final', toFinal, el + toFinal, 'end', `⏳ Závěr (body ×${FN.mult ?? 2}) za <b>${dur(toFinal)}</b>`);
        else chip('finalOn', L.end.inMs, FN.minutes * 60000, 'end', `🔥 Body ×${FN.mult ?? 2}! Konec za <b>${dur(L.end.inMs)}</b>`);
      } else if (L.end && L.end.inMs > 0) chip('end', L.end.inMs, el + L.end.inMs, 'end', `🏁 Konec hry za <b>${dur(L.end.inMs)}</b>`);
      const Q = L.mech?.quests;
      if (Q?.open) chip(`quest${Q.open.k}`, Q.open.endsInMs, (Lc.quests?.windowMin ?? 4) * 60000, 'beacon', `🧭 Výprava ${Q.open.k + 1}: <b>${dur(Q.open.endsInMs)}</b>`);
      else if (Q?.nextInMs != null) chip('questNext', Q.nextInMs, Q.nextInMs, 'beacon', `🧭 Výprava za <b>${dur(Q.nextInMs)}</b>`);
      const E = L.mech?.event;
      if (E?.active && E.endsInMs != null) chip('eventOn', E.endsInMs, E.endsInMs, 'dark', `${esc(E.icon ?? '')} ${esc(E.name)} ještě <b>${dur(E.endsInMs)}</b>`);
      else if (E && E.startsInMs > 0) chip('eventNext', E.startsInMs, el + E.startsInMs, 'dark', `${esc(E.icon ?? '')} ${esc(E.name)} za <b>${dur(E.startsInMs)}</b>`);
      const O = L.mech?.outage;
      if (O?.active && O.endsInMs > 0) chip(`curse${O.k ?? ''}`, O.endsInMs, (Lc.outage?.deadline ?? 6) * 60000, 'curse', `⚠ Kletba ${esc(O.zoneName ?? '')}: <b>${dur(O.endsInMs)}</b>`);
      const F = L.mech?.forest;
      if (F?.startsInMs > 0) chip('forest', F.startsInMs, el + F.startsInMs, 'dark', `🌲 Les vyroste za <b>${dur(F.startsInMs)}</b>`);
      if (F?.next) chip(`troll${F.next.type.level}-${Math.round((el + F.next.inMs) / 60000)}`, F.next.inMs, 10 * 60000, 'dark', `${esc(F.next.type.icon ?? '🧌')} ${esc(F.next.type.name)} (${F.next.type.level}) za <b>${dur(F.next.inMs)}</b>`);
    }
    chips.sort((a, b) => a[0] - b[0]);
    const shown = this.allChips ? chips : chips.slice(0, 1);
    const more = chips.length - shown.length;
    let nextHtml = shown.map((c) => c[1]).join('') + (more > 0 ? `<span class="chip more">+${more}</span>` : '');
    if (L.ended && L.endPlace) nextHtml += `<span class="chip end">🚩 Sraz: <b>${esc(L.endPlace.name)}</b></span>`;
    // Before the start: preview of this layout (zones, clues and the event on
    // the map) (🎲 for another one is in the 🎛 panel).
    // Without the 🎛 panel only a button for a new random game (no spoilers).
    // Player mode before the start: nothing from the game (no zone panel, no
    // notices over the map), only ▶ Zahájit and 🎲 Nová hra. Admin mode = 🎛 open.
    const blind = !L.started && !document.body.classList.contains('orgopen');
    document.body.classList.toggle('blind', blind);
    if (blind) {
      // With real GPS the game starts only at the start place (lab.json start);
      // virtual / shifted position or the 🎛 panel: from anywhere.
      const far = this.startGap(state);
      const Z = this.startZone();
      if (this.armed && this.realStart() && Z && state.position && !state.zones?.[Z.id]?.inside && signedDistance(state.position, Z.shape) > 5) { this.begin(); return; }
      if (this.armed && this.realStart()) nextHtml += '<span class="chip go">⏳ Hra začne, až vyjdeš ze Startu</span><button class="chip" id="hudDisarm">✕ Zrušit</button>';
      else nextHtml += far == null ? '<button class="chip go" id="hudStart">▶ Zahájit hru</button>'
        : `<span class="chip">▶ Hru zahájíš ve Startu (${far} m odtud)</span>`;
      nextHtml += `<button class="chip" id="hudReroll">🎲 Nová hra · klíč <b>${esc(String(this.game.lab?.seed || L.seed || '–'))}</b></button>`;
    }
    else if (!L.started) {
      const E = L.mech?.event;
      if (E) nextHtml += `<span class="chip dark">${esc(E.icon ?? '')} ${esc(E.name)} v ${E.startMin}. min</span>`;
      const Z = L.mech?.zoneTypes;
      if (Z?.breadLine) nextHtml += `<span class="chip">🍞 chléb ${Z.breadBase} b (Tržiště–Pekárna ${Math.round(Math.hypot(Z.breadLine.a.x - Z.breadLine.b.x, Z.breadLine.a.y - Z.breadLine.b.y))} m)</span>`;
      // the game key and 🎲 live in the 🎛 panel
    }
    if (this.fastTimer) nextHtml = `<span class="chip end">⏩ Hra běží ×${this.speed} (vypneš v 🎛)</span>` + nextHtml;
    if ($('hudNext').dataset.html !== nextHtml) { $('hudNext').innerHTML = nextHtml; $('hudNext').dataset.html = nextHtml; }
    // "Začátek hry v 15:50": the game starts by itself (the clock waits for
    // 15:50 on every phone). Not if that time is more than 2 hours past.
    if (L.status === 'idle' && !this.autoStarted) {
      const at = resolveAt(this.game.lab.startAt, null, this.game.lab.dayStartMs);
      // Only once per set time: after Vynulovat it must not start again by itself
      const key = 'geogame-lab:autostarted';
      if (at != null && Date.now() < at + 2 * 3600000 && localStorage.getItem(key) !== String(at)) {
        this.autoStarted = true; localStorage.setItem(key, String(at)); this.begin(true); return;
      }
    }
    // First run: every mechanic on right away, so the preview (forest, special
    // zones, bread line, event) shows before the start
    if (!L.started && !this.autoOn && !Object.values(L.enabled ?? {}).some(Boolean)) {
      this.autoOn = true;
      for (const m of this.mechanics()) this.send({ type: 'lab:toggle', mechanic: m, on: true });
      localStorage.setItem('geogame-lab:knownMechs', JSON.stringify(this.mechanics()));
      return;
    }
    if (!L.started && !L.seed && !this.game.lab?.seed) { this.send({ type: 'lab:reroll' }); return; }
    if (!L.started && !this.introShown) { this.introShown = true; $('labintro').showModal(); }

    // One place for everything current (over the map): warnings, the newest
    // unread leader message, the zone you're in, what comes next.
    const unseen = L.messages.filter((m) => !this.seen.has(m.id));
    const msg = unseen[unseen.length - 1];
    this.msgId = msg?.id;
    if (msg && this.buzzedMsg !== msg.id) { this.buzzedMsg = msg.id; navigator.vibrate?.([200, 100, 200]); }
    // Game Master messages disappear by themselves after 15 s (they stay in Přehled › Události a zprávy)
    if (msg && this.timedMsg !== msg.id) {
      this.timedMsg = msg.id;
      clearTimeout(this.msgTimer);
      this.msgTimer = setTimeout(() => { for (const m of unseen) this.seen.add(m.id); this.saveSeen(); if (this.last) this.update(...this.last); }, 15000);
    }
    // At most 2 over the map (danger first, then the message, warnings, info,
    // the zone you're in); the rest behind "+N", tap to show all.
    const bars = [];
    const PRIO = { danger: 0, msg: 1, warn: 2, info: 3, zone: 4 };
    if (msg) bars.push(['msg', `<div class="zb msg"><button class="close" aria-label="Zavřít">✕</button><small>📣 ${clock(msg.at)}</small>${this.msgHtml(msg)}</div>`]);
    for (const a of L.alerts ?? []) bars.push([a.kind ?? 'info', `<div class="zb ${esc(a.kind ?? 'info')}">${esc(a.text)}</div>`]);
    if (L.started) for (const z of L.here ?? []) {
      if (z.dark) bars.push(['zone', `<div class="zb dark" style="--zc:${esc(z.color)}">🌑 <b>${esc(z.name)}</b> je zhasnutá – teď nedává body</div>`]);
      else bars.push(['zone', `<div class="zb ${z.earning ? 'earning' : ''}" style="--zc:${esc(z.color)}"><i></i>Jsi v zóně <b>${esc(z.name)}</b>${z.dead ? '' : z.visited === true ? ' · ✓ body za ni máš' : z.visited === false ? ' · nová zóna, body za chvíli' : ''}</div>`]);
    }
    bars.sort((a, b) => (PRIO[a[0]] ?? 3) - (PRIO[b[0]] ?? 3));
    const MAXBARS = 2;
    const hiddenBars = this.allBars ? 0 : Math.max(0, bars.length - MAXBARS);
    const html = bars.slice(0, bars.length - hiddenBars).map((b) => b[1]).join('')
      + (hiddenBars ? `<div class="zb more">+${hiddenBars} ${hiddenBars === 1 ? 'další' : 'další'} – klepni</div>` : this.allBars && bars.length > MAXBARS ? '<div class="zb more">skrýt</div>' : '');
    if ($('zonebar').dataset.html !== html) { $('zonebar').innerHTML = html; $('zonebar').dataset.html = html; }

    $('msgBadge').hidden = !unseen.length; $('msgBadge').textContent = unseen.length;
    if ($('labfeed').open) this.renderFeed();

    // End of game: statistics once per game
    const endKey = `geogame:${this.game.id}:labend`;
    if (L.ended && localStorage.getItem(endKey) !== String(state.lab.startedAt)) {
      localStorage.setItem(endKey, String(state.lab.startedAt));
      this.renderEnd(); $('labend').showModal();
    } else if ($('labend').open) this.renderEnd();


    // Locked clue: say why
    const LOCK = { dead: 'Jsi mrtvý – indicii prozkoumáš, až ožiješ u Oltáře.', dark: 'Tahle zóna je zhasnutá – indicie je zamčená.', notStarted: 'Indicie půjde prozkoumat, až hra začne.', paused: 'Hra je pozastavená – indicie počká.', ended: 'Hra skončila – indicie už nejde prozkoumat.' };
    if (view.focus?.locked && view.focus.status === 'none') $('hint').textContent = LOCK[view.focus.lockReason] ?? LOCK.dark;

  }
}
