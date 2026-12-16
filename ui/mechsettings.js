// Settings sections for the mechanics in core/mech/ (Les, Deník, předměty…).
// Same ids as the mechanics, so ⚙ next to each switch opens its section.
import { registerSection } from './labsettings.js';
import { forestBits, forestLobes } from '../core/mech/forest.js';

const $ = (id) => document.getElementById(id);
const zonePicker = (attr, game, chosen = [], esc) => `<div class="zones"><span>Ve kterých zónách (nic = ve všech)</span>${
  game.zones.map((z) => `<label class="cb"><input type="checkbox" ${attr}="${z.id}" ${chosen.includes(z.id) ? 'checked' : ''}> ${esc(z.name)}</label>`).join('')}</div>`;
const picked = (attr) => [...document.querySelectorAll(`[${attr}]`)].filter((c) => c.checked).map((c) => c.getAttribute(attr));

registerSection({
  id: 'quests', title: 'Výpravy',
  html: ({ L, field }) => { const Q = L.quests ?? {}; return `
    <p class="small">V daných minutách se na mapě objeví místo (náhodně kdekoli v území). Když ho stihneš, přijde další. Když ne, řetěz končí.</p>
    <label class="f"><span>Minuty hry (oddělené čárkou)</span><input id="s_qAt" value="${(Q.at ?? [30, 40, 50]).join(', ')}"></label>
    <label class="f"><span>Body za každou (oddělené čárkou)</span><input id="s_qPts" value="${(Q.points ?? [20, 30, 40]).join(', ')}"></label>
    ${field('s_qWin', 'Čas na dojití (min)', Q.windowMin ?? 4, '', 'number')}
    ${field('s_qRad', 'Poloměr místa (m)', Q.radius ?? 15, '', 'number')}`; },
  collect: ({ clean, num }) => { const list = (id) => $(id).value.split(/[,;\s]+/).filter(Boolean).map(Number).filter(Number.isFinite);
    return { lab: { quests: clean({ at: list('s_qAt'), points: list('s_qPts'), windowMin: num($('s_qWin').value), radius: num($('s_qRad').value) }) } }; },
}, { after: 'beacon' });

registerSection({
  id: 'events', title: 'Náhodná událost',
  html: ({ L, field, esc }) => { const E = L.events ?? {}; return `
    <p class="small">Jedna událost za hru, losuje se podle herního klíče a hráč ji vidí od začátku. Odškrtni ty, které se losovat nemají.</p>
    <label class="f"><span>Začne mezi minutami (od, do)</span><input id="s_eStart" value="${(E.startMin ?? [15, 40]).join(', ')}"></label>
    ${(E.types ?? []).map((t) => `<div class="row-card"><label class="cb"><input type="checkbox" data-ev="${t.id}" ${t.on === false ? '' : 'checked'}> ${esc(t.icon ?? '')} <b>${esc(t.name)}</b></label>
      <span class="small">${esc(t.text)}</span>
      ${t.durationMin != null ? field(`s_ev_${t.id}`, 'Trvá (min)', t.durationMin, '', 'number') : ''}</div>`).join('')}`; },
  collect: ({ L, num }) => ({ lab: { events: { ...(L.events ?? {}), startMin: $('s_eStart').value.split(/[,;\s]+/).filter(Boolean).map(Number).filter(Number.isFinite),
    types: (L.events?.types ?? []).map((t) => ({ ...t, on: !!document.querySelector(`[data-ev="${t.id}"]`)?.checked, ...($(`s_ev_${t.id}`) ? { durationMin: num($(`s_ev_${t.id}`).value) ?? t.durationMin } : {}) })) } } }),
}, { after: 'quests' });

registerSection({
  id: 'journal', title: 'Deník (texty indicií)',
  html: ({ L, game, esc }) => `<p class="small">Co se zapíše do deníku po prozkoumání indicie. Prázdné = text z mapy (název indicie).</p>
    ${game.points.filter((p) => !p.zoneClue).map((p) => `<label class="f"><span>${esc(p.title)}</span><textarea data-jid="${p.id}" rows="2">${esc(L.journal?.[p.id] ?? '')}</textarea></label>`).join('')}`,
  collect: () => ({ lab: { journal: Object.fromEntries([...document.querySelectorAll('[data-jid]')].map((t) => [t.dataset.jid, t.value.trim()]).filter(([, x]) => x)) } }),
}, { after: 'events' });


registerSection({
  id: 'boundary', title: 'Hranice hry',
  html: ({ L, field }) => `<p class="small">Hranice je polygon z QGIS (hranice.shp). Mimo ni se nespawnují majáky a hráč dostane varování.</p>
    ${field('s_bWarn', 'Varovat až po (m) za hranicí', L.boundary?.warnMargin ?? 5, 'kvůli kolísání GPS', 'number')}`,
  collect: ({ num }) => ({ lab: { boundary: { warnMargin: num($('s_bWarn').value) ?? 5 } } }),
}, { after: 'beacon' });

// Les: the shape on sliders with a live preview, trolls and items only as an
// overview (they are edited together in data/lab.json, not in the app).
const SL = [
  ['radius', 'Jádro: poloměr (m)', 40, 200, 5, 85], ['arms', 'Počet výběžků', 0, 8, 1, 4],
  ['armLen', 'Délka výběžků (m)', 0, 300, 10, 150], ['armRadius', 'Šířka výběžků (poloměr, m)', 15, 100, 5, 45],
  ['noiseScale', 'Velikost skvrn (m, víc = hladší okraj)', 10, 80, 1, 30],
  ['warp', 'Zkroucení (0 = oblé, víc = rozvětvené)', 0, 2, 0.05, 1], ['rough', 'Hrubost okraje (0 = kruh)', 0, 1.5, 0.05, 0.6],
  ['smooth', 'Vyhlazení (kroky automatu)', 0, 4, 1, 2], ['trollSpeed', 'Rychlost trollů (m/s, chůze ≈ 1,3)', 0.5, 5, 0.1, 2.6],
];
const escS = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
registerSection({
  id: 'forest', title: 'Les a trollové',
  html: ({ L, field }) => { const F = L.forest ?? {}; const M = F.monsters ?? []; const it = (id) => (L.items ?? []).find((x) => x.id === id);
    return `
    <p class="small">Les stojí celou hru na jednom místě (podle herního klíče). Posuvníky mění tvar; náhled dole ukazuje pár různých klíčů po sobě.</p>
    ${SL.map(([k, l, a, b, st, d]) => `<label class="f slider"><span>${l}: <b id="s_fv_${k}">${F[k] ?? d}</b></span><input type="range" id="s_f_${k}" min="${a}" max="${b}" step="${st}" value="${F[k] ?? d}"></label>`).join('')}
    <canvas id="s_fPrev" width="260" height="260" class="fprev"></canvas>
    <p class="small" id="s_fPrevT"></p>
    ${field('s_fKill', 'Boj začne do (m)', F.killRadius ?? 10, 'jak blízko troll musí být', 'number')}
    ${field('s_fHear', 'Kroky uslyšíš do (m)', F.hearRadius ?? 40, 'telefon zavibruje', 'number')}
    ${field('s_fHeart', 'Srdce lesa: body', F.heart?.points ?? 100, '', 'number')}
    <h4>Trollové (jen přehled)</h4>
    <table class="pts"><tbody>${(F.spawn ?? []).map((x) => { const m = M.find((y) => y.level === x.level) ?? {}; const lo = it(m.loot);
      return `<tr><td>${x.at}. min</td><td>${escS(m.icon)} ${escS(m.name)} (${x.level})</td><td>${escS(lo?.icon ?? '')} ${escS(lo?.name ?? '')} ${lo?.sell ? `(${lo.sell} b)` : ''}</td></tr>`; }).join('')}</tbody></table>
    <p class="small">Trolly, předměty a recepty upravujeme spolu u počítače (data/lab.json).</p>`; },
  mount: ({ L }) => {
    const cv = document.getElementById('s_fPrev');
    if (!cv) return;
    const ctx = cv.getContext('2d'), t0 = performance.now();
    const val = () => Object.fromEntries(SL.map(([k]) => [k, Number(document.getElementById(`s_f_${k}`).value)]));
    for (const [k] of SL) document.getElementById(`s_f_${k}`).addEventListener('input', (e) => { document.getElementById(`s_fv_${k}`).textContent = e.target.value; });
    let lastKey = '', G = null;
    const frame = () => {
      if (!document.getElementById('s_fPrev') || !document.getElementById('labset').open) return;
      const c = { ...(L.forest ?? {}), ...val(), _safe: null, _keep: null, _bound: null }, seed = 1000 + Math.floor((performance.now() - t0) / 3000) % 5;
      const key = JSON.stringify([c, seed]);
      if (key !== lastKey) { lastKey = key; G = forestBits(c, seed, forestLobes(c, seed, { x: 0, y: 0 })); }
      const span = 700, sc = cv.width / span;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.strokeStyle = '#222'; ctx.beginPath();
      for (let g = -span; g <= span; g += 50) { const p = cv.width / 2 + g * sc; ctx.moveTo(p, 0); ctx.lineTo(p, cv.height); ctx.moveTo(0, p); ctx.lineTo(cv.width, p); }
      ctx.stroke();
      const w = G.cell * sc + 0.5;
      for (let j = 0; j < G.rows; j++) for (let i = 0; i < G.cols; i++) {
        if (!G.bits[j * G.cols + i]) continue;
        const edge = !G.bits[j * G.cols + i - 1] || !G.bits[j * G.cols + i + 1] || !G.bits[(j - 1) * G.cols + i] || !G.bits[(j + 1) * G.cols + i];
        ctx.fillStyle = edge ? '#1d5226' : '#123a1c';
        ctx.fillRect(cv.width / 2 + (G.x0 + i) * G.cell * sc, cv.height / 2 - (G.y0 + j + 1) * G.cell * sc, w, w);
      }
      document.getElementById('s_fPrevT').textContent = `Náhled: klíč ${seed - 999} z 5 · mřížka po 50 m · plocha ${Math.round(G.bits.filter(Boolean).length * G.cell * G.cell / 1000)} tis. m²`;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  },
  collect: ({ L, clean, num }) => ({ lab: { forest: { ...clean({ killRadius: num($('s_fKill').value), hearRadius: num($('s_fHear').value),
    ...Object.fromEntries(SL.map(([k]) => [k, Number($(`s_f_${k}`).value)])) }), heart: { ...(L.forest?.heart ?? {}), ...clean({ points: num($('s_fHeart').value) }) } } } }),
}, { after: 'beacon' });

registerSection({
  id: 'inventory', title: 'Suroviny, předměty a výroba',
  html: ({ L, field }) => { const name = (id) => { const x = (L.items ?? []).find((i) => i.id === id); return x ? `${escS(x.icon ?? '')} ${escS(x.name)}` : escS(id); };
    const KIND = { base: 'surovina', crafted: 'vyrobený', goods: 'zboží' };
    const zn = (id) => { const z = (L.zoneTypes?.types ?? []).find((t) => t.id === id); return z ? `${escS(z.icon ?? '')} ${escS(z.name)}` : '⚒ Kovárna'; };
    return `<p class="small">Jen přehled: předměty a recepty upravujeme spolu u počítače (data/lab.json).</p>
    <table class="pts"><tbody>${(L.items ?? []).map((it) => `<tr><td>${escS(it.icon ?? '')} <b>${escS(it.name)}</b><br><small>${KIND[it.kind ?? 'base'] ?? ''}${it.forest ? ', jen z lesa' : ''}</small></td><td>${escS(it.text ?? '')}</td></tr>`).join('')}</tbody></table>
    <h4>Recepty</h4>
    <table class="pts"><tbody>${(L.forge?.recipes ?? []).map((r) => `<tr><td>${name(r.makes)}</td><td>${r.needs.map(name).join(' + ')}</td><td>${zn(r.zone)}</td></tr>`).join('')}</tbody></table>
    ${field('s_fSec', 'Výroba trvá (s)', L.forge?.craftSec ?? 20, 'hráč musí zůstat v zóně', 'number')}`; },
  collect: ({ num }) => ({ lab: { forge: { craftSec: num($('s_fSec').value) ?? 20 } } }),
}, { after: 'journal' });
