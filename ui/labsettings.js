// Lab › Nastavení: edit every mechanic's values on this phone before the game.
// Saved in localStorage as overrides over data/lab.json + data/game.json
// (see core/labconfig.js). "Vrátit výchozí" deletes them.
//
// The dialog is a list of sections (one per mechanic). A mechanic adds its
// own with registerSection({ id, title, html(ctx), collect(ctx) }):
//   html:    returns the fields (use ctx.field / ctx.esc)
//   collect: returns { lab: {...}, game: {...} } parts to save (merged)
// Open a section directly: document.dispatchEvent(new CustomEvent('labsettings', { detail: id }))
import { hashCode } from '../core/lab.js';
import { diffOverrides } from '../core/labconfig.js';

const KEY = 'geogame-lab:settings';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function loadOverrides() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}

// "5" -> 5, "+5" / "21:30" stay text, "" -> undefined
const parseAt = (v) => { v = v.trim(); if (!v) return undefined; return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v; };
const num = (v) => (v.trim() === '' ? undefined : Number(String(v).replace(',', '.')));
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined && x !== '' && !Number.isNaN(x)));
const v = (id) => $(id).value;
const AT = 'číslo nebo +číslo = minuty od startu, 21:30 = pevný čas';
const field = (id, label, value, help = '', type = 'text') =>
  `<label class="f"><span>${label}</span><input id="${id}" type="${type}" ${type === 'number' ? 'step="any" inputmode="decimal"' : ''} value="${esc(value)}"><small>${help}</small></label>`;
const select = (id, label, value, opts, help = '') =>
  `<label class="f"><span>${label}</span><select id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${value === k ? 'selected' : ''}>${l}</option>`).join('')}</select><small>${help}</small></label>`;

export const SECTIONS = [];
export function registerSection(sec, { after } = {}) {
  const i = after ? SECTIONS.findIndex((s) => s.id === after) : -1;
  if (i >= 0) SECTIONS.splice(i + 1, 0, sec); else SECTIONS.push(sec);
}

registerSection({
  id: 'game', title: 'Hra, hodiny a herní klíč',
  html: ({ L }) => `
    ${field('s_seed', 'Herní klíč (seed)', L.seed ?? L.beacon?.seed ?? '', 'všechna náhoda ve hře (místa majáku, pořadí zón…). Stejný klíč = stejná hra na všech telefonech. Prázdné = při každém startu se vylosuje náhodné čtyřmístné číslo (uvidíš ho v menu u stavu hry).')}
    ${field('s_startAt', 'Začátek hry v', L.startAt ?? '', 'např. 15:50 – hra v tu chvíli začne sama na všech telefonech (podle hodin v telefonu). Prázdné = až klepneš na Zahájit hru.')}
    ${field('s_endAt', 'Konec hry', L.end?.at, AT)}
    ${field('s_endPlace', 'Místo srazu', L.end?.place)}
    ${field('s_endPlaceAt', 'Místo srazu – souřadnice', L.end?.placeAt?.join(', ') ?? '', 'např. 49.321006, 13.700675 – po konci hry tam na mapě bliká 🚩')}
    ${field('s_endText', 'Zpráva na konci', L.end?.text)}`,
  collect: ({ L }) => ({ lab: {
    seed: v('s_seed').trim(), startAt: v('s_startAt').trim(),
    end: clean({ at: parseAt(v('s_endAt')), place: v('s_endPlace').trim(), text: v('s_endText').trim(), placeAt: ((a) => (a.length === 2 && a.every(Number.isFinite) ? a : undefined))(v('s_endPlaceAt').split(/[,;\s]+/).filter(Boolean).map(Number)) }),
  } }),
});

registerSection({
  id: 'points', title: 'Indicie na mapě',
  html: ({ G, L }) => `
    ${field('s_clueItem', 'Šance na předmět z indicie (%)', L.clueItemChance ?? 50, 'po prozkoumání indicie padne náhodný základní předmět', 'number')}
    ${field('s_radius', 'Poloměr odemčení (m)', G.points[0]?.radius, 'jak blízko musí tým být', 'number')}
    ${field('s_delay', 'Zkoumání trvá (s)', G.settings?.revealDelaySec ?? 10, '', 'number')}
    ${field('s_hint', 'Hledací kruh – poloměr (m)', G.settings?.hintRadius ?? 15, 'čárkovaný kruh na mapě', 'number')}`,
  collect: () => ({ game: clean({ pointRadius: num(v('s_radius')), revealDelaySec: num(v('s_delay')), hintRadius: num(v('s_hint')) }), lab: clean({ clueItemChance: num(v('s_clueItem')) }) }),
});

registerSection({
  id: 'zonetypes', title: 'Typy zón (Knihovna, Rozvodna, Tržiště, Pekárna)',
  html: ({ L }) => { const Z = L.zoneTypes ?? {}; return `
    ${field('s_ztBread100', 'Chléb: bodů za 100 m', Z.breadPer100m ?? '', 'cena chleba = vzdálenost Tržiště–Pekárna (středy zón); 0 = pevná cena níž', 'number')}
    ${field('s_ztBreadMin', 'Chléb: nejmenší cena', Z.breadMin ?? 10, '', 'number')}
    ${field('s_ztBread', 'Chléb: pevná cena', Z.breadPrice ?? 30, 'jen když je „bodů za 100 m“ 0', 'number')}
    ${field('s_ztBake', 'Pečení chleba (s)', Z.bakeSec ?? 60, '', 'number')}
    ${field('s_ztTrade', 'Tržiště: kolik předmětů za 1', Z.tradeGive ?? 2, '', 'number')}
    ${field('s_ztLib', 'Knihovna: čekání po odchodu (min)', Z.libraryCooldownMin ?? 5, '', 'number')}
    ${field('s_ztPower', 'Rozvodna: nabití z prázdné na plnou (min)', Z.powerChargeMin ?? 3, '', 'number')}`; },
  collect: () => ({ lab: { zoneTypes: { breadPer100m: num(v('s_ztBread100')) ?? 0, ...clean({ breadMin: num(v('s_ztBreadMin')), breadPrice: num(v('s_ztBread')), bakeSec: num(v('s_ztBake')), tradeGive: num(v('s_ztTrade')), libraryCooldownMin: num(v('s_ztLib')), powerChargeMin: num(v('s_ztPower')) }) } } }),
});

registerSection({
  id: 'score', title: 'Body',
  html: ({ L }) => { const P = L.points ?? {}; return `
    ${field('s_pZone', 'Za minutu v zóně', P.perZoneMinute ?? 1, '', 'number')}
    ${field('s_pClue', 'Za prozkoumanou indicii', P.perClue ?? 10, 'místa odemčená kódem mají body nastavené u kódu', 'number')}`; },
  collect: () => ({ lab: { points: clean({ perZoneMinute: num(v('s_pZone')), perClue: num(v('s_pClue')) }) } }),
});

// (Zhasínání zón: settings section removed while the mechanic is off, 2026-12-13)

registerSection({
  id: 'fog', title: 'Mlha',
  html: ({ L }) => `
    ${field('s_fogR', 'Vidíš kolem sebe (m)', L.fog?.radius ?? 80, '', 'number')}
    ${field('s_fogT', 'Odkrytá stopa – šířka (m)', L.fog?.trail ?? 40, 'kolik zůstane vidět kolem cesty', 'number')}`,
  collect: () => ({ lab: { fog: clean({ radius: num(v('s_fogR')), trail: num(v('s_fogT')) }) } }),
});

registerSection({
  id: 'beacon', title: 'Maják',
  html: ({ L }) => { const B = L.beacon ?? {}; return `
    <p class="small">Maják se objevuje náhodně (podle herního klíče) na ulici nebo cestě uvnitř hranice hry. Bez hranice do zadané vzdálenosti od náměstí.</p>
    ${field('s_bArea', 'Bez hranice: do vzdálenosti (m)', B.areaRadius ?? 600, 'použije se, jen když je vypnutá Hranice hry', 'number')}
    ${field('s_bCount', 'Počet majáků naráz', B.count ?? 1, '', 'number')}
    ${field('s_bAt', 'Objeví se', B.at ?? 0, AT)}
    ${field('s_bEvery', 'Přesune se každých (min)', B.every ?? 5, 'i desetinné: 0.25 = 15 s (pro testování)', 'number')}
    ${field('s_bRadius', 'Poloměr (m)', B.radius ?? 25, '', 'number')}
    ${field('s_bPoints', 'Body za chycení', B.points ?? 20, '', 'number')}
    ${field('s_bItem', 'Šance na předmět (%)', B.itemChance ?? 50, 'jak často z chyceného majáku padne předmět; stejný klíč = stejné výsledky', 'number')}`; },
  collect: () => ({ lab: { beacon: { ...clean({ areaRadius: num(v('s_bArea')), count: num(v('s_bCount')), at: parseAt(v('s_bAt')), every: num(v('s_bEvery')), radius: num(v('s_bRadius')), points: num(v('s_bPoints')), itemChance: num(v('s_bItem')) }), seed: null } } }),
});

const codeCard = (c = {}) => `<div class="row-card" data-code data-hash="${esc(c.hash)}">
    <input data-k="label" placeholder="Název (např. Světelný signál)" value="${esc(c.label)}">
    <input data-k="code" placeholder="${c.hash ? 'Kód je nastavený – napiš nový pro změnu' : 'Kód (např. SVETLO)'}">
    <input data-k="points" type="number" step="any" placeholder="Body" value="${esc(c.points)}">
    <input data-k="message" placeholder="Zpráva po zadání" value="${esc(c.message)}">
    <span class="small">Místo, které kód odemkne (nepovinné):</span>
    <input data-k="pTitle" placeholder="Název místa" value="${esc(c.place?.title)}">
    <input data-k="pAt" placeholder="Souřadnice: 49.3205, 13.7004 (z QGIS / mapy)" value="${esc(c.place?.at?.join(', '))}">
    <input data-k="pRadius" type="number" step="any" placeholder="Poloměr odemčení (m), výchozí 10" value="${esc(c.place?.radius)}">
    <input data-k="pPoints" type="number" step="any" placeholder="Body za prozkoumání" value="${esc(c.place?.points)}">
    <input data-k="pText" placeholder="Zápis do deníku po prozkoumání" value="${esc(c.place?.text)}">
    <button type="button" class="rm">Odebrat kód</button></div>`;
registerSection({
  id: 'codes', title: 'Kódy',
  html: ({ L }) => `<div id="s_codes">${(L.codes ?? []).map(codeCard).join('')}</div><button type="button" data-add="s_codes">+ Přidat kód</button>`,
  add: { s_codes: codeCard },
  collect: () => ({ lab: { codes: [...document.querySelectorAll('[data-code]')].map((r) => {
    const x = rowValues(r);
    const hash = x.code ? hashCode(x.code) : r.dataset.hash;
    const at = (x.pAt ?? '').split(/[,;\s]+/).filter(Boolean).map(Number);
    const place = at.length === 2 && at.every(Number.isFinite)
      ? clean({ title: x.pTitle, at, radius: num(x.pRadius ?? ''), points: num(x.pPoints ?? ''), text: x.pText }) : undefined;
    return hash ? clean({ hash, label: x.label, points: num(x.points ?? ''), message: x.message, place }) : null;
  }).filter(Boolean) } }),
});

const msgCard = (m = {}) => `<div class="row-card" data-msg>
    <input data-k="at" placeholder="Kdy (5, +5 nebo 21:30)" value="${esc(m.at)}">
    <input data-k="every" type="number" step="any" placeholder="Opakovat každých … min (prázdné = jednou)" value="${esc(m.every)}">
    <input data-k="text" placeholder="Text zprávy" value="${esc(m.text)}">
    <input data-k="image" placeholder="Obrázek (nepovinné): data/img/… nebo https://…" value="${esc(m.image)}">
    <button type="button" class="rm">Odebrat zprávu</button></div>`;
registerSection({
  id: 'messages', title: 'Zprávy od vedoucího',
  html: ({ L }) => `<p class="small">Obrázek: cesta k souboru v aplikaci (např. data/img/ukazka.svg funguje i offline) nebo odkaz na web (jen s internetem).</p>
    <div id="s_msgs">${(L.messages ?? []).map(msgCard).join('')}</div><button type="button" data-add="s_msgs">+ Přidat zprávu</button>`,
  add: { s_msgs: msgCard },
  collect: () => ({ lab: { messages: [...document.querySelectorAll('[data-msg]')].map(rowValues).filter((m) => m.text || m.image)
    .map((m) => clean({ at: parseAt(m.at) ?? 0, every: num(m.every), text: m.text, image: m.image })) } }),
});

function rowValues(r) { return Object.fromEntries([...r.querySelectorAll('[data-k]')].map((i) => [i.dataset.k, i.value.trim()])); }

// Deep merge of collected parts ({lab:{beacon:{…}}} + {lab:{dark:{…}}})
function deepMerge(a, b) {
  for (const [k, x] of Object.entries(b)) {
    a[k] = x && typeof x === 'object' && !Array.isArray(x) && a[k] && typeof a[k] === 'object' ? deepMerge({ ...a[k] }, x) : x;
  }
  return a;
}

export class LabSettings {
  constructor(game, gameData, lab, defaults = {}) {
    this.game = game; this.gameData = gameData; this.lab = lab; this.defaults = defaults;
    document.body.insertAdjacentHTML('beforeend', '<dialog id="labset"></dialog>');
    document.addEventListener('labsettings', (e) => this.open(e.detail));
  }

  ctx() { return { L: this.lab, G: this.gameData, game: this.game, field, select, esc, num, parseAt, clean, AT }; }

  open(id) {
    this.render();
    $('labset').showModal();
    const d = id && document.querySelector(`#labset details[data-sec="${id}"]`);
    if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); }
  }

  render() {
    const c = this.ctx();
    $('labset').innerHTML = `<form id="labsetForm" novalidate>
      <h2>Nastavení</h2>
      <p class="small">Platí jen pro tento telefon. Po uložení se aplikace načte znovu. Časy: ${AT} (před 12:00 = po půlnoci). Mechaniky zapínáš v ⋯ › Mechaniky.</p>
      ${SECTIONS.map((s) => `<details data-sec="${s.id}"><summary>${esc(s.title)}</summary><div class="sec">${s.html(c)}</div></details>`).join('')}
      <details data-sec="share"><summary>Sdílení a výchozí hodnoty</summary><div class="sec">
        <p class="small">Export zkopíruje nastavení – pošli mi ho a udělám z něj výchozí pro všechny telefony.</p>
        <button type="button" id="s_export">Exportovat nastavení</button>
        <button type="button" id="s_reset">Vrátit výchozí</button>
        <textarea id="s_json" hidden readonly></textarea></div></details>
      <div class="actions"><button type="button" id="s_close">Zavřít</button><button class="big">Uložit</button></div>
      </form>`;

    const f = $('labsetForm');
    const adders = Object.assign({}, ...SECTIONS.map((s) => s.add ?? {}));
    f.addEventListener('click', (e) => {
      if (e.target.matches('.rm')) e.target.closest('.row-card').remove();
      const a = e.target.dataset.add;
      if (a && adders[a]) $(a).insertAdjacentHTML('beforeend', adders[a]());
    });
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
      // Only what differs from the defaults is stored (new defaults keep coming through)
      const { gameDefaults, labDefaults } = this.defaults;
      const all = this.collect();
      localStorage.setItem(KEY, JSON.stringify(gameDefaults && labDefaults ? diffOverrides(all, gameDefaults, labDefaults) : all));
      location.reload();
    });
  }

  // Read the form into an overrides object.
  collect() {
    const c = this.ctx();
    // savedWith: which defaults this was saved against (newer default messages get added later)
    return SECTIONS.reduce((acc, s) => deepMerge(acc, s.collect(c) ?? {}), { game: {}, lab: { savedWith: this.lab.defaultsVersion ?? 0 } });
  }
}
