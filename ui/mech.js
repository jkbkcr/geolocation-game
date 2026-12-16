// UI for the lab mechanics in core/mech/: the Deník (journal) dialog with
// notes, the Inventář with the special zones, vibration when a troll is near.
// Reads view.lab.mech (see core/mech/index.js).
import { journalText } from '../core/mech/journal.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clock = (t) => new Date(t).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

export const MECH_LABELS = {
  journal: 'Deník (indicie jako zápisy)',
  inventory: 'Inventář, suroviny a výroba předmětů', boundary: 'Hranice hry', zonetypes: 'Zvláštní zóny (Kovárna, Knihovna, Lovecký spolek, Tržiště, Pekárna, Oltář)',
  quests: 'Výpravy (30., 40., 50. minuta)', events: 'Náhodná událost', zoneclues: 'Obyčejné zóny jen jako indicie', forest: 'Les a trollové',
};
export const MECH_HELP = {
  zoneclues: 'Na mapě je jen Start a 6 zvláštních zón. Všechny ostatní zóny a zajímavá místa jsou místa pro indicie a každá hra jich použije 20 (podle klíče). Proto hra pokaždé vypadá jinak. Tlačítkem 🎲 si vylosuješ jinou.',
  forest: 'Velký Les 🌲 stojí celou hru na jednom místě (podle klíče). Zvenku je tmavý a nevidíš do něj: trolly, indicie ani Srdce lesa. Když jsi uvnitř, vidíš dovnitř i ven. Po cestách v lese běhají trollové: 2 od začátku, další v 15., 30. a 45. minutě, pozdější silnější. Když je troll do 40 m, telefon zavibruje (👣 Slyšíš kroky…). Do 10 m se hned rozhodne boj: s ostrým mečem vyhraješ a dostaneš trofej (prodáš v Loveckém spolku), meč se ztupí. S tupým mečem zemřeš a nic nemůžeš, dokud nedojdeš k Oltáři 🕯. Meč máš od začátku, naostří se sám v Kovárně ⚒. Runový meč vydrží dva souboje. Amulet tě jednou zachrání. V lese je i Srdce lesa 💚 s velkou odměnou a indicie v lese dávají Dřevo nebo Houbu.',
  quests: 'Ve 30. minutě se na mapě objeví místo výpravy 🧭. Máš 4 minuty, abys tam došel. Když to stihneš, ve 40. minutě přijde další a v 50. třetí, každá za víc bodů. Když jednu nestihneš, výpravy končí.',
  events: 'Každá hra má jednu náhodnou událost, kterou vidíš už na začátku (v Přehledu a v pruhu nad mapou, když se blíží): výpadek mapy, zatmění, sucho, lovecký den nebo rozbitý batoh.',
  journal: 'Každá prozkoumaná indicie nebo místo se zapíše do Deníku (tlačítko Deník dole). Můžeš si tam psát i vlastní poznámky.',
  inventory: 'Předměty najdeš pod tlačítkem Inventář dole. Meč máš od začátku. Suroviny (Krystal, Lano, Svíce) dostaneš za chycený maják a za prozkoumanou indicii ve městě. Dřevo a Houbu dá jen indicie, která leží v Lese. Suroviny samy nic neumí. Do batohu se vejde 5 věcí. Všechny recepty znáš od začátku, ale každý předmět vyrobíš jen v jeho zvláštní zóně: ⚔️ Runový meč v Kovárně, 🔍 Lupu v Knihovně, 🔪 Lovecký nůž v Loveckém spolku, 🔭 Dalekohled na Tržišti, ⚙️ Mlýnek v Pekárně, 📿 Amulet u Oltáře.',
  zonetypes: 'Šest zón dostane na začátku hry zvláštní typ (barevné, s ikonou), rozmístěné po celé mapě a pokaždé jinde. V každé vyrobíš jeden předmět. ⚒ Kovárna – naostří meč; Runový meč. 📚 Knihovna – stará mapa ukáže, kde zhruba leží Srdce lesa; Lupa. 🏹 Lovecký spolek – vykoupí trollí trofeje; Lovecký nůž. 🏪 Tržiště – vyměň 2 suroviny za 1, kup mouku, prodej chléb (čím dál je Pekárna, tím víc bodů); Dalekohled. 🍞 Pekárna – z mouky upečeš chléb; Mlýnek. 🕯 Oltář – ukáže ti maják, bezpečí, tady ožiješ, skrýš na 1 předmět; Amulet.',
  boundary: 'Červená přerušovaná čára je hranice hry. Když ji překročíš, obrazovka tě upozorní a dokud se nevrátíš, nezískáváš body. Majáky se objevují jen uvnitř.',
  beacon: 'Když přijdeš k Oltáři 🕯, ukáže ti maják ✦ na mapě. Máš 5 minut, abys k němu doběhl: dostaneš body a surovinu. Další maják ti ukáže zase Oltář.',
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
      <div id="huntWrap" hidden><h3>🏹 Lovecký spolek</h3><div id="huntBox"></div></div>
      <div id="chapelWrap" hidden><h3>🕯 Oltář – skrýš</h3><div id="chapelBox"></div></div>
      <div id="bakeWrap" hidden><h3>🍞 Pekárna</h3><div id="bakeBox"></div></div>
      <div id="libWrap" hidden><h3>📚 Knihovna</h3><div id="libBox"></div></div>
      <div id="marketWrap" hidden><h3>🏪 Tržiště</h3><div id="marketBox"></div></div>
      <div id="forgeWrap" hidden><h3>⚒ Výroba</h3><div id="forgeBox"></div></div>
      <h3 id="recipeHead">📜 Recepty</h3><div id="recipeBox"></div>
      <h3>📖 Všechny suroviny</h3><div id="allBox"></div>
      <h3>🛠 Přidat předmět (test / organizátor)</h3><div class="row"><select id="giveSel"></select><button id="giveGo">Přidat</button></div>
      <button data-close>Zavřít</button></dialog>`);
    $('giveSel').innerHTML = (game.lab?.items ?? []).map((it) => `<option value="${esc(it.id)}">${esc(it.icon ?? '')} ${esc(it.name)}</option>`).join('');
    $('giveGo').addEventListener('click', () => send({ type: 'lab:give', id: $('giveSel').value }));
    $('chapelBox').addEventListener('click', (e) => {
      const b = e.target.closest('[data-bank]');
      if (b) send({ type: 'lab:bank', index: b.dataset.bank === 'out' ? null : Number(b.dataset.bank) });
    });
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
    const D = running && M.forest?.dead, H = running && M.forest?.heard;
    // A troll within earshot: buzz once per troll coming near
    if (H && this.lastHeard !== H.k) navigator.vibrate?.([300, 120, 300, 120, 300]);
    this.lastHeard = H ? H.k : null;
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

      const ah = I.all.filter((it) => (it.kind ?? 'base') === 'base').map((it) => `<li><span class="ic">${esc(it.icon ?? '◆')}</span><b>${esc(it.name)}</b>${it.count ? ` <span class="have">máš ${it.count}×</span>` : ''}<br><small>${esc(it.text ?? '')}</small></li>`).join('');
      const allHtml = `<ul class="allItems">${ah}</ul>`;
      if ($('allBox').dataset.html !== allHtml) { $('allBox').innerHTML = allHtml; $('allBox').dataset.html = allHtml; }
      // All recipes (known from the start): what you need and where to make it
      const RK = I.forge?.recipes ?? [];
      const haveI = (id) => I.items.filter((x) => x.id === id).length;
      const recHtml = `<div class="cards">${RK.map((r) => { const used = {}; return `<div class="card"><div class="ci">${esc(r.makes?.icon ?? '◆')}</div><b>${esc(r.makes?.name ?? '')}</b><small>${esc(r.zoneIcon)} ${esc(r.zoneName)} · ${esc(r.makes?.text ?? '')}</small>
          <div class="needs">${r.needs.map((x) => { used[x.id] = (used[x.id] ?? 0) + 1; const ok = haveI(x.id) >= used[x.id]; return `<span class="need ${ok ? 'ok' : 'miss'}">${esc(x.icon ?? '')} ${esc(x.name)} ${ok ? '✓' : '✗'}</span>`; }).join('')}</div></div>`; }).join('')}</div>
        <p class="small">Každý předmět vyrobíš jen v zóně, která je u něj napsaná.</p>`;
      if ($('recipeBox').dataset.html !== recHtml) { $('recipeBox').innerHTML = recHtml; $('recipeBox').dataset.html = recHtml; }
      // Zone types: Knihovna (learn a recipe), Tržiště (swap base items)
      const Z = M.zoneTypes, inLib = !!Z?.library.inside, mk = Z?.market;
      const bk = Z?.bakery;
      const hu = Z?.hunt;
      $('invBtn').classList.toggle('forge', !!F?.inside || inLib || !!mk || !!bk?.inside || !!hu || !!Z?.chapel?.inside);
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
      // Lovecký spolek: buys the trophies
      $('huntWrap').hidden = !hu;
      const trophies = I.all.filter((it) => it.sell > 0);
      const hh = !hu ? '' : `<div class="cards">${trophies.map((it) => `<div class="card"><div class="ci">${esc(it.icon ?? '')}</div><b>${esc(it.name)}</b><small>vykoupí za <b>${PB(Math.round(it.sell * (hu.trophyMult ?? 1)))}</b>${(hu.trophyMult ?? 1) > 1 ? ' (lovecký den)' : ''}${it.count ? ` · máš ${it.count}` : ''}</small></div>`).join('')}</div>
        <p class="small">Trofej prodáš u předmětu v batohu (klepni nebo přetáhni na 💰).</p>`;
      if ($('huntBox').dataset.html !== hh) { $('huntBox').innerHTML = hh; $('huntBox').dataset.html = hh; }
      // Oltář: hide one item
      const ch = Z?.chapel;
      $('chapelWrap').hidden = !ch?.inside;
      const chh = !ch?.inside ? '' : `<div class="cards"><div class="card"><div class="ci">🕯</div><b>Skrýš</b><small>1 předmět, nezabírá místo v batohu</small>
        ${ch.bank ? `<div class="slot has bankSlot"><span class="ic">${esc(ch.bank.icon ?? '')}</span><b>${esc(ch.bank.name)}</b></div><button data-bank="out" ${full ? 'disabled' : ''}>Vzít zpět${full ? ' (batoh plný)' : ''}</button>`
          : '<div class="slot bankSlot" data-target="bank"></div><p class="small">Přetáhni sem předmět z batohu nebo na něm klepni a zvol 🕯 Schovat.</p>'}</div>
        <div class="card"><div class="ci">✦</div><b>Maják</b><small>${M.altarBeacon?.active ? `běž k němu: ${M.altarBeacon.dist ?? '?'} m, zbývá ${Math.ceil(M.altarBeacon.endsInMs / 60000)} min` : 'ukáže se ti, když sem přijdeš'}</small></div>
        <div class="card"><div class="ci">🛡</div><b>Bezpečí</b><small>trollové ti tu neublíží; tady ožiješ</small></div></div>`;
      if ($('chapelBox').dataset.html !== chh) { $('chapelBox').innerHTML = chh; $('chapelBox').dataset.html = chh; }
      // Pekárna: bake flour into bread
      $('bakeWrap').hidden = !bk;
      const flour = I.items.filter((it) => it.id === 'flour').length;
      const bh = !bk ? '' : `<div class="flow"><div class="card"><div class="ci">🌾</div><b>Mouka</b><small>máš ${flour}</small></div><div class="arrow">→ ${bk.bakeSec} s →</div><div class="card"><div class="ci">🍞</div><b>Chléb</b><small>na Tržišti za <b>${PB(Z.breadPrice)}</b></small></div></div>`
        + (bk.progress != null ? `<div class="crafting">🍞 Peču chléb ${(bk.done ?? 0) + 1} / ${(bk.done ?? 0) + flour} · ${Math.ceil((1 - bk.progress) * bk.bakeSec)} s ${bar(bk.progress)}</div>${bk.inside ? '' : '<p class="small">Vrať se do Pekárny, ať chléb dopeče.</p>'}`
          : `<button id="bakeGo" class="big" ${flour && bk.inside ? '' : 'disabled'}>${flour > 1 ? `Upéct všechnu mouku (${flour}×)` : 'Upéct chléb'}${flour ? '' : ' (nemáš mouku – kup ji na Tržišti)'}</button>`);
      if ($('bakeBox').dataset.html !== bh) { $('bakeBox').innerHTML = bh; $('bakeBox').dataset.html = bh; }
      $('libWrap').hidden = !inLib;
      const lh = !inLib ? '' : `<p class="small">${Z.library.heartHint ? 'Stará mapa Lesa ti ukázala, kde zhruba leží Srdce lesa 💚 (zelený čárkovaný kruh na mapě).' : 'Stará mapa Lesa: ukáže, kde zhruba leží Srdce lesa.'} Vyrobíš tu Lupu.</p>`;
      if ($('libBox').dataset.html !== lh) { $('libBox').innerHTML = lh; $('libBox').dataset.html = lh; }
      $('marketWrap').hidden = !mk;
      const baseOwned = I.items.filter((it) => (it.kind ?? 'base') === 'base');
      const bread = I.items.filter((it) => it.id === 'bread').length;
      // Trade: tap the items you give, tap what you want
      this.tradeSel = (this.tradeSel ?? []).filter((i) => baseOwned.some((it) => it.i === i));
      const allBase = I.all.filter((it) => (it.kind ?? 'base') === 'base' && !it.forest); // Dřevo and Houba only from the Les
      if (!allBase.some((it) => it.id === this.tradeGet)) this.tradeGet = allBase[0]?.id;
      this.marketGive = mk?.give ?? 2;
      const tradeOk = this.tradeSel.length === this.marketGive;
      const mh = !mk ? '' : `<div class="cards">
          <div class="card"><div class="ci">🌾</div><b>Mouka</b><small>${mk.drought ? 'teď ne – sucho' : 'za 1 surovinu z batohu'}</small></div>
          <div class="card"><div class="ci">🍞</div><b>Chléb</b><small>vykoupí za <b>${PB(mk.breadPrice)}</b>${mk.drought ? ' (sucho ×2)' : ''}${mk.dist ? ` · Pekárna ${mk.dist} m` : ''}</small></div></div>
        <p class="small">Mouku i chléb řešíš u předmětu v batohu (klepni nebo přetáhni na 🌾 / 💰).</p>`
        + (mk.drought ? '<p class="small">🌵 Sucho: výměna teď nejde.</p>' : `<h4>🔁 Výměna ${this.marketGive} → 1</h4><p class="small">Dáš (klepni na ${this.marketGive}):</p>
        <div class="tiles">${baseOwned.length ? baseOwned.map((it) => tile(it, `data-give="${it.i}"`, this.tradeSel.includes(it.i))).join('') : '<p class="small">Nemáš žádnou surovinu.</p>'}</div>
        <p class="small">Dostaneš:</p><div class="tiles">${allBase.map((it) => tile(it, `data-get="${esc(it.id)}"`, it.id === this.tradeGet)).join('')}</div>
        <button id="tradeGo" class="big" ${tradeOk ? '' : 'disabled'}>Vyměnit (${this.tradeSel.length}/${this.marketGive})</button>`);
      if ($('marketBox').dataset.html !== mh) { $('marketBox').innerHTML = mh; $('marketBox').dataset.html = mh; }

      // Backpack as slots: tap an item for what you can do with it here, or
      // drag it to another slot or onto an action (Vyhodit, Mouka, Prodat, Oltář).
      const acts = (it) => [
        mk && !mk.drought && (it.kind ?? 'base') === 'base' ? ['flour', '🌾 Vyměnit za mouku'] : null,
        mk && it.id === 'bread' ? ['sell', `💰 Prodat (+${PB(mk.breadPrice)})`] : null,
        hu && it.sell > 0 ? ['sell', `💰 Prodat trofej (+${PB(Math.round(it.sell * (hu.trophyMult ?? 1)))})`] : null,
        ch?.inside && !ch.bank ? ['bank', '🕯 Schovat u Oltáře'] : null,
        ['drop', '🗑 Vyhodit'],
      ].filter(Boolean);
      if (this.sel != null && !I.items[this.sel]) this.sel = null;
      const slots = Math.max(I.max ?? n, n);
      const S = I.items[this.sel];
      const shtml = (I.max != null ? `<p class="small bag ${full ? 'full' : ''}">🎒 Batoh: ${n} / ${I.max}${full ? ' – plný, další předmět propadne. Něco vyhoď nebo z toho něco vyrob.' : ''}</p>` : '')
        + `<div class="slots">${Array.from({ length: slots }, (_, k) => {
          const it = I.items[k];
          return it ? `<div class="slot has ${k === this.sel ? 'sel' : ''}" data-slot="${k}"><span class="ic">${esc(it.icon ?? '◆')}</span><b>${esc(it.name)}</b></div>`
            : `<div class="slot" data-slot="${k}"></div>`; }).join('')}</div>`
        + (S ? `<div class="itemAct"><p><b>${esc(S.icon ?? '')} ${esc(S.name)}</b> – ${esc(S.text ?? '')}</p><div class="row">${acts(S).map(([a, l]) => `<button data-act="${a}" data-i="${S.i}">${l}</button>`).join('')}</div></div>`
          : n ? '<p class="small">Klepni na předmět a uvidíš, co s ním můžeš udělat. Přetažením prstem ho přesuneš do jiného slotu, nebo na akci, která se při tažení objeví pod batohem.</p>'
          : '<p>Zatím nemáš nic. Suroviny získáš za chycený maják a za prozkoumanou indicii.</p>')
        + (M.forest?.dull ? '<p class="rate">⚒ Meč je po boji tupý. Naostří se sám, když vejdeš do Kovárny.</p>' : M.forest?.sword?.has ? `<p class="small">🗡 Meč je ostrý${M.forest.sword.left > 1 ? ` (ještě ${M.forest.sword.left} souboje)` : ''}.</p>` : '')
        + (M.forest?.dead ? '<p class="rate">💀 Jsi mrtvý: s předměty nic nezmůžeš, dokud nedojdeš k Oltáři 🕯.</p>' : '')
        + (n ? `<div class="dropRow">${[['drop', '🗑 Vyhodit'], ...(mk && !mk.drought ? [['flour', '🌾 Mouka']] : []), ...(mk || hu ? [['sell', '💰 Prodat']] : []), ...(ch?.inside && !ch.bank ? [['bank', '🕯 Oltář']] : [])].map(([a, l]) => `<div class="dropT" data-target="${a}">${l}</div>`).join('')}</div>` : '')
;
      for (const box of [$('invList'), $('zpInv')]) if (box && box.dataset.html !== shtml) { box.innerHTML = shtml; box.dataset.html = shtml; }
      this.itemKinds = I.items.map((it) => ({ id: it.id, kind: it.kind ?? 'base' }));
      // In the market, the hunters' lodge or the chapel the backpack shows in the panel on the map too
      if ($('zpInv')) $('zpInv').hidden = !(mk || hu || ch?.inside);

      const showForge = !!F && (F.inside || !!F.crafting);
      $('forgeWrap').hidden = !showForge;
      const here = (F?.recipes ?? []).filter((r) => r.inside || F.crafting?.r === r.i);
      const fh = !showForge ? ''
        : `<p class="small">${F.crafting && !F.crafting.inside ? `Vrať se do zóny ${esc(F.crafting.zoneName)}, ať můžeš výrobu dokončit.` : `Výroba trvá ${F.craftSec} s, musíš zůstat uvnitř.`}</p>
          ${F.crafting ? `<div class="crafting">⚒ Vyrábíš ${esc(F.crafting.makes?.icon ?? '')} ${esc(F.crafting.makes?.name ?? '')} · ${Math.ceil((1 - F.crafting.progress) * (F.craftSec ?? 20))} s ${bar(F.crafting.progress)}</div>` : ''}
          <div class="cards">${here.map((r) => `<div class="card ${r.ready ? 'ready' : ''}"><div class="ci">${esc(r.makes?.icon ?? '')}</div><b>${esc(r.makes?.name ?? '?')}</b><small>${esc(r.makes?.text ?? '')}</small>${needsHtml(r)}
            <button data-recipe="${r.i}" ${r.ready && r.inside && !F.crafting ? '' : 'disabled'}>⚒ Vyrobit</button></div>`).join('')}</div>`;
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
    const ids = ['huntWrap', 'chapelWrap', 'bakeWrap', 'libWrap', 'marketWrap', 'forgeWrap'];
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
