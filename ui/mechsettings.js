// Settings sections for the mechanics in core/mech/ (Kletba, Zamoření, Deník).
// Same ids as the mechanics, so ⚙ next to each switch opens its section.
import { registerSection } from './labsettings.js';
import { hashCode } from '../core/lab.js';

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
  id: 'contamination', title: 'Zamoření (mraky)',
  html: ({ L, field, AT }) => { const C = L.contamination ?? {}; return `
    <p class="small">Mraky se pomalu přesouvají mezi body zón a indicií, trasa podle herního klíče. V mraku se ztrácí body a mrak maže vybarvení.</p>
    ${field('s_cAt', 'Mraky se objeví', C.at ?? 8, AT)}
    ${field('s_cCount', 'Počet mraků', C.count ?? 2, '', 'number')}
    ${field('s_cRad', 'Poloměr mraku (m)', C.radius ?? 55, 'okraj je nepravidelný: 0,6× až 1,35× poloměr', 'number')}
    ${field('s_cIrr', 'Nepravidelnost tvaru', C.irregular ?? 0.3, '0 = kruh, 0,3 = výchozí, 0,6 = hodně rozeklané', 'number')}
    ${field('s_cApart', 'Rozestup tras (m)', C.apart ?? 145, 'trasy mraků se k sobě nepřiblíží víc; menší = mraky chodí blíž k sobě', 'number')}
    ${field('s_cSpeed', 'Rychlost (m za minutu)', C.speed ?? 20, 'chůze je asi 80 m/min', 'number')}
    ${field('s_cCell', 'Velikost čtverečku (m)', C.cell ?? 10, 'jen vzhled', 'number')}
    ${field('s_cPer', 'Ztráta bodů za minutu v mraku', C.perMinute ?? 60, '', 'number')}
    ${field('s_cSuit', 'Ochranný oblek: bodů za minutu v mraku', C.suitPerMinute ?? 8, '', 'number')}`; },
  collect: ({ clean, num, parseAt }) => ({ lab: { contamination: clean({ at: parseAt($('s_cAt').value), count: num($('s_cCount').value), radius: num($('s_cRad').value), irregular: num($('s_cIrr').value), apart: num($('s_cApart').value),
    speed: num($('s_cSpeed').value), cell: num($('s_cCell').value), perMinute: num($('s_cPer').value), suitPerMinute: num($('s_cSuit').value) }) } }),
}, { after: 'outage' });

registerSection({
  id: 'forest', title: 'Les a příšery',
  html: ({ L, field, AT, esc }) => { const F = L.forest ?? {}; return `
    <p class="small">Les se toulá po mapě jako dřív mraky. Příšery se v něm objevují po čase a pohybují se s ním.</p>
    ${field('s_fAt', 'Les vyroste', F.at ?? 5, AT)}
    ${field('s_fCount', 'Počet lesů', F.count ?? 1, '', 'number')}
    ${field('s_fRad', 'Poloměr lesa (m)', F.radius ?? 70, '', 'number')}
    ${field('s_fSpeed', 'Rychlost (m za minutu)', F.speed ?? 10, '', 'number')}
    <p class="small"><b>Tvar lesa</b> (živý les: šum, který se mění s časem, vyhlazený buněčným automatem)</p>
    ${field('s_fCell', 'Velikost čtverečku (m)', F.cell ?? 8, '', 'number')}
    ${field('s_fScale', 'Velikost skvrn šumu (m, víc = hladší okraj)', F.noiseScale ?? 40, '', 'number')}
    ${field('s_fWarp', 'Zkroucení (0 = oblé, 1,5 = hodně rozvětvené)', F.warp ?? 0.8, '', 'number')}
    ${field('s_fRough', 'Hrubost okraje (0 = kruh, 1 = divoký)', F.rough ?? 0.5, '', 'number')}
    ${field('s_fFlow', 'Rychlost proměny (za minutu)', F.flow ?? 0.3, '', 'number')}
    ${field('s_fSmooth', 'Vyhlazení automatem (kroky, 0–4)', F.smooth ?? 2, '', 'number')}
    ${field('s_fSpawn', 'Nová příšera každých (min)', F.spawnEvery ?? 2, '', 'number')}
    ${field('s_fLife', 'Příšera vydrží (min)', F.lifeMin ?? 12, '', 'number')}
    ${field('s_fKill', 'Dosah boje (m)', F.killRadius ?? 15, '', 'number')}
    ${field('s_fHurt', 'Ztráta bodů za minutu u příšery', F.hurtPerMinute ?? 30, '', 'number')}
    ${field('s_fPay', 'Lovecká zbroj: bodů za minutu v Lese', F.payPerMinute ?? 8, '', 'number')}
    ${(F.monsters ?? []).map((m) => `<div class="row-card"><b>${esc(m.icon)} ${esc(m.name)}</b>
      ${field(`s_m_${m.id}_pts`, 'Body', m.points, '', 'number')}${field(`s_m_${m.id}_sec`, 'Zabití trvá (s)', m.killSec, '', 'number')}
      ${field(`s_m_${m.id}_pow`, 'Potřebný meč (1 = Meč, 2 = Runový)', m.power, '', 'number')}${field(`s_m_${m.id}_w`, 'Četnost (váha)', m.weight, '', 'number')}</div>`).join('')}`; },
  collect: ({ L, clean, num, parseAt }) => ({ lab: { forest: { ...(L.forest ?? {}), ...clean({ at: parseAt($('s_fAt').value), count: num($('s_fCount').value), radius: num($('s_fRad').value),
    speed: num($('s_fSpeed').value), spawnEvery: num($('s_fSpawn').value), lifeMin: num($('s_fLife').value), killRadius: num($('s_fKill').value),
    hurtPerMinute: num($('s_fHurt').value), payPerMinute: num($('s_fPay').value),
    cell: num($('s_fCell').value), noiseScale: num($('s_fScale').value), warp: num($('s_fWarp').value), rough: num($('s_fRough').value), flow: num($('s_fFlow').value), smooth: num($('s_fSmooth').value) }),
    monsters: (L.forest?.monsters ?? []).map((m) => ({ ...m, ...clean({ points: num($(`s_m_${m.id}_pts`).value), killSec: num($(`s_m_${m.id}_sec`).value), power: num($(`s_m_${m.id}_pow`).value), weight: num($(`s_m_${m.id}_w`).value) }) })) } } }),
}, { after: 'outage' });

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
}, { after: 'contamination' });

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
  id: 'paint', title: 'Vybarvování zón',
  html: ({ L, field }) => { const P = L.paint ?? {}; return `
    <p class="small">Kudy tým v zóně projde, tam se zóna vybarví. Zóna je rozdělená na čtverečky.</p>
    ${field('s_pnBrush', 'Vybarví se kolem hráče (m)', P.brush ?? 15, 'poloměr „štětce“ kolem polohy', 'number')}
    ${field('s_pnCell', 'Velikost čtverečku (m)', P.cell ?? 8, 'menší = jemnější vybarvování', 'number')}
    ${field('s_pnCell1', 'Body za vybarvený čtvereček', P.perCell ?? 0.5, 'větší zóna = víc bodů (Náměstí má asi 95 čtverečků)', 'number')}
    ${field('s_pnFull', 'Zóna je vybarvená od (%)', P.full ?? 85, 'celou zónu kvůli GPS skoro nejde projít, proto ne 100', 'number')}
    ${field('s_pnBonus', 'Bonus za vybarvenou zónu', P.bonus ?? 10, '', 'number')}
    ${field('s_pnAcc', 'Nebarvit při GPS horší než (m)', P.maxAccuracy ?? 25, '', 'number')}`; },
  collect: ({ clean, num }) => ({ lab: { paint: clean({ brush: num($('s_pnBrush').value), cell: num($('s_pnCell').value), perCell: num($('s_pnCell1').value), per10: 0,
    full: num($('s_pnFull').value), bonus: num($('s_pnBonus').value), maxAccuracy: num($('s_pnAcc').value) }) } }),
}, { after: 'journal' });

const escS = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FX = [['compass', 'šipka k majáku'], ['detector', 'ukáže příští maják'], ['noContamination', 'chrání před zamořením'], ['hintsInFog', 'indicie vidět přes mlhu'], ['tools', 'rychlejší oprava kletby']];
const itemCard = (it = {}) => `<div class="row-card" data-item data-id="${escS(it.id)}">
    <div class="row"><input data-k="icon" placeholder="Ikona" value="${escS(it.icon)}" style="max-width:4.5em"><input data-k="name" placeholder="Název = kód (např. Meč)" value="${escS(it.name)}"></div>
    <select data-k="kind">${[['base', 'Základní (maják, kód)'], ['part', 'Díl (oprava kletby, kód)'], ['crafted', 'Z kovárny (bez kódu)'], ['goods', 'Zboží (mouka, chléb)']].map(([k, l]) => `<option value="${k}" ${(it.kind ?? 'base') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label class="f"><span>Body v zónách × (násobek)</span><input data-k="zoneRate" type="number" step="any" placeholder="1" value="${escS(it.zoneRate)}"></label>
    <div class="zones">${FX.map(([k, l]) => `<label class="cb"><input type="checkbox" data-fx="${k}" ${(k === 'tools' ? it.outageFix : it[k]) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
    <input data-k="text" placeholder="Popis" value="${escS(it.text)}">
    <button type="button" class="rm">Odebrat předmět</button></div>`;
const recipeCard = (r = {}, items = []) => `<div class="row-card" data-recipe>
    <label class="f"><span>Vykove se</span><select data-k="makes">${items.map((it) => `<option value="${escS(it.id)}" ${r.makes === it.id ? 'selected' : ''}>${escS(it.icon ?? '')} ${escS(it.name)}</option>`).join('')}</select></label>
    <input data-k="needs" placeholder="Přísady: názvy oddělené čárkou (např. Filtr, Hadr)" value="${escS((r.needs ?? []).map((id) => items.find((x) => x.id === id)?.name ?? id).join(', '))}">
    <label class="cb"><input type="checkbox" data-start ${r.start ? 'checked' : ''}> Známý od začátku (jinak se naučí v Knihovně)</label>
    <button type="button" class="rm">Odebrat recept</button></div>`;
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

registerSection({
  id: 'inventory', title: 'Inventář, předměty a kovárna',
  html: ({ L, field, game }) => `<p class="small">Kód k získání předmětu je jeho název (diakritika nevadí: MEČ = MEC). Předměty z kovárny kódem získat nejde. Základní předmět padá za chycený maják (se šancí nastavenou u Majáku), díl za zlomenou kletbu (náhodně podle klíče, přednostně ten, který tým ještě nemá).</p>
    <div id="s_items">${(L.items ?? []).map((it) => itemCard(it)).join('')}</div><button type="button" data-add="s_items">+ Přidat předmět</button>
    <h4>Kovárna</h4>
    ${field('s_fSec', 'Kování trvá (s)', L.forge?.craftSec ?? 20, 'tým musí zůstat v kovárně', 'number')}
    <div id="s_recipes">${(L.forge?.recipes ?? []).map((r) => recipeCard(r, L.items ?? [])).join('')}</div><button type="button" data-add="s_recipes">+ Přidat recept</button>
    <p class="small">Nový předmět se v nabídce receptů objeví po uložení.</p>`,
  add: { s_items: () => itemCard({}), s_recipes: () => recipeCard({}, []) },
  collect: ({ clean, num, L }) => {
    const items = [...document.querySelectorAll('#labset [data-item]')].map((r) => {
      const x = Object.fromEntries([...r.querySelectorAll('[data-k]')].map((el) => [el.dataset.k, el.value.trim()]));
      if (!x.name) return null;
      const fx = Object.fromEntries([...r.querySelectorAll('[data-fx]')].map((c) => [c.dataset.fx, c.checked]));
      // Keep effects the form doesn't show (Lucerna, Boty, krystal…) from the saved item
      const old = { ...((L.items ?? []).find((o) => o.id === r.dataset.id) ?? {}) };
      for (const k of ['icon', 'name', 'kind', 'zoneRate', 'text', 'codes', 'compass', 'detector', 'noContamination', 'darkWorks', 'hintsInFog', 'outageFix', 'outageExtraMin']) delete old[k];
      const it = { ...old, ...clean({ id: r.dataset.id || slug(x.name), icon: x.icon, name: x.name, kind: x.kind, zoneRate: num(x.zoneRate ?? ''), text: x.text }) };
      if (x.kind !== 'crafted') it.codes = [hashCode(x.name)];
      for (const k of ['compass', 'detector', 'noContamination', 'hintsInFog']) if (fx[k]) it[k] = true;
      if (fx.tools) { it.outageFix = 0.5; it.outageExtraMin = 2; }
      return it;
    }).filter(Boolean);
    const byName = (n) => items.find((it) => normName(it.name) === normName(n))?.id;
    const recipes = [...document.querySelectorAll('#labset [data-recipe]')].map((r) => {
      const makes = r.querySelector('[data-k="makes"]').value;
      const needs = r.querySelector('[data-k="needs"]').value.split(',').map((n) => n.trim()).filter(Boolean).map(byName).filter(Boolean);
      const start = !!r.querySelector('[data-start]')?.checked;
      return makes && needs.length ? { makes, needs, ...(start ? { start } : {}) } : null;
    }).filter(Boolean);
    return { lab: { items, forge: { ...(L.forge ?? {}), shape: undefined, craftSec: num($('s_fSec').value) ?? 20, recipes } } };
  },
}, { after: 'paint' });
const normName = (n) => String(n).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

registerSection({
  id: 'boundary', title: 'Hranice hry',
  html: ({ L, field }) => `<p class="small">Hranice je polygon z QGIS (hranice.shp). Mimo ni se nespawnují majáky a hráč dostane varování.</p>
    ${field('s_bWarn', 'Varovat až po (m) za hranicí', L.boundary?.warnMargin ?? 5, 'kvůli kolísání GPS', 'number')}`,
  collect: ({ num }) => ({ lab: { boundary: { warnMargin: num($('s_bWarn').value) ?? 5 } } }),
}, { after: 'beacon' });

