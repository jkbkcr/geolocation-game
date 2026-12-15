// UI for the lab mechanics in core/mech/: the Deník (journal) dialog with
// notes, the Inventář with the special zones, vibration on a new curse.
// Reads view.lab.mech (see core/mech/index.js).
import { journalText } from '../core/mech/journal.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clock = (t) => new Date(t).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

export const MECH_LABELS = {
  outage: 'Kletba', journal: 'Deník (indicie jako zápisy)',
  inventory: 'Inventář, předměty a kovárna', boundary: 'Hranice hry', zonetypes: 'Zvláštní zóny (Kovárna, Knihovna, Svatyně, Tržiště, Pekárna, Oltář)',
  quests: 'Výpravy (30., 40., 50. minuta)', events: 'Náhodná událost', zoneclues: 'Část zón jen jako indicie', forest: 'Les a trollové',
};
export const MECH_HELP = {
  outage: 'V některé zóně vypukne kletba (⚠ červeně na mapě). Dojdi do ní do vypršení času a chvíli v ní zůstaň, tím ji zlomíš. Když to nestihneš, přijdeš o body.',
  zoneclues: 'Každou hru se 9 obyčejných zón vynechá: na mapě nejsou a v jejich bodě může být indicie. Z indicií (místa + vynechané zóny) se pak použije jen 15. Proto hra pokaždé vypadá jinak. Rozložení uvidíš před začátkem a tlačítkem 🎲 si můžeš vylosovat jiné.',
  forest: 'Od začátku hry se po mapě pomalu toulá Les 🌲. Zvenku do něj nevidíš a zevnitř nevidíš ven. V 5., 15. a 25. minutě se v něm objeví troll 1. úrovně, ve 35. a 45. troll 2. úrovně a v 55. Trollí král (3. úroveň); každý žije 5 minut. Trolla 1. úrovně porazí Meč, silnější jen Runový meč: stůj u něj pár sekund. Za samotné zabití body nejsou, dostaneš trofej a ta má cenu až na Tržišti. Po každém boji je meč tupý, naostříš ho Brouskem. Brousek ti zůstane, můžeš ho i nechat ve skrýši u Oltáře a chodit si tam meč brousit. Když na trolla narazíš bez meče, s tupým nebo se slabým, zabije tě: dokud nedojdeš k Oltáři 🕯, nemůžeš nic dělat. Elfí kápě tě skryje před trolly 1. úrovně, Lovecká zbroj před 2. a 3. úrovní. Dokud je máš, s těmi trolly ale nemůžeš ani bojovat.',
  quests: 'Ve 30. minutě se na mapě objeví místo výpravy 🧭. Máš 4 minuty, abys tam došel. Když to stihneš, ve 40. minutě přijde další a v 50. třetí, každá za víc bodů. Když jednu nestihneš, výpravy končí.',
  events: 'Každá hra má jednu náhodnou událost, kterou vidíš už na začátku (v Přehledu a v pruhu nad mapou, když se blíží): výpadek mapy, zatmění, sucho, lovecký den nebo rozbitý batoh.',
  journal: 'Každá prozkoumaná indicie nebo místo se zapíše do Deníku (tlačítko Deník dole). Můžeš si tam psát i vlastní poznámky.',
  inventory: 'Předměty najdeš pod tlačítkem Inventář dole. Získáš je za chycený maják, za zlomenou kletbu a za prozkoumanou indicii (ta dá buď předmět, nebo nový recept, půl na půl). Do batohu se vejde 5 věcí. V Kovárně (⚒ na mapě) z nich vykuješ silnější předměty; Elfí kápi a Zářící kámen umíš hned. Všechny své recepty vidíš v Inventáři. Zářící kámen a Havran běží na krystal (20 min): nabít ho jde jen ve Svatyni (✨), z prázdného na plný za 3 min. Za zlomenou kletbu si vybereš Bylinu, Svíci, Stříbrnou nit nebo Krystal – hned na místě, odchodem ze zóny propadne.',
  zonetypes: 'Šest zón dostane na začátku hry zvláštní typ (barevné, s ikonou), rozmístěné po celé mapě a pokaždé jinde: ⚒ Kovárna – z předmětů tu vykováš silnější (vidíš jen recepty, které znáš). 📚 Knihovna – každých 5 minut tu najdeš kus mapy, který odhalí jednu zvláštní zónu (i přes mlhu a les), nejvýš 3× za hru. ✨ Svatyně – jednou za hru tu tlačítkem zlomíš kletbu na dálku; nabíjí krystaly v předmětech. 🏪 Tržiště – vyměň 2 základní předměty za 1, kup mouku, prodej chléb (čím dál je Pekárna, tím víc bodů). 🍞 Pekárna – z mouky upečeš chléb. 🕯 Oltář – bezpečí, tady ožiješ, když tě zabije troll, a skrýš na 1 předmět.',
  boundary: 'Červená přerušovaná čára je hranice hry. Když ji překročíš, obrazovka tě upozorní a dokud se nevrátíš, nezískáváš body za zóny ani maják. Majáky se objevují jen uvnitř.',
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
      <div id="partWrap" hidden><h3>🔧 Předmět za zlomení kletby</h3><div id="partBox"></div></div>
      <div id="powerWrap" hidden><h3>✨ Svatyně</h3><div id="powerBox"></div></div>
      <div id="chapelWrap" hidden><h3>🕯 Oltář – skrýš</h3><div id="chapelBox"></div></div>
      <div id="bakeWrap" hidden><h3>🍞 Pekárna</h3><div id="bakeBox"></div></div>
      <div id="libWrap" hidden><h3>📚 Knihovna</h3><div id="libBox"></div></div>
      <div id="marketWrap" hidden><h3>🏪 Tržiště</h3><div id="marketBox"></div></div>
      <div id="forgeWrap" hidden><h3>⚒ Kovárna</h3><div id="forgeBox"></div></div>
      <h3 id="recipeHead">📜 Tvoje recepty</h3><div id="recipeBox"></div>
      <h3>📖 Všechny základní předměty</h3><div id="allBox"></div>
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
    $('partBox').addEventListener('click', (e) => { const b = e.target.closest('[data-part]'); if (b) send({ type: 'lab:pickPart', id: b.dataset.part }); });
    $('bakeBox').addEventListener('click', (e) => { if (e.target.closest('#bakeGo')) send({ type: 'lab:bake' }); });
    $('marketBox').addEventListener('click', (e) => {
      const g = e.target.closest('[data-give]'), w = e.target.closest('[data-get]');
      if (g) { const i = Number(g.dataset.give), S = this.tradeSel ?? [];
        this.tradeSel = S.includes(i) ? S.filter((x) => x !== i) : [...S, i].slice(-(this.marketGive ?? 2)); this.refresh?.(); return; }
      if (w) { this.tradeGet = w.dataset.get; this.refresh?.(); return; }
      if (!e.target.closest('#tradeGo')) return;
      send({ type: 'lab:trade', give: this.tradeSel ?? [], get: this.tradeGet }); this.tradeSel = [];
    });
    $('invBtn').addEventListener('click', () => { $('inventory').showModal(); this.placeZonePanel(); });
    $('inventory').addEventListener('close', () => this.placeZonePanel());
    $('forgeBox').addEventListener('click', (e) => { const b = e.target.closest('[data-recipe]'); if (b) send({ type: 'lab:craft', recipe: Number(b.dataset.recipe) }); });
    this.bindSlots($('invList'));
    for (const box of [$('invList'), $('zpInv')]) box?.addEventListener('click', (e) => { if (e.target.closest('[data-sharpen]')) send({ type: 'lab:sharpen' }); });
    $('inventory').querySelector('[data-close]').addEventListener('click', () => $('inventory').close());
    // The Indicie button becomes Deník while the journal is on.
    $('cluesBtn').addEventListener('click', (e) => {
      if (!this.journalOn) return;
      e.stopImmediatePropagation(); $('clues').close?.();
      $('journal').showModal();
    }, true);
  }

  update(state, view) {
    // Last minutes (×2): every points value is shown already multiplied, in yellow
    const XM = view?.lab?.finalMult ?? 1;
    const PB = (n) => (XM > 1 ? `<span class="x2">${Math.round(n * XM)} b</span>` : `${n} b`);
    this.lastArgs = [state, view]; this.refresh = () => this.update(...this.lastArgs);
    const M = view.lab?.mech;
    if (!M) return;
    this.journalOn = !!M.journal;
    $('cluesBtn').textContent = M.journal ? 'Deník' : 'Indicie';
    const running = view.lab.status === 'running';

    // Warning texts are shown by ui/lab.js in the bar over the map
    // (view.lab.alerts); here only the yellow screen edge and vibration.
    const O = running && M.outage, D = running && M.forest?.dead;
    if (O?.active && this.lastOutage !== O.id) { this.lastOutage = O.id; navigator.vibrate?.([400, 150, 400, 150, 400]); }
    // Killed by a troll: the screen goes grey and the phone buzzes once
    document.body.classList.toggle('deadplayer', !!D);
    if (D && !this.wasDead) navigator.vibrate?.([800, 200, 800]);
    this.wasDead = !!D;

    // Inventory: only what you have; the forge part only inside the forge
    $('invBtn').hidden = !M.inventory;
    if (M.inventory) {
      const I = M.inventory;
      const n = I.items.length, F = I.forge;
      $('invCount').hidden = !n; $('invCount').textContent = n;
      const full = I.max != null && n >= I.max;

      const ah = ['base', 'part'].map((k) => I.all.filter((it) => (it.kind ?? 'base') === k).map((it) => `<li><span class="ic">${esc(it.icon ?? '◆')}</span><b>${esc(it.name)}</b>${it.count ? ` <span class="have">máš ${it.count}×</span>` : ''}<br><small>${esc(it.text ?? '')}${k === 'part' ? ' Díl dostaneš za zlomenou kletbu.' : ''}</small></li>`).join('')).join('');
      const allHtml = `<ul class="allItems">${ah}</ul><p class="small">Základní předměty padají z majáku a z prozkoumaných indicií (s 50% šancí). Vykované předměty a jejich recepty uvidíš v Kovárně.</p>`;
      if ($('allBox').dataset.html !== allHtml) { $('allBox').innerHTML = allHtml; $('allBox').dataset.html = allHtml; }
      // Recipes you know (from the start or learnt from clues): what you need for each
      const RK = (I.forge?.recipes ?? []).filter((r) => r.known), RN = (I.forge?.recipes ?? []).length;
      $('recipeHead').textContent = `📜 Tvoje recepty (${RK.length} z ${RN})`;
      const haveI = (id) => I.items.filter((x) => x.id === id).length;
      const recHtml = (RK.length ? `<div class="cards">${RK.map((r) => { const used = {}; return `<div class="card"><div class="ci">${esc(r.makes?.icon ?? '◆')}</div><b>${esc(r.makes?.name ?? '')}</b><small>${esc(r.makes?.text ?? '')}</small>
          <div class="needs">${r.needs.map((x) => { used[x.id] = (used[x.id] ?? 0) + 1; const ok = haveI(x.id) >= used[x.id]; return `<span class="need ${ok ? 'ok' : 'miss'}">${esc(x.icon ?? '')} ${esc(x.name)} ${ok ? '✓' : '✗'}</span>`; }).join('')}</div></div>`; }).join('')}</div>` : '<p class="small">Zatím neznáš žádný recept.</p>')
        + (RK.length < RN ? `<p class="small">Další recepty se naučíš za prozkoumané indicie (zbývá ${RN - RK.length}). Kovat je můžeš v ⚒ Kovárně.</p>` : '<p class="small">Znáš všechny recepty. Kovat je můžeš v ⚒ Kovárně.</p>');
      if ($('recipeBox').dataset.html !== recHtml) { $('recipeBox').innerHTML = recHtml; $('recipeBox').dataset.html = recHtml; }
      // Zone types: Knihovna (learn a recipe), Tržiště (swap base items)
      const Z = M.zoneTypes, inLib = !!Z?.library.inside, mk = Z?.market;
      const bk = Z?.bakery;
      $('invBtn').classList.toggle('forge', !!F?.inside || inLib || !!mk || !!bk?.inside || (M.partsToPick ?? 0) > 0 || !!Z?.chapel?.inside || !!Z?.here?.some((h) => h.id === 'power'));
      // Díl za zlomení kletby: pick one of the parts
      $('partWrap').hidden = !(M.partsToPick > 0);
      // Rozbitý batoh: open the Inventář once so the player throws things away
      const bag = M.event?.bag;
      if (bag && bag.have > bag.slots && !this.bagShown && !$('inventory').open) { this.bagShown = true; $('inventory').showModal(); }
      if (!bag) this.bagShown = false;
      // Zone panels as cards/tiles in a grid (clearer on a phone)
      const haveN = (id) => I.items.filter((x) => x.id === id).length;
      const needsHtml = (r) => { const used = {}; return `<div class="needs">${r.needs.map((x) => { used[x.id] = (used[x.id] ?? 0) + 1; const ok = haveN(x.id) >= used[x.id];
        return `<span class="need ${ok ? 'ok' : 'miss'}">${esc(x.icon ?? '')} ${esc(x.name)} ${ok ? '✓' : '✗'}</span>`; }).join('')}</div>`; };
      const tile = (it, attrs, on, extra = '') => `<button class="tile ${on ? 'on' : ''}" ${attrs}><span class="ic">${esc(it.icon ?? '◆')}</span><span>${esc(it.name)}</span>${extra}</button>`;
      const bar = (f) => `<div class="bar"><i style="width:${Math.round(f * 100)}%"></i></div>`;
      const ph = M.partsToPick > 0 ? `<p class="small">Vyber si jeden předmět za kletbu${M.partsToPick > 1 ? ` (${M.partsToPick}×)` : ''} <b>hned</b> – když odejdeš ze zóny, propadne.</p>`
        + `<div class="tiles">${I.all.filter((it) => (this.game.lab?.outage?.parts ?? ['filter', 'bulb', 'wire', 'battery']).includes(it.id)).map((it) => tile(it, `data-part="${esc(it.id)}"`, false)).join('')}</div>` : '';
      if ($('partBox').dataset.html !== ph) { $('partBox').innerHTML = ph; $('partBox').dataset.html = ph; }
      // Svatyně: the one remote repair, when the player chooses
      const O2 = M.outage, inPower = !!Z?.here?.some((h) => h.id === 'power');
      $('powerWrap').hidden = !inPower;
      const bats = I.items.filter((it) => it.battery);
      const pw = !inPower ? '' : `<div class="cards">
        <div class="card"><div class="ci">🔧</div><b>Oprava na dálku</b><small>jednou za hru</small>${Z.power.used ? '<p class="small">Už jsi ji využil.</p>'
          : O2?.remote ? `<p class="small">Opravuješ ${esc(O2.zoneName)} – zůstaň tu.</p>${bar(O2.progress ?? 0)}`
          : O2?.canRemote ? `<p class="small">Kletba: ${esc(O2.zoneName)}</p><button id="remoteGo">✨ Zlomit</button>`
          : '<p class="small">Teď tu není kletba.</p>'}</div>
        <div class="card"><div class="ci">🔋</div><b>Nabíjení</b><small>dokud tu stojíš</small>${bats.length ? bats.map((it) => `<p class="small">${esc(it.icon ?? '')} ${esc(it.name)}: ${it.works ? `${it.chargeMin} min` : 'vybitá'}</p>`).join('') : '<p class="small">Nemáš nic s baterií.</p>'}</div></div>`;
      if ($('powerBox').dataset.html !== pw) { $('powerBox').innerHTML = pw; $('powerBox').dataset.html = pw; }
      // Oltář: hide one item
      const ch = Z?.chapel;
      $('chapelWrap').hidden = !ch?.inside;
      const chh = !ch?.inside ? '' : `<div class="cards"><div class="card"><div class="ci">🕯</div><b>Skrýš</b><small>1 předmět, nezabírá místo v batohu</small>
        ${ch.bank ? `<div class="slot has bankSlot"><span class="ic">${esc(ch.bank.icon ?? '')}</span><b>${esc(ch.bank.name)}</b></div><button data-bank="out" ${full ? 'disabled' : ''}>Vzít zpět${full ? ' (batoh plný)' : ''}</button>`
          : '<div class="slot bankSlot" data-target="bank"></div><p class="small">Přetáhni sem předmět z batohu nebo na něm klepni a zvol 🕯 Schovat.</p>'}</div>
        <div class="card"><div class="ci">🛡</div><b>Bezpečí</b><small>příšery ti tu neublíží, kletba tu nevypukne</small></div></div>`;
      if ($('chapelBox').dataset.html !== chh) { $('chapelBox').innerHTML = chh; $('chapelBox').dataset.html = chh; }
      // Pekárna: bake flour into bread
      $('bakeWrap').hidden = !bk;
      const flour = I.items.filter((it) => it.id === 'flour').length;
      const bh = !bk ? '' : `<div class="flow"><div class="card"><div class="ci">🌾</div><b>Mouka</b><small>máš ${flour}</small></div><div class="arrow">→ ${bk.bakeSec} s →</div><div class="card"><div class="ci">🍞</div><b>Chléb</b><small>na Tržišti za <b>${PB(Z.breadPrice)}</b></small></div></div>`
        + (bk.progress != null ? `<div class="crafting">🍞 Peču chléb ${(bk.done ?? 0) + 1} / ${(bk.done ?? 0) + flour} · ${Math.ceil((1 - bk.progress) * bk.bakeSec)} s ${bar(bk.progress)}</div>${bk.inside ? '' : '<p class="small">Vrať se do Pekárny, ať chléb dopeče.</p>'}`
          : `<button id="bakeGo" class="big" ${flour && bk.inside ? '' : 'disabled'}>${flour > 1 ? `Upéct všechnu mouku (${flour}×)` : 'Upéct chléb'}${flour ? '' : ' (nemáš mouku – kup ji na Tržišti)'}</button>`);
      if ($('bakeBox').dataset.html !== bh) { $('bakeBox').innerHTML = bh; $('bakeBox').dataset.html = bh; }
      $('libWrap').hidden = !inLib;
      const unknown = (F?.recipes ?? []).filter((r) => !r.known);
      const types = Object.values(Z?.byZone ?? {});
      const found = Object.entries(Z?.byZone ?? {}).filter(([z]) => Z.revealed?.includes(z)).map(([, T]) => T);
      const lh = !inLib ? '' : `<p class="small">Každých 5 minut tu najdeš kus mapy, který odhalí jednu zvláštní zónu (vidíš ji pak i přes mlhu a les). ${Z.libraryLeft ? `Zbývá ${Z.libraryLeft}×${Z.libraryNextMs ? `, další za ${Math.ceil(Z.libraryNextMs / 60000)} min (zůstaň tu, nebo se vrať)` : ''}.` : 'Všechny kusy mapy už máš.'}</p>
        ${found.length ? `<div class="tiles">${found.map((T) => `<div class="tile on"><span class="ic">${esc(T.icon)}</span><span>${esc(T.name)}</span></div>`).join('')}</div>` : ''}`;
      if ($('libBox').dataset.html !== lh) { $('libBox').innerHTML = lh; $('libBox').dataset.html = lh; }
      $('marketWrap').hidden = !mk;
      const baseOwned = I.items.filter((it) => (it.kind ?? 'base') === 'base');
      const bread = I.items.filter((it) => it.id === 'bread').length;
      // Trade: tap the items you give, tap what you want
      this.tradeSel = (this.tradeSel ?? []).filter((i) => baseOwned.some((it) => it.i === i));
      const allBase = I.all.filter((it) => (it.kind ?? 'base') === 'base');
      if (!allBase.some((it) => it.id === this.tradeGet)) this.tradeGet = allBase[0]?.id;
      this.marketGive = mk?.give ?? 2;
      const tradeOk = this.tradeSel.length === this.marketGive;
      const mh = !mk ? '' : `<div class="cards">
          <div class="card"><div class="ci">🌾</div><b>Mouka</b><small>${mk.drought ? 'teď ne – sucho' : 'za 1 základní předmět z batohu'}</small></div>
          <div class="card"><div class="ci">🍞</div><b>Chléb</b><small>vykoupí za <b>${PB(mk.breadPrice)}</b>${mk.drought ? ' (sucho ×2)' : ''}${mk.dist ? ` · Pekárna ${mk.dist} m` : ''}</small></div></div>
        <p class="small">Mouku i chléb řešíš u předmětu v batohu (klepni nebo přetáhni na 🌾 / 💰).</p>`
        + (mk.drought ? '<p class="small">🌵 Sucho: výměna teď nejde.</p>' : `<h4>🔁 Výměna ${this.marketGive} → 1</h4><p class="small">Dáš (klepni na ${this.marketGive}):</p>
        <div class="tiles">${baseOwned.length ? baseOwned.map((it) => tile(it, `data-give="${it.i}"`, this.tradeSel.includes(it.i))).join('') : '<p class="small">Nemáš žádný základní předmět.</p>'}</div>
        <p class="small">Dostaneš:</p><div class="tiles">${allBase.map((it) => tile(it, `data-get="${esc(it.id)}"`, it.id === this.tradeGet)).join('')}</div>
        <button id="tradeGo" class="big" ${tradeOk ? '' : 'disabled'}>Vyměnit (${this.tradeSel.length}/${this.marketGive})</button>`);
      if ($('marketBox').dataset.html !== mh) { $('marketBox').innerHTML = mh; $('marketBox').dataset.html = mh; }

      // Backpack as slots: tap an item for what you can do with it here, or
      // drag it to another slot or onto an action (Vyhodit, Mouka, Prodat, Oltář).
      const acts = (it) => [
        mk && !mk.drought && ['base', 'part'].includes(it.kind ?? 'base') ? ['flour', '🌾 Vyměnit za mouku'] : null,
        mk && it.id === 'bread' ? ['sell', `💰 Prodat (+${PB(mk.breadPrice)})`] : null,
        mk && it.sell > 0 ? ['sell', `💰 Prodat trofej (+${PB(Math.round(it.sell * (mk.trophyMult ?? 1)))})`] : null,
        it.id === 'whetstone' && M.forest?.dull ? ['sharpen', '🪨 Naostřit meč'] : null,
        ch?.inside && !ch.bank ? ['bank', '🕯 Schovat u Oltáře'] : null,
        ['drop', '🗑 Vyhodit'],
      ].filter(Boolean);
      if (this.sel != null && !I.items[this.sel]) this.sel = null;
      const slots = Math.max(I.max ?? n, n);
      const S = I.items[this.sel];
      const shtml = (I.max != null ? `<p class="small bag ${full ? 'full' : ''}">🎒 Batoh: ${n} / ${I.max}${full ? ' – plný, další předmět propadne. Něco vyhoď nebo vykuj.' : ''}</p>` : '')
        + `<div class="slots">${Array.from({ length: slots }, (_, k) => {
          const it = I.items[k];
          return it ? `<div class="slot has ${it.works ? '' : 'dead'} ${k === this.sel ? 'sel' : ''}" data-slot="${k}"><span class="ic">${esc(it.icon ?? '◆')}</span><b>${esc(it.name)}</b>${it.battery ? `<small class="bat">${it.works ? `🔋 ${it.chargeMin} min` : '🪫'}</small>` : ''}</div>`
            : `<div class="slot" data-slot="${k}"></div>`; }).join('')}</div>`
        + (S ? `<div class="itemAct"><p><b>${esc(S.icon ?? '')} ${esc(S.name)}</b> – ${esc(S.text ?? '')}</p><div class="row">${acts(S).map(([a, l]) => `<button data-act="${a}" data-i="${S.i}">${l}</button>`).join('')}</div></div>`
          : n ? '<p class="small">Klepni na předmět a uvidíš, co s ním můžeš udělat. Přetažením prstem ho přesuneš do jiného slotu, nebo na akci, která se při tažení objeví pod batohem.</p>'
          : '<p>Zatím nemáš žádný předmět. Získáš je za chycený maják, za prozkoumanou indicii a za zlomenou kletbu.</p>')
        + (M.forest?.dull ? `<p class="rate">🪨 Meč je po boji tupý.${M.forest.canSharpen ? ' Naostři ho tlačítkem níž.' : ' Potřebuješ Brousek (u sebe, nebo ve skrýši u Oltáře, když tam stojíš).'}</p>${M.forest.canSharpen ? '<button data-sharpen="1">🪨 Naostřit meč</button>' : ''}` : '')
        + (M.forest?.dead ? '<p class="rate">💀 Jsi mrtvý: s předměty nic nezmůžeš, dokud nedojdeš k Oltáři 🕯.</p>' : '')
        + (n ? `<div class="dropRow">${[['drop', '🗑 Vyhodit'], ...(mk && !mk.drought ? [['flour', '🌾 Mouka']] : []), ...(mk ? [['sell', '💰 Prodat']] : []), ...(ch?.inside && !ch.bank ? [['bank', '🕯 Oltář']] : [])].map(([a, l]) => `<div class="dropT" data-target="${a}">${l}</div>`).join('')}</div>` : '')
;
      for (const box of [$('invList'), $('zpInv')]) if (box && box.dataset.html !== shtml) { box.innerHTML = shtml; box.dataset.html = shtml; }
      this.itemKinds = I.items.map((it) => ({ id: it.id, kind: it.kind ?? 'base' }));
      // In the market or the chapel the backpack shows in the panel on the map too
      if ($('zpInv')) $('zpInv').hidden = !(mk || ch?.inside);

      const showForge = !!F && (F.inside || !!F.crafting);
      $('forgeWrap').hidden = !showForge;
      const fh = !showForge ? ''
        : `<p class="small">${F.inside ? `Kování trvá ${F.craftSec} s, musíš zůstat uvnitř.` : 'Vrať se do kovárny, ať můžeš kování dokončit.'}</p>
          ${F.crafting ? `<div class="crafting">⚒ Kuješ ${esc(F.crafting.makes?.icon ?? '')} ${esc(F.crafting.makes?.name ?? '')} · ${Math.ceil((1 - F.crafting.progress) * (F.craftSec ?? 20))} s ${bar(F.crafting.progress)}</div>` : ''}
          <div class="cards">${F.recipes.filter((r) => r.known).sort((a, b) => b.ready - a.ready).map((r) => `<div class="card ${r.ready ? 'ready' : ''}"><div class="ci">${esc(r.makes?.icon ?? '')}</div><b>${esc(r.makes?.name ?? '?')}</b><small>${esc(r.makes?.text ?? '')}</small>${needsHtml(r)}
            <button data-recipe="${r.i}" ${r.ready && F.inside && !F.crafting ? '' : 'disabled'}>⚒ Kovat</button></div>`).join('')}</div>
          ${F.recipes.some((r) => !r.known) ? '<p class="small">Další recepty se naučíš za prozkoumané indicie.</p>' : ''}`;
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
      $('zonebar').parentElement.insertAdjacentHTML('beforeend', '<div id="zonePanel" hidden><button id="zpToggle"></button><div id="zpInv" hidden></div><div id="zpBody"></div></div>');
      panel = $('zonePanel');
      this.bindSlots($('zpInv'));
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
    panel.classList.toggle('one', shown.length === 1); // the header already names the zone
    $('zpInv').style.display = min ? 'none' : '';
    const t = shown.map((id) => $(id).querySelector('h3').textContent).join(' · ') + (min ? '  ▾ otevřít' : '  ▴ sbalit');
    if ($('zpToggle').textContent !== t) $('zpToggle').textContent = t;
    // Top half of the screen: the notices over the map move below the panel
    $('zonebar').style.top = panel.hidden ? '' : `${panel.offsetHeight + 16}px`;
  }

  // An item action: from a button (tap) or by dropping the item on a target
  itemAction(act, i, el) {
    if (act === 'drop') {
      if (el && !el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Opravdu vyhodit?'; return; }
      this.send({ type: 'lab:drop', index: i });
    } else if (act === 'flour') this.send({ type: 'lab:buy', give: i });
    else if (act === 'sell') this.send({ type: 'lab:sell', index: i });
    else if (act === 'bank') this.send({ type: 'lab:bank', index: i });
    else if (act === 'sharpen') this.send({ type: 'lab:sharpen' });
    this.sel = null;
  }

  // Slots: tap = select (actions below), drag with a finger = move to another
  // slot or onto an action target. Works in the Inventář and the zone panel.
  bindSlots(box) {
    if (!box) return;
    let drag = null;
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (b) { this.itemAction(b.dataset.act, Number(b.dataset.i), b.dataset.act === 'drop' ? b : null); if (b.dataset.act !== 'drop' || !b.dataset.armed) this.refresh?.(); }
    });
    box.addEventListener('pointerdown', (e) => {
      const s = e.target.closest('.slot.has');
      if (!s) return;
      drag = { i: Number(s.dataset.slot), x: e.clientX, y: e.clientY, el: s, ghost: null };
      s.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
        drag.ghost = drag.el.cloneNode(true); drag.ghost.classList.add('ghost');
        document.body.appendChild(drag.ghost); box.classList.add('dragging');
      }
      if (drag.ghost) { e.preventDefault(); drag.ghost.style.left = `${e.clientX - 32}px`; drag.ghost.style.top = `${e.clientY - 32}px`; }
    });
    const end = (e) => {
      if (!drag) return;
      const d = drag; drag = null; box.classList.remove('dragging');
      if (!d.ghost) { this.sel = this.sel === d.i ? null : d.i; this.refresh?.(); return; } // a tap
      d.ghost.remove();
      if (e.type === 'pointercancel') return;
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const t = under?.closest('[data-target]'), s = under?.closest('[data-slot]');
      if (t) { this.itemAction(t.dataset.target, d.i, null); this.refresh?.(); }
      else if (s && Number(s.dataset.slot) !== d.i) { this.send({ type: 'lab:moveItem', from: d.i, to: Math.min(Number(s.dataset.slot), (this.itemKinds?.length ?? 1) - 1) }); this.sel = null; }
    };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  }



  // Clue card text: the journal entry (lab.json "journal") while the journal is on.
  clueBody(state, view) {
    if (!view.lab?.mech?.journal || !view.focus) return null;
    return `<p class="jtext">${esc(journalText(this.game, view.focus.id))}</p><p class="small">📖 Zapsáno do Deníku.</p>`;
  }
}
