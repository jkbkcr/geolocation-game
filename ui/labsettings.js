// Lab › Nastavení: edit every mechanic's values on this phone before the game.
// Saved in localStorage as overrides over data/lab.json + data/game.json
// (see core/labconfig.js). "Vrátit výchozí" deletes them.
import { hashCode } from '../core/lab.js';

const KEY = 'geogame-lab:settings';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function loadOverrides() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}

// "5" -> 5, "+5" / "21:30" stay text, "" -> undefined
const parseAt = (v) => { v = v.trim(); if (!v) return undefined; return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v; };
const num = (v) => (v.trim() === '' ? undefined : Number(v));

export class LabSettings {
  constructor(game, gameData, lab) {
    this.game = game; this.gameData = gameData; this.lab = lab;
    document.body.insertAdjacentHTML('beforeend', '<dialog id="labset"></dialog>');
    $('labmenu').insertAdjacentHTML('beforeend', '<button id="labSetBtn">Nastavení mechanik</button>');
    $('labSetBtn').addEventListener('click', () => { $('menu').close(); this.render(); $('labset').showModal(); });
  }

  render() {
    const L = this.lab, G = this.gameData, P = L.points ?? {}, B = L.beacon ?? {}, D = L.dark ?? {}, F = L.fog ?? {}, E = L.end ?? {};
    const field = (id, label, value, help = '', type = 'text') =>
      `<label class="f"><span>${label}</span><input id="${id}" type="${type}" inputmode="${type === 'number' ? 'decimal' : 'text'}" value="${esc(value)}"><small>${help}</small></label>`;
    const AT = 'číslo nebo +číslo = minuty od startu, 21:30 = pevný čas';
    const order = [...(D.zones ?? []), ...this.game.zones.map((z) => z.id).filter((id) => !(D.zones ?? []).includes(id))];
    const zones = order.map((id) => this.game.zones.find((z) => z.id === id)).filter(Boolean).map((z) => `<label class="cb"><input type="checkbox" data-zone="${z.id}" ${(D.zones ?? []).includes(z.id) ? 'checked' : ''}> ${esc(z.name)}</label>`).join('');
    const clue = (p) => {
      const c = L.clues?.[p.id] ?? {};
      const t = c.type ?? 'normal';
      const opt = (v, l) => `<option value="${v}" ${t === v ? 'selected' : ''}>${l}</option>`;
      return `<div class="row-card" data-clue="${p.id}" data-type="${t}"><b>${esc(p.title)}</b>
        <select>${opt('normal', 'Běžná (text indicie)')}${opt('riddle', 'Hádanka')}${opt('fake', 'Falešná stopa')}${opt('codeword', 'Kódové slovo')}</select>
        <input data-k="question" placeholder="Otázka hádanky" value="${esc(c.question)}">
        <input data-k="answers" placeholder="Správné odpovědi, oddělené čárkou" value="${esc((c.answers ?? []).join(', '))}">
        <input data-k="text" placeholder="Text (falešná stopa / kódové slovo)" value="${esc(c.text)}">
        <input data-k="word" placeholder="Kódové slovo" value="${esc(c.word)}"></div>`;
    };
    const code = (c = {}) => `<div class="row-card" data-code data-hash="${esc(c.hash)}">
        <input data-k="label" placeholder="Název (např. Světelný signál)" value="${esc(c.label)}">
        <input data-k="code" placeholder="${c.hash ? 'Kód je nastavený – napiš nový pro změnu' : 'Kód (např. SVETLO)'}">
        <input data-k="points" type="number" placeholder="Body" value="${esc(c.points)}">
        <input data-k="message" placeholder="Zpráva po zadání" value="${esc(c.message)}">
        <button type="button" class="rm">Odebrat kód</button></div>`;
    const msg = (m = {}) => `<div class="row-card" data-msg>
        <input data-k="at" placeholder="Kdy (5, +5 nebo 21:30)" value="${esc(m.at)}">
        <input data-k="every" type="number" placeholder="Opakovat každých … min (prázdné = jednou)" value="${esc(m.every)}">
        <input data-k="text" placeholder="Text zprávy" value="${esc(m.text)}">
        <button type="button" class="rm">Odebrat zprávu</button></div>`;

    $('labset').innerHTML = `<h2>Nastavení mechanik</h2>
      <p class="small">Platí jen pro tento telefon. Po uložení se aplikace načte znovu. Časy: ${AT} (před 12:00 = po půlnoci).</p>
      <form id="labsetForm">
      <h3>Hra a hodiny</h3>
      ${field('s_start', 'Startovní kód', '', L.startCode ? 'nastavený – napiš nový pro změnu' : 'zatím není')}
      ${field('s_endAt', 'Konec hry', E.at, AT)}
      ${field('s_endPlace', 'Místo srazu', E.place)}
      ${field('s_endText', 'Zpráva na konci', E.text)}
      <h3>Indicie</h3>
      ${field('s_radius', 'Poloměr odemčení (m)', G.points[0]?.radius, 'jak blízko musí tým být', 'number')}
      ${field('s_delay', 'Zkoumání trvá (s)', G.settings?.revealDelaySec ?? 10, '', 'number')}
      ${field('s_hint', 'Hledací kruh – poloměr (m)', G.settings?.hintRadius ?? 15, 'čárkovaný kruh na mapě', 'number')}
      <h3>Zhasínání zón</h3>
      ${field('s_darkAt', 'První zhasne', D.at, AT)}
      ${field('s_darkEvery', 'Další zóna zhasne každých (min)', D.every, '', 'number')}
      ${field('s_darkDur', 'Tma trvá (min)', D.duration, '', 'number')}
      <div class="zones"><span>Které zóny se střídají (v tomto pořadí)</span>${zones}</div>
      <h3>Mlha</h3>
      ${field('s_fogR', 'Vidíš kolem sebe (m)', F.radius ?? 80, '', 'number')}
      ${field('s_fogT', 'Odkrytá stopa – šířka (m)', F.trail ?? 40, 'kolik zůstane vidět kolem cesty', 'number')}
      <h3>Body</h3>
      ${field('s_pZone', 'Za minutu v zóně', P.perZoneMinute ?? 1, '', 'number')}
      ${field('s_pClue', 'Za prozkoumanou indicii', P.perClue ?? 10, '', 'number')}
      ${field('s_pRiddle', 'Za vyřešenou hádanku', P.perRiddle ?? 15, '', 'number')}
      <h3>Maják</h3>
      <label class="f"><span>Kde se objevuje</span><select id="s_bMode">
        <option value="list" ${B.mode !== 'random' ? 'selected' : ''}>Pevná místa (po řadě)</option>
        <option value="random" ${B.mode === 'random' ? 'selected' : ''}>Náhodně v zónách</option>
        <option value="area" ${B.mode === 'area' ? 'selected' : ''}>Náhodně kdekoli v okolí náměstí</option></select>
        <small>V zónách: náhodné místo uvnitř některé zóny. V okolí: náhodné místo na ulici nebo cestě do zadané vzdálenosti od středu náměstí.</small></label>
      ${field('s_bArea', 'Okolí náměstí – do vzdálenosti (m)', B.areaRadius ?? 300, 'jen pro „kdekoli v okolí“; mapa sahá asi 450 m', 'number')}
      ${field('s_bSeed', 'Náhodný klíč (seed)', B.seed, 'stejný klíč = stejná náhodná místa na všech telefonech; prázdné = při každém startu jiná')}
      ${field('s_bAt', 'Objeví se', B.at ?? 0, AT)}
      ${field('s_bEvery', 'Přesune se každých (min)', B.every ?? 5, '', 'number')}
      ${field('s_bRadius', 'Poloměr (m)', B.radius ?? 25, '', 'number')}
      ${field('s_bPoints', 'Body při přesunu', B.points ?? 20, '', 'number')}
      <h3>Typy indicií</h3>
      ${this.game.points.map(clue).join('')}
      <h3>Kódy</h3>
      <div id="s_codes">${(L.codes ?? []).map(code).join('')}</div>
      <button type="button" id="s_addCode">+ Přidat kód</button>
      <h3>Zprávy od vedoucího</h3>
      <div id="s_msgs">${(L.messages ?? []).map(msg).join('')}</div>
      <button type="button" id="s_addMsg">+ Přidat zprávu</button>
      <div class="actions">
        <button class="big">Uložit</button>
        <button type="button" id="s_export">Exportovat nastavení</button>
        <button type="button" id="s_reset">Vrátit výchozí</button>
        <button type="button" id="s_close">Zavřít bez uložení</button>
      </div>
      <textarea id="s_json" hidden readonly></textarea>
      </form>`;

    const f = $('labsetForm');
    f.addEventListener('click', (e) => { if (e.target.matches('.rm')) e.target.closest('.row-card').remove(); });
    f.addEventListener('change', (e) => { if (e.target.matches('[data-clue] select')) e.target.closest('[data-clue]').dataset.type = e.target.value; });
    $('s_addCode').addEventListener('click', () => $('s_codes').insertAdjacentHTML('beforeend', code()));
    $('s_addMsg').addEventListener('click', () => $('s_msgs').insertAdjacentHTML('beforeend', msg()));
    $('s_close').addEventListener('click', () => $('labset').close());
    $('s_reset').addEventListener('click', (e) => {
      if (e.target.dataset.armed) { localStorage.removeItem(KEY); location.reload(); return; }
      e.target.dataset.armed = '1'; e.target.textContent = 'Opravdu? Klepni znovu';
    });
    $('s_export').addEventListener('click', async () => {
      const text = JSON.stringify(this.collect(), null, 2);
      $('s_json').hidden = false; $('s_json').value = text;
      try { await navigator.clipboard.writeText(text); $('s_export').textContent = 'Zkopírováno – pošli mi to'; } catch { $('s_json').select(); }
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      localStorage.setItem(KEY, JSON.stringify(this.collect()));
      location.reload();
    });
  }

  // Read the form into an overrides object.
  collect() {
    const v = (id) => $(id).value;
    const rows = (sel) => [...document.querySelectorAll(sel)].map((r) => Object.fromEntries([...r.querySelectorAll('[data-k]')].map((i) => [i.dataset.k, i.value.trim()])));
    const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined && x !== '' && !Number.isNaN(x)));
    const L = this.lab;

    const clues = {};
    for (const r of document.querySelectorAll('[data-clue]')) {
      const type = r.querySelector('select').value;
      if (type === 'normal') continue;
      const g = (k) => r.querySelector(`[data-k="${k}"]`).value.trim();
      if (type === 'riddle') clues[r.dataset.clue] = { type, question: g('question'), answers: g('answers').split(',').map((s) => s.trim()).filter(Boolean) };
      if (type === 'fake') clues[r.dataset.clue] = { type, text: g('text') };
      if (type === 'codeword') clues[r.dataset.clue] = { type, text: g('text'), word: g('word') };
    }
    const codes = [...document.querySelectorAll('[data-code]')].map((r, i) => {
      const x = rows('[data-code]')[i];
      const hash = x.code ? hashCode(x.code) : r.dataset.hash;
      return hash ? clean({ hash, label: x.label, points: num(x.points ?? ''), message: x.message }) : null;
    }).filter(Boolean);
    const messages = rows('[data-msg]').filter((m) => m.text).map((m) => clean({ at: parseAt(m.at) ?? 0, every: num(m.every), text: m.text }));

    return {
      game: clean({ pointRadius: num(v('s_radius')), revealDelaySec: num(v('s_delay')), hintRadius: num(v('s_hint')) }),
      lab: {
        startCode: v('s_start').trim() ? hashCode(v('s_start')) : L.startCode,
        end: clean({ at: parseAt(v('s_endAt')), place: v('s_endPlace').trim(), text: v('s_endText').trim() }),
        dark: clean({ at: parseAt(v('s_darkAt')), every: num(v('s_darkEvery')), duration: num(v('s_darkDur')),
          zones: [...document.querySelectorAll('[data-zone]')].filter((c) => c.checked).map((c) => c.dataset.zone) }),
        fog: clean({ radius: num(v('s_fogR')), trail: num(v('s_fogT')) }),
        points: clean({ perZoneMinute: num(v('s_pZone')), perClue: num(v('s_pClue')), perRiddle: num(v('s_pRiddle')) }),
        beacon: clean({ mode: v('s_bMode'), seed: v('s_bSeed').trim(), areaRadius: num(v('s_bArea')), at: parseAt(v('s_bAt')), every: num(v('s_bEvery')), radius: num(v('s_bRadius')), points: num(v('s_bPoints')) }),
        clues, codes, messages,
      },
    };
  }
}
