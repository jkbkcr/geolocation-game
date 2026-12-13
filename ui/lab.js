// Lab (test version) UI: only created when the app is opened with ?lab.
// Layout:
//   HUD (top): game clock · real clock · total points (tap = overview) · ?
//   next line: what happens next (zone goes dark, beacon moves, end)
//   zone bar (over the map): which zone you're in, points earned there, warnings
//   bottom tools: Indicie · Kód · Zprávy · ⋯
//   ⋯ menu › Hra (start/pause/end), Mechaniky (on/off + ⚙ settings), Testování
import { MECHANICS, resolveAt } from '../core/lab.js';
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
  dark: 'Zóny postupně na chvíli zhasínají. Zhasnutá zóna je šedá, nedává body a její indicie jsou zamčené. Řádek pod časem ukazuje, která zhasne příště.',
  fog: 'Mapa je černá. Vidíš jen okolí kolem sebe a místa, kudy jsi už prošel.',
  score: 'Body nahoře vpravo (klepni na ně pro přehled): body za každou minutu v zóně, za indicie, maják a kódy.',
  beacon: 'Oranžový kruh ✦ se po čase přesune jinam. Kdo v něm stojí ve chvíli přesunu, dostane body.',
  ...MECH_HELP,
  codes: 'Tlačítko Kód dole: napiš kód od rozhodčího nebo ze žetonu. Každý kód platí jednou a odemkne na mapě nové místo k prozkoumání (modrý kruh 📍). Testovací kódy: SVETLO, TICHO, ZETON.',
  messages: 'Občas přijde zpráva od vedoucího hry (telefon zavibruje). Všechny zprávy s časem najdeš pod tlačítkem Zprávy.',
};
export const LABELS = {
  dark: 'Zhasínání zón', fog: 'Mlha', score: 'Body',
  beacon: 'Putující maják', ...MECH_LABELS,
  codes: 'Zadávání kódů', messages: 'Zprávy od vedoucího',
};
const label = (m) => LABELS[m] ?? m;

// Map symbols (? help)
const LEGEND = [
  ['🔵', 'Ty (modrý bod) a světlejší kruh = přesnost GPS. Tlačítko ◎ vpravo: zelené = mapa se pohybuje s tebou, oranžové = mapa stojí (klepni a vrátí se na tebe).'],
  ['▱', 'Barevná plocha s názvem = zóna. Vybarvené čtverečky a 🎨 % = kolik jsi jí prošel.'],
  ['?', 'Žlutý čárkovaný kruh = tady někde je indicie. Projdi ho, až najdeš přesné místo, objeví se Prozkoumat.'],
  ['📍', 'Modrý kruh = místo odemčené kódem.'],
  ['✦', 'Oranžový kruh = maják. Stůj v něm, až se přesune. 📡 čárkovaně = kam půjde příště (Detektor), 🧭 šipka na okraji = směr k němu.'],
  ['📚', 'Ikona před názvem zóny = typ zóny: 📚 Knihovna, ⚡ Rozvodna, 🏪 Tržiště, 🍞 Pekárna, 🕯 Kaple.'],
  ['⚠', 'Červená blikající zóna = porucha, dojdi ji opravit.'],
  ['☢', 'Žlutozeleně šrafovaná zóna = zamoření, ber body pryč.'],
  ['⚒', 'Oranžová plocha = kovárna.'],
  ['┅', 'Červená čárkovaná čára = hranice hry.'],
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
      </div>
      <div id="hudNext"></div>`);
    // One top row: GPS source and accuracy move into the HUD (zone name and
    // clue count are shown over the map and in the Deník)
    $('hud').prepend($('src'), $('acc'));
    const map = $('map'), wrap = document.createElement('div');
    wrap.id = 'mapwrap'; map.before(wrap); wrap.append(map);
    wrap.insertAdjacentHTML('beforeend', '<div id="zonebar"></div>');

    // --- Bottom tools ---
    $('cluesBtn').insertAdjacentHTML('afterend', '<button id="labCodeBtn" hidden>Kód</button><button id="labMsgsBtn">Přehled<span id="msgBadge" hidden></span></button>');

    // --- Dialogs ---
    const helpList = () => this.mechanics().map((m) => `<li><b>${esc(label(m))}</b><br>${esc(HELP[m] ?? '')}</li>`).join('');
    document.body.insertAdjacentHTML('beforeend', `
      <dialog id="labintro">
        <h2>Testovací verze hry</h2>
        <p>Tady si můžeš vyzkoušet nové herní mechaniky. Běžná hra se tím nijak nemění.</p>
        <ol class="steps">
          <li>Klepni na <b>Zahájit hru</b> – začne běžet herní čas. Chrome se zeptá na polohu – <b>povol ji</b>.</li>
          <li>Nahoře je <b>herní čas</b> ⏱, <b>skutečný čas</b> 🕐 a <b>body</b> (klepnutím uvidíš, za co jsou).</li>
          <li>Hru ovládáš v <b>⋯</b>: zahájit, pauza, ukončit, vynulovat, zapnutí a nastavení každé mechaniky.</li>
        </ol>
        <button id="labGo" class="big">Zahájit hru</button>
        <details><summary>Co která mechanika dělá</summary><ul class="help" data-help></ul></details>
        <button data-close>Jen se rozhlédnout</button>
      </dialog>
      <dialog id="labhelp"><h2>Jak to funguje</h2><ul class="help" data-help></ul>
        <details><summary>Co znamenají značky na mapě</summary><ul class="help legend">${LEGEND.map(([s, t]) => `<li><span class="sym">${s}</span> ${t}</li>`).join('')}</ul></details>
        <button data-close>Zavřít</button></dialog>
      <dialog id="labcodeDlg"><h2>Zadat kód</h2>
        <p class="small">Kód dostanete od rozhodčího nebo je napsaný na žetonu.</p>
        <form id="labcode" class="inline"><input id="labcodeIn" placeholder="např. SVETLO" autocomplete="off" autocapitalize="characters"><button>OK</button></form>
        <p id="labcodeMsg"></p><button data-close>Zavřít</button></dialog>
      <dialog id="labfeed"><div class="tabs"><button data-tab="events">Události a zprávy</button><button data-tab="stats">Body a statistika</button></div>
        <div id="labfeedBody"></div><button data-close>Zavřít</button></dialog>
      <dialog id="labend"><h2>Konec hry</h2><div id="labendBody"></div><button data-close>Zavřít</button></dialog>`);
    const fillHelp = () => { for (const u of document.querySelectorAll('[data-help]')) u.innerHTML = helpList(); };
    fillHelp();
    for (const b of document.querySelectorAll('#labintro [data-close], #labhelp > [data-close], #labcodeDlg [data-close], #labfeed [data-close], #labend [data-close]')) {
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
      if (!Object.values(this.last?.[0].lab?.enabled ?? {}).some(Boolean)) {
        for (const m of this.mechanics()) send({ type: 'lab:toggle', mechanic: m, on: true });
      }
      this.seen.clear(); this.saveSeen();
      send({ type: 'lab:start', auto });
      this.requestGps?.();   // inside the tap, so Chrome shows its location question
      $('labintro').close(); $('menu').close();
    };
    $('labGo').addEventListener('click', () => this.begin());

    // --- Code entry ---
    $('labCodeBtn').addEventListener('click', () => { $('labcodeMsg').textContent = ''; $('labcodeDlg').showModal(); $('labcodeIn').focus(); });
    $('labcode').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $('labcodeIn').value.trim();
      if (!code) return;
      const before = this.last?.[1].lab.codesFound.length ?? 0;
      const itemsBefore = this.last?.[1].lab.mech?.inventory?.items.length ?? 0;
      send({ type: 'lab:code', code });
      const after = this.last?.[1].lab.codesFound;
      const items = this.last?.[1].lab.mech?.inventory?.items ?? [];
      const newItem = items.length > itemsBefore ? items[items.length - 1] : null;
      $('labcodeMsg').textContent = newItem ? `✓ Získal jsi předmět: ${newItem.icon ?? ''} ${newItem.name}! Najdeš ho v inventáři 🎒.`
        : after && after.length > before
        ? `✓ ${after[after.length - 1].message ?? 'Kód přijat.'}${after[after.length - 1].points ? ` (+${after[after.length - 1].points} b)` : ''}${after[after.length - 1].place ? ` Na mapě se objevilo nové místo: ${after[after.length - 1].place.title}.` : ''}`
        : '✗ Neplatný nebo už použitý kód.';
      $('labcodeIn').value = '';
    });

    // --- ⋯ menu: game control, mechanics, test tools ---
    $('menu').querySelector('h2').insertAdjacentHTML('afterend', `
      <section id="labmenu">
        <h3>Hra</h3>
        <p id="labState" class="small"></p>
        <div class="row"><button id="labStart">▶ Zahájit</button><button id="labPause">Pauza</button><button id="labEnd">Ukončit</button></div>
        <button id="labReset">Vynulovat (zpět před začátek)</button>
        <h3>Mechaniky <span class="small">zapnout · ⚙ nastavit</span></h3>
        <div id="labMechs"></div>
        <h3>Testování</h3>
        <div class="row"><button id="labBeaconMove">✦ Přesunout maják</button><button data-set="">⚙ Všechna nastavení</button></div>
        <div class="row"><button id="labLog">💾 Uložit log hry</button><button id="labLogPrev" hidden>💾 Log minulé hry</button><label class="cb"><input type="checkbox" id="labLogPos"> ukládat polohu</label></div>
        <p class="small">Stáhne soubor s průběhem hry (body, události, předměty, po 10 s zóna a skóre, se zaškrtnutím i poloha). Vynulování hru uloží jako „minulou hru“. Pošli mi ho a rozeberu, co potřebuje doladit.</p>
      </section>`);
    this.renderMechs();
    $('labPause').addEventListener('click', () => send({ type: this.last?.[1].lab.status === 'paused' ? 'lab:resume' : 'lab:pause' }));
    $('labEnd').addEventListener('click', () => send({ type: 'lab:end' }));
    $('labLog').addEventListener('click', () => this.saveLog());
    $('labLogPrev').hidden = !localStorage.getItem('geogame-lab:lastLog');
    $('labLogPrev').addEventListener('click', () => { try { const d = JSON.parse(localStorage.getItem('geogame-lab:lastLog')); if (d) this.download(d); } catch {} });
    $('labLogPos').checked = localStorage.getItem('geogame-lab:logPos') !== '0';
    $('labLogPos').addEventListener('change', (e) => localStorage.setItem('geogame-lab:logPos', e.target.checked ? '1' : '0'));
    $('labBeaconMove').addEventListener('click', () => { send({ type: 'lab:beaconMove' }); $('menu').close(); });
    $('labStart').addEventListener('click', () => this.begin());
    // Two taps, so it can't happen by accident
    const reset = $('labReset');
    reset.addEventListener('click', () => {
      if (!reset.classList.contains('armed')) {
        reset.classList.add('armed'); reset.textContent = 'Opravdu vynulovat? Klepni znovu';
        setTimeout(() => { reset.classList.remove('armed'); reset.textContent = 'Vynulovat (zpět před začátek)'; }, 4000);
        return;
      }
      reset.classList.remove('armed'); reset.textContent = 'Vynulovat (zpět před začátek)';
      this.seen.clear(); this.saveSeen();
      localStorage.removeItem(`geogame:${this.game.id}:labend`);
      localStorage.removeItem(`geogame:${this.game.id}:dismissed`);
      this.keepLastLog(); // Vynulovat: keep the finished game's log for 💾 Log minulé hry
      send({ type: 'lab:reset' }); $('menu').close();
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
    $('hudNext').addEventListener('click', () => { this.allChips = !this.allChips; this.update(...this.last); });
  }

  mechanics() { return MECHANICS; }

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
      <table class="pts"><tbody>${P.bySrc.length ? P.bySrc.map((b) => row(esc(b.label), `<b>${sign(b.pts)}</b>`, b.src === 'zone' ? '' : `${b.count}×`)).join('') : row('Zatím žádné body', '')}</tbody></table>
      ${P.zones.length ? `<h3>Zóny</h3><table class="pts"><tbody>${P.zones.map((z) => row(esc(z.label), sign(z.pts), `${Math.floor(z.min)} min`)).join('')}</tbody></table>` : ''}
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
        ${L.enabled.codes ? `<tr><td>Kódy</td><td class="n">${S.codes}</td></tr>` : ''}
        ${O ? `<tr><td>Poruchy opravené / neopravené</td><td class="n">${O.fixed} / ${O.failed}</td></tr>` : ''}
      </tbody></table>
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

  keepLastLog() {
    const d = this.buildLog();
    if (d && d.startedAt != null) { try { localStorage.setItem('geogame-lab:lastLog', JSON.stringify(d)); } catch {} }
    try { localStorage.removeItem('geogame-lab:track'); } catch {}
    this.trk = null;
    $('labLogPrev').hidden = false;
  }

  download(data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `log-hry-${data.seed || 'x'}-${new Date(data.startedAt ?? Date.now()).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json`;
    document.body.append(a); a.click(); a.remove();
  }

  saveLog() { const d = this.buildLog(); if (d) this.download(d); }

  buildLog() {
    const [state, view] = this.last ?? [];
    if (!state) return null;
    const { paintCells, basemap, ...labCfg } = this.game.lab ?? {};
    const L = state.lab ?? {};
    const data = {
      app: document.body.dataset.ver ?? '', savedAt: new Date().toISOString(), seed: view.lab.seed,
      status: view.lab.status, startedAt: L.startedAt, endedAt: L.endedAt, elapsedMs: view.lab.elapsedMs,
      points: view.lab.points, enabled: L.enabled,
      lab: { ...L, painted: Object.fromEntries(Object.entries(L.painted ?? {}).map(([z, c]) => [z, `${c.length}/${paintCells?.[z]?.length ?? '?'}`])) },
      investigations: state.investigations, positions: localStorage.getItem('geogame-lab:logPos') !== '0',
      track: (this.trk?.start === L.startedAt ? this.trk.pts : []).map((r) => (localStorage.getItem('geogame-lab:logPos') !== '0' ? r : [r[0], null, null, null, r[4], r[5]])),
      trackFormat: '[t, x, y, accuracy, zones, score]', settings: labCfg,
    };
    return data;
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
    $('labStart').disabled = L.started;
    $('labReset').disabled = !L.started;
    $('labPause').textContent = L.status === 'paused' ? 'Pokračovat' : 'Pauza';
    $('labPause').disabled = !(L.status === 'running' || L.status === 'paused');
    $('labEnd').disabled = !(L.status === 'running' || L.status === 'paused');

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
      this.lastScore = L.score;
    }

    // What happens next: only the nearest thing; tap the row to see all
    const chips = [];
    if (L.started && !L.ended) {
      if (L.beacon?.movesInMs != null) chips.push([L.beacon.movesInMs, `<span class="chip beacon">✦ Maják se přesune za <b>${dur(L.beacon.movesInMs)}</b></span>`]);
      const D = L.darkInfo;
      if (D?.zone) chips.push([D.backInMs, `<span class="chip dark">🌑 <b>${esc(D.zone)}</b> je ve tmě ještě <b>${dur(D.backInMs)}</b></span>`]);
      else if (D?.next?.inMs != null) chips.push([D.next.inMs, `<span class="chip dark">🌑 <b>${esc(D.next.zone)}</b> zhasne za <b>${dur(D.next.inMs)}</b></span>`]);
      if (L.end && L.end.inMs > 0) chips.push([L.end.inMs, `<span class="chip end">🏁 Konec hry za <b>${dur(L.end.inMs)}</b></span>`]);
    }
    chips.sort((a, b) => a[0] - b[0]);
    const shown = this.allChips ? chips : chips.slice(0, 1);
    const more = chips.length - shown.length;
    let nextHtml = shown.map((c) => c[1]).join('') + (more > 0 ? `<span class="chip more">+${more}</span>` : '');
    if (L.ended && L.endPlace) nextHtml += `<span class="chip end">🚩 Sraz: <b>${esc(L.endPlace.name)}</b></span>`;
    if (!L.started) nextHtml += '<span class="chip">hru zahájíš v ⋯</span>';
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
    if (!L.started && !this.introShown) { this.introShown = true; $('labintro').showModal(); }

    // One place for everything current (over the map): warnings, the newest
    // unread leader message, the zone you're in, what comes next.
    const unseen = L.messages.filter((m) => !this.seen.has(m.id));
    const msg = unseen[unseen.length - 1];
    this.msgId = msg?.id;
    if (msg && this.buzzedMsg !== msg.id) { this.buzzedMsg = msg.id; navigator.vibrate?.([200, 100, 200]); }
    // At most 2 over the map (danger first, then the message, warnings, info,
    // the zone you're in); the rest behind "+N", tap to show all.
    const bars = [];
    const PRIO = { danger: 0, msg: 1, warn: 2, info: 3, zone: 4 };
    if (msg) bars.push(['msg', `<div class="zb msg"><button class="close" aria-label="Zavřít">✕</button><small>📣 ${clock(msg.at)}</small>${this.msgHtml(msg)}</div>`]);
    for (const a of L.alerts ?? []) bars.push([a.kind ?? 'info', `<div class="zb ${esc(a.kind ?? 'info')}">${esc(a.text)}</div>`]);
    if (L.started) for (const z of L.here ?? []) {
      if (z.dark) bars.push(['zone', `<div class="zb dark" style="--zc:${esc(z.color)}">🌑 <b>${esc(z.name)}</b> je zhasnutá – teď nedává body</div>`]);
      else bars.push(['zone', `<div class="zb ${z.earning ? 'earning' : ''}" style="--zc:${esc(z.color)}"><i></i>Jsi v zóně <b>${esc(z.name)}</b>${z.pts != null ? ` · tady <b>${z.pts} b</b>` : ''}</div>`]);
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

    $('labCodeBtn').hidden = !L.enabled.codes && !L.enabled.inventory;

    // Locked clue: say why
    const LOCK = { dark: 'Tahle zóna je zhasnutá – indicie je zamčená.', notStarted: 'Indicie půjde prozkoumat, až hra začne.', paused: 'Hra je pozastavená – indicie počká.', ended: 'Hra skončila – indicie už nejde prozkoumat.' };
    if (view.focus?.locked && view.focus.status === 'none') $('hint').textContent = LOCK[view.focus.lockReason] ?? LOCK.dark;

  }
}
