// UI for the lab mechanics in core/mech/: the Deník (journal) dialog with
// notes, yellow screen edge + vibration in contamination, vibration on a new
// outage. Reads view.lab.mech (see core/mech/index.js).
import { journalText } from '../core/mech/journal.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clock = (t) => new Date(t).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

export const MECH_LABELS = {
  outage: 'Porucha', contamination: 'Zamoření', journal: 'Deník (indicie jako zápisy)',
  paint: 'Vybarvování zón', inventory: 'Inventář, předměty a kovárna', boundary: 'Hranice hry', zonetypes: 'Zvláštní zóny (Kovárna, Knihovna, Rozvodna, Tržiště, Pekárna, Kaple)',
  quests: 'Výpravy (30., 40., 50. minuta)', events: 'Náhodná událost', zoneclues: 'Část zón jen jako indicie',
};
export const MECH_HELP = {
  outage: 'V některé zóně vypukne porucha (⚠ červeně na mapě). Dojdi do ní do vypršení času a chvíli v ní zůstaň, tím ji opravíš. Když to nestihneš, přijdeš o body.',
  contamination: 'Od 8. minuty se po mapě pomalu posouvají mraky zamoření (☢ žlutozelené čtverečky). Dokud stojíš v mraku, ztrácíš body každou minutu a obrazovka bliká žlutě. Mrak taky maže vybarvené čtverečky zón (když je vybarvíš znovu, body se vrátí). Plynová maska tě ochrání před ztrátou, s Ochranným oblekem v mraku body naopak získáváš. V Kaplí ti mrak neublíží.',
  zoneclues: 'Každou hru se 9 obyčejných zón vynechá: na mapě nejsou a v jejich bodě může být indicie. Z indicií (místa + vynechané zóny) se pak použije jen 15. Proto hra pokaždé vypadá jinak. Rozložení uvidíš před začátkem a tlačítkem 🎲 si můžeš vylosovat jiné.',
  quests: 'Ve 30. minutě se na mapě objeví místo výpravy 🧭. Máš 4 minuty, abys tam došel. Když to stihneš, ve 40. minutě přijde další a v 50. třetí, každá za víc bodů. Když jednu nestihneš, výpravy končí.',
  events: 'Každá hra má jednu náhodnou událost, kterou vidíš už na začátku (v Přehledu a v pruhu nad mapou, když se blíží): výpadek mapy, zavřené brány, sucho, rozbitý batoh nebo hon na čas.',
  journal: 'Každá prozkoumaná indicie nebo místo se zapíše do Deníku (tlačítko Deník dole). Můžeš si tam psát i vlastní poznámky.',
  paint: 'Na začátku jsou všechny zóny nevybarvené. Vybarvovat můžeš, jen když máš 🖌️ Štětec (nebo Barevný válec): kudy s ním v zóně projdeš, tam se vybarví. Za každý vybarvený kousek dostaneš body (velké zóny dají víc) a za skoro celou vybarvenou zónu bonus. Kolik procent máš, ukazuje 🎨 pod názvem zóny.',
  inventory: 'Předměty najdeš pod tlačítkem Inventář dole. Získáš je za chycený maják, za prozkoumanou indicii (s 50% šancí) a za opravenou poruchu. Do batohu se vejde 5 věcí. V Kovárně (⚒ na mapě) z nich vykuješ silnější předměty; Plynovou masku a Svítilnu umíš hned, další recepty se naučíš v Knihovně. Svítilna a Rádio běží na baterii (20 min): nabít ji jde jen v Rozvodně (⚡), z prázdné na plnou za 3 min. Za opravenou poruchu si vybereš díl nebo Baterii – hned na místě, odchodem ze zóny propadne.',
  zonetypes: 'Šest zón dostane na začátku hry zvláštní typ (barevné, s ikonou), rozmístěné po celé mapě a pokaždé jinde: ⚒ Kovárna – z předmětů tu vykováš silnější (vidíš jen recepty, které znáš). 📚 Knihovna – při každé návštěvě se nauč jeden recept, po odchodu 5 min čekání. ⚡ Rozvodna – jednou za hru tu tlačítkem opravíš poruchu na dálku; nabíjí předměty s baterií. 🏪 Tržiště – vyměň 2 základní předměty za 1, kup mouku, prodej chléb (čím dál je Pekárna, tím víc bodů). 🍞 Pekárna – z mouky upečeš chléb. 🕯 Kaple – bezpečí a skrýš na 1 předmět.',
  boundary: 'Červená přerušovaná čára je hranice hry. Když ji překročíš, obrazovka tě upozorní a dokud se nevrátíš, nezískáváš body za zóny, maják ani vybarvování. Majáky se objevují jen uvnitř.',
};

export class MechUI {
  constructor(game, send) {
    this.game = game; this.send = send;
    document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="ui/mech.css">');
    document.body.insertAdjacentHTML('beforeend', `
      <dialog id="journal"><h2>Deník</h2><ol id="journalList"></ol>
        <form id="noteForm"><textarea id="noteIn" placeholder="Vlastní poznámka…"></textarea><button>Přidat poznámku</button></form>
        <button data-close>Zavřít</button></dialog>`);
    $('journal').querySelector('[data-close]').addEventListener('click', () => $('journal').close());
    $('noteForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $('noteIn').value.trim();
      if (!text) return;
      send({ type: 'lab:note', text }); $('noteIn').value = '';
    });
    $('journalList').addEventListener('click', (e) => {
      const b = e.target.closest('.del');
      if (!b) return;
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Opravdu?'; return; }
      send({ type: 'lab:noteDelete', noteT: Number(b.dataset.t) });
    });
    // Inventory: a strip of item slots over the buttons (always visible while
    // the inventory is on), tap = the inventory dialog with the forge.
    $('menuBtn').insertAdjacentHTML('beforebegin', '<button id="invBtn" hidden>Inventář<span id="invCount" hidden></span></button>');
    document.body.insertAdjacentHTML('beforeend', `<dialog id="inventory"><h2>Inventář</h2><div id="invList"></div>
      <div id="partWrap" hidden><h3>🔧 Díl za opravu</h3><div id="partBox"></div></div>
      <div id="powerWrap" hidden><h3>⚡ Rozvodna</h3><div id="powerBox"></div></div>
      <div id="chapelWrap" hidden><h3>🕯 Kaple – skrýš</h3><div id="chapelBox"></div></div>
      <div id="bakeWrap" hidden><h3>🍞 Pekárna</h3><div id="bakeBox"></div></div>
      <div id="libWrap" hidden><h3>📚 Knihovna</h3><div id="libBox"></div></div>
      <div id="marketWrap" hidden><h3>🏪 Tržiště</h3><div id="marketBox"></div></div>
      <div id="forgeWrap" hidden><h3>⚒ Kovárna</h3><div id="forgeBox"></div></div>
      <h3>📖 Všechny základní předměty a díly</h3><div id="allBox"></div>
      <h3>🛠 Přidat předmět (test / organizátor)</h3><div class="row"><select id="giveSel"></select><button id="giveGo">Přidat</button></div>
      <button data-close>Zavřít</button></dialog>`);
    $('giveSel').innerHTML = (game.lab?.items ?? []).map((it) => `<option value="${esc(it.id)}">${esc(it.icon ?? '')} ${esc(it.name)}</option>`).join('');
    $('giveGo').addEventListener('click', () => send({ type: 'lab:give', id: $('giveSel').value }));
    $('powerBox').addEventListener('click', (e) => { if (e.target.closest('#remoteGo')) send({ type: 'lab:remoteFix' }); });
    $('chapelBox').addEventListener('click', (e) => {
      const b = e.target.closest('[data-bank]');
      if (b) send({ type: 'lab:bank', index: b.dataset.bank === 'out' ? null : Number(b.dataset.bank) });
    });
    $('libBox').addEventListener('click', (e) => { const b = e.target.closest('[data-learn]'); if (b) send({ type: 'lab:learn', recipe: Number(b.dataset.learn) }); });
    $('marketBox').addEventListener('change', () => this.marketReady());
    $('partBox').addEventListener('click', (e) => { const b = e.target.closest('[data-part]'); if (b) send({ type: 'lab:pickPart', id: b.dataset.part }); });
    $('bakeBox').addEventListener('click', (e) => { if (e.target.closest('#bakeGo')) send({ type: 'lab:bake' }); });
    $('marketBox').addEventListener('click', (e) => {
      if (e.target.closest('#buyFlour')) { const c = $('marketBox').querySelector('[data-give]:checked'); if (c) send({ type: 'lab:buy', give: Number(c.dataset.give) }); return; }
      if (e.target.closest('#sellBread')) { send({ type: 'lab:sell' }); return; }
      if (!e.target.closest('#tradeGo')) return;
      const give = [...$('marketBox').querySelectorAll('[data-give]:checked')].map((c) => Number(c.dataset.give));
      send({ type: 'lab:trade', give, get: $('tradeGet').value });
    });
    $('invBtn').addEventListener('click', () => { $('inventory').showModal(); this.placeZonePanel(); });
    $('inventory').addEventListener('close', () => this.placeZonePanel());
    $('forgeBox').addEventListener('click', (e) => { const b = e.target.closest('[data-recipe]'); if (b) send({ type: 'lab:craft', recipe: Number(b.dataset.recipe) }); });
    // Item buttons: new battery, throw away (two taps)
    $('invList').addEventListener('click', (e) => {
      const d = e.target.closest('[data-drop]');
      if (!d) return;
      if (!d.dataset.armed) { d.dataset.armed = '1'; d.textContent = 'Opravdu?'; return; }
      send({ type: 'lab:drop', index: Number(d.dataset.drop) });
    });
    $('inventory').querySelector('[data-close]').addEventListener('click', () => $('inventory').close());
    // The Indicie button becomes Deník while the journal is on.
    $('cluesBtn').addEventListener('click', (e) => {
      if (!this.journalOn) return;
      e.stopImmediatePropagation(); $('clues').close?.();
      $('journal').showModal();
    }, true);
  }

  update(state, view) {
    const M = view.lab?.mech;
    if (!M) return;
    this.journalOn = !!M.journal;
    $('cluesBtn').textContent = M.journal ? 'Deník' : 'Indicie';
    const running = view.lab.status === 'running';

    // Warning texts are shown by ui/lab.js in the bar over the map
    // (view.lab.alerts); here only the yellow screen edge and vibration.
    const C = running && M.contamination, O = running && M.outage;
    document.body.classList.toggle('contaminated', !!C?.inside);
    if (O?.active && this.lastOutage !== O.id) { this.lastOutage = O.id; navigator.vibrate?.([400, 150, 400, 150, 400]); }
    if (C?.inside && Date.now() - (this.lastBuzz ?? 0) > 15000) { this.lastBuzz = Date.now(); navigator.vibrate?.([100, 60, 100, 60, 100, 60, 100]); }

    // Inventory: only what you have; the forge part only inside the forge
    $('invBtn').hidden = !M.inventory;
    if (M.inventory) {
      const I = M.inventory;
      const n = I.items.length, F = I.forge;
      $('invCount').hidden = !n; $('invCount').textContent = n;
      const full = I.max != null && n >= I.max;
      const html = (I.max != null ? `<p class="small bag ${full ? 'full' : ''}">🎒 Batoh: ${n} / ${I.max}${full ? ' – plný, další předmět propadne. Něco vyhoď nebo vykuj.' : ''}</p>` : '')
        + (n
        ? `<div class="inv">${I.items.map((it) => `<div class="item ${it.works ? '' : 'dead'}"><span class="ic">${esc(it.icon ?? '◆')}</span><b>${esc(it.name)}</b><small>${esc(it.text ?? '')}</small>`
          + (it.battery ? `<small class="bat">${it.works ? `🔋 ${it.chargeMin} min` : '🪫 vybitá'}</small>` : '')
          + `<button class="drop" data-drop="${it.i}">Vyhodit</button></div>`).join('')}</div>`
        : '<p>Zatím nemáš žádný předmět. Získáš je za chycený maják, za prozkoumanou indicii (s 50% šancí) a za opravenou poruchu.</p>')
        + (I.zoneRate !== 1 ? `<p class="rate">Za první návštěvu nové zóny teď dostaneš body <b>×${esc(+I.zoneRate.toFixed(2))}</b>.</p>` : '');
      if ($('invList').dataset.html !== html) { $('invList').innerHTML = html; $('invList').dataset.html = html; }

      const ah = ['base', 'part'].map((k) => I.all.filter((it) => (it.kind ?? 'base') === k).map((it) => `<li><span class="ic">${esc(it.icon ?? '◆')}</span><b>${esc(it.name)}</b>${it.count ? ` <span class="have">máš ${it.count}×</span>` : ''}<br><small>${esc(it.text ?? '')}${k === 'part' ? ' Díl dostaneš za opravenou poruchu.' : ''}</small></li>`).join('')).join('');
      const allHtml = `<ul class="allItems">${ah}</ul><p class="small">Základní předměty padají z majáku a z prozkoumaných indicií (s 50% šancí). Vykované předměty a jejich recepty uvidíš v Kovárně.</p>`;
      if ($('allBox').dataset.html !== allHtml) { $('allBox').innerHTML = allHtml; $('allBox').dataset.html = allHtml; }
      // Zone types: Knihovna (learn a recipe), Tržiště (swap base items)
      const Z = M.zoneTypes, inLib = !!Z?.library.inside, mk = Z?.market;
      const bk = Z?.bakery;
      $('invBtn').classList.toggle('forge', !!F?.inside || inLib || !!mk || !!bk?.inside || (M.partsToPick ?? 0) > 0 || !!Z?.chapel?.inside || !!Z?.here?.some((h) => h.id === 'power'));
      // Díl za opravu: pick one of the parts
      $('partWrap').hidden = !(M.partsToPick > 0);
      // Rozbitý batoh: open the Inventář once so the player throws things away
      const bag = M.event?.bag;
      if (bag && bag.have > bag.slots && !this.bagShown && !$('inventory').open) { this.bagShown = true; $('inventory').showModal(); }
      if (!bag) this.bagShown = false;
      const ph = M.partsToPick > 0 ? `<p class="small">Za opravenou poruchu si vyber jeden díl${M.partsToPick > 1 ? ` (${M.partsToPick}×)` : ''} <b>hned</b> – když odejdeš ze zóny, díl propadne.</p>`
        + I.all.filter((it) => it.kind === 'part' || it.id === 'battery').map((it) => `<button data-part="${esc(it.id)}">${esc(it.icon ?? '')} ${esc(it.name)}</button>`).join('') : '';
      if ($('partBox').dataset.html !== ph) { $('partBox').innerHTML = ph; $('partBox').dataset.html = ph; }
      // Rozvodna: the one remote repair, when the player chooses
      const O2 = M.outage, inPower = !!Z?.here?.some((h) => h.id === 'power');
      $('powerWrap').hidden = !inPower;
      const pw = !inPower ? '' : Z.power.used ? '<p class="small">Opravu na dálku už jsi v téhle hře využil.</p>'
        : O2?.remote ? `<p class="small">Opravuješ poruchu v zóně ${esc(O2.zoneName)} na dálku: ${Math.round((O2.progress ?? 0) * 100)} % – zůstaň v Rozvodně.</p>`
        : O2?.canRemote ? `<p class="small">Porucha v zóně ${esc(O2.zoneName)}. Můžeš ji opravit odsud – ale jen jednou za hru.</p><button id="remoteGo">⚡ Opravit poruchu na dálku</button>`
        : '<p class="small">Teď není co opravovat. Opravu na dálku můžeš použít jednou za hru, až bude porucha.</p>';
      if ($('powerBox').dataset.html !== pw) { $('powerBox').innerHTML = pw; $('powerBox').dataset.html = pw; }
      // Kaple: hide one item
      const ch = Z?.chapel;
      $('chapelWrap').hidden = !ch?.inside;
      const chh = !ch?.inside ? '' : ch.bank
        ? `<p class="small">Ve skrýši je ${esc(ch.bank.icon ?? '')} <b>${esc(ch.bank.name)}</b>.</p><button data-bank="out" ${full ? 'disabled' : ''}>Vzít si ho zpět${full ? ' (batoh je plný)' : ''}</button>`
        : `<p class="small">Skrýš je prázdná. Ulož sem 1 předmět – nezabírá místo v batohu a vyzvedneš si ho v kterékoli Kapli.</p>${I.items.map((it) => `<button data-bank="${it.i}">${esc(it.icon ?? '')} ${esc(it.name)}</button>`).join('') || '<p>Nemáš co uložit.</p>'}`;
      if ($('chapelBox').dataset.html !== chh) { $('chapelBox').innerHTML = chh; $('chapelBox').dataset.html = chh; }
      // Pekárna: bake flour into bread
      $('bakeWrap').hidden = !bk;
      const flour = I.items.filter((it) => it.id === 'flour').length;
      const bh = !bk ? '' : bk.progress != null
        ? `<div class="crafting">🍞 Peču chléb… <div class="bar"><i style="width:${Math.round(bk.progress * 100)}%"></i></div></div>${bk.inside ? '' : '<p class="small">Vrať se do Pekárny, ať chléb dopeče.</p>'}`
        : `<p class="small">Z 🌾 mouky upečeš 🍞 chléb za ${bk.bakeSec} s (zůstaň v Pekárně). Mouku koupíš na Tržišti. Chléb se tam teď prodává za <b>${Z.breadPrice} b</b>.</p><button id="bakeGo" ${flour && bk.inside ? '' : 'disabled'}>Upéct chléb${flour ? '' : ' (nemáš mouku)'}</button>`;
      if ($('bakeBox').dataset.html !== bh) { $('bakeBox').innerHTML = bh; $('bakeBox').dataset.html = bh; }
      $('libWrap').hidden = !inLib;
      const unknown = (F?.recipes ?? []).filter((r) => !r.known);
      const lh = !inLib ? '' : `<p class="small">${Z.library.canLearn ? 'Vyber si jeden recept, který se naučíš. Další až po odchodu a ' + (this.game.lab.zoneTypes?.libraryCooldownMin ?? 5) + ' min čekání.'
          : Z.library.learned ? 'Při téhle návštěvě už ses jeden recept naučil.' : `Další recept se můžeš naučit za ${Math.ceil(Z.library.readyInMs / 1000)} s.`}</p>`
        + (unknown.length ? unknown.map((r) => `<div class="recipe"><span>${esc(r.makes?.icon ?? '')} <b>${esc(r.makes?.name ?? '?')}</b> = ${r.needs.map((x) => `${esc(x.icon ?? '')} ${esc(x.name)}`).join(' + ')}</span>
            <button data-learn="${r.i}" ${Z.library.canLearn ? '' : 'disabled'}>Naučit se</button></div>`).join('') : '<p>Znáš už všechny recepty.</p>');
      if ($('libBox').dataset.html !== lh) { $('libBox').innerHTML = lh; $('libBox').dataset.html = lh; }
      $('marketWrap').hidden = !mk;
      const baseOwned = I.items.filter((it) => ['base', 'part'].includes(it.kind ?? 'base'));
      const bread = I.items.filter((it) => it.id === 'bread').length;
      const mh = !mk ? '' : mk.drought ? `<p class="small">🌵 Sucho: Tržiště teď neprodává mouku a nevyměňuje. Chléb vykoupí za dvojnásobek.</p><button id="sellBread" ${bread ? '' : 'disabled'}>Prodat 🍞 chléb (+${mk.breadPrice} b)</button>` : `<p class="small">Zaškrtni 1 předmět = koupíš za něj 🌾 mouku. Zaškrtni ${mk.give} základní předměty = vyměníš je za předmět, který vybereš dole.</p>
        ${baseOwned.length ? baseOwned.map((it) => `<label class="cb"><input type="checkbox" data-give="${it.i}" data-kind="${esc(it.kind ?? 'base')}"> ${esc(it.icon ?? '')} ${esc(it.name)}${it.kind === 'part' ? ' <span class="dim">(díl – jen na mouku)</span>' : ''}</label>`).join('') : '<p>Nemáš nic na výměnu.</p>'}
        <label class="f"><span>Chci</span><select id="tradeGet">${I.all.filter((it) => (it.kind ?? 'base') === 'base').map((it) => `<option value="${esc(it.id)}">${esc(it.icon ?? '')} ${esc(it.name)}</option>`).join('')}</select></label>
        <button id="tradeGo" disabled>Vyměnit ${mk.give} → 1</button>
        <div class="row"><button id="buyFlour" disabled>Koupit 🌾 mouku za 1 předmět</button>
        <button id="sellBread" ${bread ? '' : 'disabled'}>Prodat 🍞 chléb (+${mk.breadPrice} b)</button></div>
        ${mk.dist ? `<p class="small">Pekárna je ${mk.dist} m daleko – čím dál, tím víc bodů za chléb.</p>` : ''}<div></div>`;
      if ($('marketBox').dataset.html !== mh) { $('marketBox').innerHTML = mh; $('marketBox').dataset.html = mh; this.marketNeed = mk?.give; this.marketReady(); }

      const showForge = !!F && (F.inside || !!F.crafting);
      $('forgeWrap').hidden = !showForge;
      const fh = !showForge ? ''
        : `<p class="small">${F.inside ? `Jsi v kovárně. Vyber, co chceš vykovat (trvá ${F.craftSec} s, musíš zůstat uvnitř).` : 'Vrať se do kovárny, ať můžeš kování dokončit.'}</p>
          ${F.crafting ? `<div class="crafting">⚒ Kuješ ${esc(F.crafting.makes?.icon ?? '')} ${esc(F.crafting.makes?.name ?? '')}… <div class="bar"><i style="width:${Math.round(F.crafting.progress * 100)}%"></i></div></div>` : ''}
          ${F.recipes.filter((r) => r.known).map((r) => `<div class="recipe ${r.ready ? 'ready' : ''}"><span>${esc(r.makes?.icon ?? '')} <b>${esc(r.makes?.name ?? '?')}</b> = ${r.needs.map((x) => `${esc(x.icon ?? '')} ${esc(x.name)}`).join(' + ')}</span>
            <button data-recipe="${r.i}" ${r.ready && F.inside && !F.crafting ? '' : 'disabled'}>Kovat</button></div>`).join('')}
          ${F.recipes.some((r) => !r.known) ? '<p class="small">Další recepty se naučíš v 📚 Knihovně.</p>' : ''}`;
      if ($('forgeBox').dataset.html !== fh) { $('forgeBox').innerHTML = fh; $('forgeBox').dataset.html = fh; }
    }
    this.placeZonePanel();

    // Journal
    if (M.journal) {
      const items = M.journal.map((e) => e.kind === 'note'
        ? `<li class="note"><div class="meta"><span>${clock(e.t)} · poznámka</span><button class="del" data-t="${e.t}">Smazat</button></div>${esc(e.text)}</li>`
        : `<li><div class="meta"><span>${clock(e.t)} · ${e.kind === 'place' ? 'místo' : 'indicie'}</span></div><b>${esc(e.title)}</b><br>${esc(e.text)}</li>`).join('') || '<li>Zatím prázdný. Prozkoumej první místo.</li>';
      if ($('journalList').dataset.html !== items) { $('journalList').innerHTML = items; $('journalList').dataset.html = items; }
    }
  }

  // Special zone (and the part pick after a repair): its section shows in a
  // small panel right on the map while you stand there, and goes away when
  // you leave. With the Inventář open, the sections are back in it.
  placeZonePanel() {
    const ids = ['partWrap', 'powerWrap', 'chapelWrap', 'bakeWrap', 'libWrap', 'marketWrap', 'forgeWrap'];
    let panel = $('zonePanel');
    if (!panel) {
      $('zonebar').parentElement.insertAdjacentHTML('beforeend', '<div id="zonePanel" hidden><button id="zpToggle"></button><div id="zpBody"></div></div>');
      panel = $('zonePanel');
      // Open or small: the player's choice, remembered on the phone
      $('zpToggle').addEventListener('click', () => {
        localStorage.setItem('geogame-lab:zonePanel', localStorage.getItem('geogame-lab:zonePanel') === 'min' ? 'open' : 'min');
        this.placeZonePanel();
      });
    }
    const body = $('zpBody'), inv = $('inventory'), toPanel = !inv.open, anchor = $('allBox').previousElementSibling;
    for (const id of ids) {
      const el = $(id), want = toPanel ? body : inv;
      if (el.parentElement !== want) (toPanel ? body.appendChild(el) : inv.insertBefore(el, anchor));
    }
    const shown = ids.filter((id) => !$(id).hidden);
    panel.hidden = !toPanel || !shown.length;
    const min = localStorage.getItem('geogame-lab:zonePanel') === 'min';
    body.hidden = min; panel.classList.toggle('min', min);
    const t = shown.map((id) => $(id).querySelector('h3').textContent).join(' · ') + (min ? '  ▾ otevřít' : '  ▴ sbalit');
    if ($('zpToggle').textContent !== t) $('zpToggle').textContent = t;
    // Top half of the screen: the notices over the map move below the panel
    $('zonebar').style.top = panel.hidden ? '' : `${panel.offsetHeight + 16}px`;
  }

  marketReady() {
    const sel = [...$('marketBox').querySelectorAll('[data-give]:checked')], n = sel.length;
    if ($('tradeGo')) $('tradeGo').disabled = n !== this.marketNeed || sel.some((c) => c.dataset.kind !== 'base');
    if ($('buyFlour')) $('buyFlour').disabled = n !== 1;
  }

  // Clue card text: the journal entry (lab.json "journal") while the journal is on.
  clueBody(state, view) {
    if (!view.lab?.mech?.journal || !view.focus) return null;
    return `<p class="jtext">${esc(journalText(this.game, view.focus.id))}</p><p class="small">📖 Zapsáno do Deníku.</p>`;
  }
}
