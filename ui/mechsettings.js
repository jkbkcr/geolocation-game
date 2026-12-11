// Settings sections for the mechanics in core/mech/ (Porucha, Zamoření, Deník).
// Same ids as the mechanics, so ⚙ next to each switch opens its section.
import { registerSection } from './labsettings.js';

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
