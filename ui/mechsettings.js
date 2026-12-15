// Settings sections for the mechanics in core/mech/ (Kletba, Les, Deník, předměty…).
// Same ids as the mechanics, so ⚙ next to each switch opens its section.
import { registerSection } from './labsettings.js';
import { forestBits } from '../core/mech/forest.js';

const $ = (id) => document.getElementById(id);
const zonePicker = (attr, game, chosen = [], esc) => `<div class="zones"><span>Ve kterých zónách (nic = ve všech)</span>${
  game.zones.map((z) => `<label class="cb"><input type="checkbox" ${attr}="${z.id}" ${chosen.includes(z.id) ? 'checked' : ''}> ${esc(z.name)}</label>`).join('')}</div>`;
const picked = (attr) => [...document.querySelectorAll(`[${attr}]`)].filter((c) => c.checked).map((c) => c.getAttribute(attr));

registerSection({
  id: 'outage', title: 'Kletba',
  html: ({ L, game, field, esc, AT }) => { const O = L.outage ?? {}; return `
    <p class="small">Zóna kletby se losuje podle herního klíče (seedu), takže je na všech telefonech stejná.</p>
    ${field('s_oAt', 'První kletba', O.at ?? 3, AT)}
    ${field('s_oEvery', 'Další kletba každých (min)', O.every ?? 15, 'i desetinné: 0.5 = 30 s (pro testování); prázdné = jen jednou', 'number')}
    ${field('s_oDeadline', 'Na opravu je (min)', O.deadline ?? 5, 'do kdy je potřeba dojít do zóny', 'number')}
    ${field('s_oFix', 'Oprava trvá (s)', O.fixSec ?? 10, 'jak dlouho musí tým v zóně zůstat', 'number')}
    ${field('s_oPenalty', 'Ztráta bodů, když se nestihne', O.penalty ?? 10, '', 'number')}
    ${field('s_oReward', 'Body za zlomení kletby', O.reward ?? 0, '0 = jen se vyhne ztrátě', 'number')}
    ${zonePicker('data-ozone', game, O.zones, esc)}`; },
  collect: ({ clean, num, parseAt }) => ({ lab: { outage: { ...clean({ at: parseAt($('s_oAt').value), every: num($('s_oEvery').value), deadline: num($('s_oDeadline').value),
    fixSec: num($('s_oFix').value), penalty: num($('s_oPenalty').value), reward: num($('s_oReward').value) }), zones: picked('data-ozone') } } }),
}, { after: 'beacon' });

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
}, { after: 'outage' });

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

// Les: the shape on sliders with a live preview (the forest drawn as it
// changes over a few game minutes), trolls and items only as an overview
// (they are edited together in data/lab.json, not in the app).
const SL = [
  ['radius', 'Poloměr (m)', 40, 200, 5, 100], ['speed', 'Rychlost (m za minutu)', 0, 40, 1, 15],
  ['cell', 'Velikost čtverečku (m)', 4, 16, 1, 8], ['noiseScale', 'Velikost skvrn (m, víc = hladší okraj)', 10, 80, 1, 30],
  ['warp', 'Zkroucení (0 = oblé, víc = rozvětvené)', 0, 2, 0.05, 1.1], ['rough', 'Hrubost okraje (0 = kruh)', 0, 1.5, 0.05, 0.75],
  ['flow', 'Rychlost proměny (za minutu)', 0, 1, 0.05, 0.3], ['smooth', 'Vyhlazení (kroky automatu)', 0, 4, 1, 2],
];
const escS = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
registerSection({
  id: 'forest', title: 'Les a trollové',
  html: ({ L, field, AT }) => { const F = L.forest ?? {}; const M = F.monsters ?? []; const it = (id) => (L.items ?? []).find((x) => x.id === id);
    return `
    <p class="small">Les se toulá po mapě. Posuvníky mění tvar a náhled dole ukazuje, jak se les během hry mění (1 s = 1 herní minuta).</p>
    ${field('s_fAt', 'Les vyroste', F.at ?? 0, AT)}
    ${SL.map(([k, l, a, b, st, d]) => `<label class="f slider"><span>${l}: <b id="s_fv_${k}">${F[k] ?? d}</b></span><input type="range" id="s_f_${k}" min="${a}" max="${b}" step="${st}" value="${F[k] ?? d}"></label>`).join('')}
    <canvas id="s_fPrev" width="260" height="260" class="fprev"></canvas>
    <p class="small" id="s_fPrevT"></p>
    ${field('s_fCount', 'Počet lesů', F.count ?? 1, '', 'number')}
    ${field('s_fLife', 'Troll vydrží (min)', F.lifeMin ?? 5, '', 'number')}
    ${field('s_fKill', 'Dosah boje (m)', F.killRadius ?? 15, 'jak blízko troll musí být, aby začal boj', 'number')}
    ${field('s_fPay', 'Lovecká zbroj: bodů za minutu v Lese', F.payPerMinute ?? 8, '', 'number')}
    <h4>Trollové (jen přehled)</h4>
    <table class="pts"><tbody>${(F.spawn ?? []).map((x) => { const m = M.find((y) => y.level === x.level) ?? {}; const lo = it(m.loot);
      return `<tr><td>${x.at}. min</td><td>${escS(m.icon)} ${escS(m.name)} (${x.level})</td><td>${m.power >= 2 ? 'Runový meč' : 'Meč'}, ${m.killSec} s</td><td class="n">+${m.points} b</td><td>${escS(lo?.icon ?? '')} ${escS(lo?.name ?? '')} ${lo?.sell ? `(${lo.sell} b)` : ''}</td></tr>`; }).join('')}</tbody></table>
    <p class="small">Trolly, předměty a recepty upravujeme spolu u počítače (data/lab.json).</p>`; },
  mount: ({ L }) => {
    const cv = document.getElementById('s_fPrev');
    if (!cv) return;
    const ctx = cv.getContext('2d'), t0 = performance.now();
    const val = () => Object.fromEntries(SL.map(([k]) => [k, Number(document.getElementById(`s_f_${k}`).value)]));
    for (const [k] of SL) document.getElementById(`s_f_${k}`).addEventListener('input', (e) => { document.getElementById(`s_fv_${k}`).textContent = e.target.value; });
    const frame = () => {
      if (!document.getElementById('s_fPrev') || !document.getElementById('labset').open) return;
      const c = { ...(L.forest ?? {}), ...val() }, min = ((performance.now() - t0) / 1000) % 60;
      const span = 2 * 1.6 * Math.max(c.radius, 60) + 40, sc = cv.width / span;
      // the forest walks to the right at its speed (wraps around the preview)
      const walk = ((min * c.speed) % (span * 0.6)) - span * 0.3;
      const G = forestBits(c, 4242, { x: walk, y: 0 }, min * 60000);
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
      document.getElementById('s_fPrevT').textContent = `Náhled: ${Math.floor(min)}. minuta hry · mřížka po 50 m`;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  },
  collect: ({ L, clean, num, parseAt }) => ({ lab: { forest: { ...clean({ at: parseAt($('s_fAt').value), count: num($('s_fCount').value),
    lifeMin: num($('s_fLife').value), killRadius: num($('s_fKill').value), payPerMinute: num($('s_fPay').value),
    ...Object.fromEntries(SL.map(([k]) => [k, Number($(`s_f_${k}`).value)])) }) } } }),
}, { after: 'outage' });

registerSection({
  id: 'inventory', title: 'Předměty a kovárna',
  html: ({ L, field }) => { const name = (id) => { const x = (L.items ?? []).find((i) => i.id === id); return x ? `${escS(x.icon ?? '')} ${escS(x.name)}` : escS(id); };
    const KIND = { base: 'základní', part: 'díl', crafted: 'z kovárny', goods: 'zboží' };
    return `<p class="small">Jen přehled: předměty a recepty upravujeme spolu u počítače (data/lab.json).</p>
    <table class="pts"><tbody>${(L.items ?? []).map((it) => `<tr><td>${escS(it.icon ?? '')} <b>${escS(it.name)}</b><br><small>${KIND[it.kind ?? 'base'] ?? ''}</small></td><td>${escS(it.text ?? '')}</td></tr>`).join('')}</tbody></table>
    <h4>Recepty</h4>
    <table class="pts"><tbody>${(L.forge?.recipes ?? []).map((r) => `<tr><td>${name(r.makes)}</td><td>${r.needs.map(name).join(' + ')}</td><td>${r.start ? 'od začátku' : 'z indicie'}</td></tr>`).join('')}</tbody></table>
    ${field('s_fSec', 'Kování trvá (s)', L.forge?.craftSec ?? 20, 'hráč musí zůstat v kovárně', 'number')}`; },
  collect: ({ num }) => ({ lab: { forge: { craftSec: num($('s_fSec').value) ?? 20 } } }),
}, { after: 'journal' });
