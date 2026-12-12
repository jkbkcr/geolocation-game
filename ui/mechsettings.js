// Settings sections for the mechanics in core/mech/ (Porucha, Zamoření, Deník).
// Same ids as the mechanics, so ⚙ next to each switch opens its section.
import { registerSection } from './labsettings.js';
import { hashCode } from '../core/lab.js';

const $ = (id) => document.getElementById(id);
const zonePicker = (attr, game, chosen = [], esc) => `<div class="zones"><span>Ve kterých zónách (nic = ve všech)</span>${
  game.zones.map((z) => `<label class="cb"><input type="checkbox" ${attr}="${z.id}" ${chosen.includes(z.id) ? 'checked' : ''}> ${esc(z.name)}</label>`).join('')}</div>`;
const picked = (attr) => [...document.querySelectorAll(`[${attr}]`)].filter((c) => c.checked).map((c) => c.getAttribute(attr));

registerSection({
  id: 'outage', title: 'Porucha',
  html: ({ L, game, field, esc, AT }) => { const O = L.outage ?? {}; return `
    <p class="small">Zóna poruchy se losuje podle herního klíče (seedu), takže je na všech telefonech stejná.</p>
    ${field('s_oAt', 'První porucha', O.at ?? 3, AT)}
    ${field('s_oEvery', 'Další porucha každých (min)', O.every ?? 15, 'i desetinné: 0.5 = 30 s (pro testování); prázdné = jen jednou', 'number')}
    ${field('s_oDeadline', 'Na opravu je (min)', O.deadline ?? 5, 'do kdy je potřeba dojít do zóny', 'number')}
    ${field('s_oFix', 'Oprava trvá (s)', O.fixSec ?? 10, 'jak dlouho musí tým v zóně zůstat', 'number')}
    ${field('s_oPenalty', 'Ztráta bodů, když se nestihne', O.penalty ?? 10, '', 'number')}
    ${field('s_oReward', 'Body za opravu', O.reward ?? 0, '0 = jen se vyhne ztrátě', 'number')}
    ${zonePicker('data-ozone', game, O.zones, esc)}`; },
  collect: ({ clean, num, parseAt }) => ({ lab: { outage: { ...clean({ at: parseAt($('s_oAt').value), every: num($('s_oEvery').value), deadline: num($('s_oDeadline').value),
    fixSec: num($('s_oFix').value), penalty: num($('s_oPenalty').value), reward: num($('s_oReward').value) }), zones: picked('data-ozone') } } }),
}, { after: 'beacon' });

registerSection({
  id: 'contamination', title: 'Zamoření',
  html: ({ L, game, field, esc, AT }) => { const C = L.contamination ?? {}; return `
    <p class="small">Zamořené zóny se losují podle herního klíče (seedu). Zamořená zóna nedává body za čas.</p>
    ${field('s_cAt', 'První zamoření', C.at ?? 8, AT)}
    ${field('s_cEvery', 'Nové zamoření každých (min)', C.every ?? 20, 'i desetinné pro testování; prázdné = jen jednou', 'number')}
    ${field('s_cDur', 'Zamoření trvá (min)', C.duration ?? 8, '', 'number')}
    ${field('s_cCount', 'Kolik zón najednou', C.count ?? 1, '', 'number')}
    ${field('s_cPer', 'Ztráta bodů za minutu v zóně', C.perMinute ?? 2, '', 'number')}
    ${zonePicker('data-czone', game, C.zones, esc)}`; },
  collect: ({ clean, num, parseAt }) => ({ lab: { contamination: { ...clean({ at: parseAt($('s_cAt').value), every: num($('s_cEvery').value), duration: num($('s_cDur').value),
    count: num($('s_cCount').value), perMinute: num($('s_cPer').value) }), zones: picked('data-czone') } } }),
}, { after: 'outage' });

registerSection({
  id: 'journal', title: 'Deník (texty indicií)',
  html: ({ L, game, esc }) => `<p class="small">Co se zapíše do deníku po prozkoumání indicie. Prázdné = text z mapy (název indicie).</p>
    ${game.points.filter((p) => !p.unlock).map((p) => `<label class="f"><span>${esc(p.title)}</span><textarea data-jid="${p.id}" rows="2">${esc(L.journal?.[p.id] ?? '')}</textarea></label>`).join('')}`,
  collect: () => ({ lab: { journal: Object.fromEntries([...document.querySelectorAll('[data-jid]')].map((t) => [t.dataset.jid, t.value.trim()]).filter(([, x]) => x)) } }),
}, { after: 'contamination' });

registerSection({
  id: 'paint', title: 'Vybarvování zón',
  html: ({ L, field }) => { const P = L.paint ?? {}; return `
    <p class="small">Kudy tým v zóně projde, tam se zóna vybarví. Zóna je rozdělená na čtverečky.</p>
    ${field('s_pnBrush', 'Vybarví se kolem hráče (m)', P.brush ?? 10, 'poloměr „štětce“ kolem polohy', 'number')}
    ${field('s_pnCell', 'Velikost čtverečku (m)', P.cell ?? 8, 'menší = jemnější vybarvování', 'number')}
    ${field('s_pnPer10', 'Body za každých 10 % zóny', P.per10 ?? 2, '', 'number')}
    ${field('s_pnFull', 'Zóna je vybarvená od (%)', P.full ?? 90, 'celou zónu kvůli GPS skoro nejde projít, proto ne 100', 'number')}
    ${field('s_pnBonus', 'Bonus za vybarvenou zónu', P.bonus ?? 30, '', 'number')}
    ${field('s_pnAcc', 'Nebarvit při GPS horší než (m)', P.maxAccuracy ?? 25, '', 'number')}`; },
  collect: ({ clean, num }) => ({ lab: { paint: clean({ brush: num($('s_pnBrush').value), cell: num($('s_pnCell').value), per10: num($('s_pnPer10').value),
    full: num($('s_pnFull').value), bonus: num($('s_pnBonus').value), maxAccuracy: num($('s_pnAcc').value) }) } }),
}, { after: 'journal' });

const itemCard = (it = {}, esc) => `<div class="row-card" data-item data-id="${esc(it.id)}" data-codes="${esc((it.codes ?? []).join(','))}">
    <input data-k="icon" placeholder="Ikona (emoji)" value="${esc(it.icon)}">
    <input data-k="name" placeholder="Název (např. Meč)" value="${esc(it.name)}">
    <input data-k="code" placeholder="${it.codes?.length ? 'Kód je nastavený – napiš nový pro změnu' : 'Kód (např. MEC)'}">
    <label class="f"><span>Body v zónách × (násobek)</span><input data-k="zoneRate" type="number" step="any" placeholder="1" value="${esc(it.zoneRate)}"></label>
    <input data-k="text" placeholder="Popis" value="${esc(it.text)}">
    <button type="button" class="rm">Odebrat předmět</button></div>`;
const escS = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
registerSection({
  id: 'inventory', title: 'Inventář a předměty',
  html: ({ L }) => `<p class="small">Předmět tým dostane zadáním jeho kódu (diakritika nevadí: MEČ = MEC). „Body v zónách ×2“ = za čas v zóně dvojnásobek.</p>
    <div id="s_items">${(L.items ?? []).map((it) => itemCard(it, escS)).join('')}</div><button type="button" data-add="s_items">+ Přidat předmět</button>`,
  add: { s_items: () => itemCard({}, escS) },
  collect: ({ clean, num }) => ({ lab: { items: [...document.querySelectorAll('[data-item]')].map((r, i) => {
    const x = Object.fromEntries([...r.querySelectorAll('[data-k]')].map((el) => [el.dataset.k, el.value.trim()]));
    const codes = x.code ? [hashCode(x.code)] : (r.dataset.codes ? r.dataset.codes.split(',') : []);
    if (!x.name || !codes.length) return null;
    return clean({ id: r.dataset.id || `item${i + 1}`, icon: x.icon, name: x.name, codes, zoneRate: num(x.zoneRate ?? ''), text: x.text });
  }).filter(Boolean) } }),
}, { after: 'paint' });
