// UI for the lab mechanics in core/mech/: the Deník (journal) dialog with
// notes, yellow screen edge + vibration in contamination, vibration on a new
// outage. Reads view.lab.mech (see core/mech/index.js).
import { journalText } from '../core/mech/journal.js';
import { recipeText } from '../core/mech/inventory.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clock = (t) => new Date(t).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

export const MECH_LABELS = {
  outage: 'Porucha', contamination: 'Zamoření', journal: 'Deník (indicie jako zápisy)',
  paint: 'Vybarvování zón', inventory: 'Inventář, předměty a kovárna', boundary: 'Hranice hry',
};
export const MECH_HELP = {
  outage: 'V některé zóně vypukne porucha (⚠ červeně na mapě). Dojdi do ní do vypršení času a chvíli v ní zůstaň, tím ji opravíš. Když to nestihneš, přijdeš o body.',
  contamination: 'Některá zóna je zamořená radiací (☢ žlutozeleně na mapě). Dokud v ní stojíš, odečítají se ti body každou minutu a obrazovka bliká žlutě. Zóna v té době nedává žádné body. Plynová maska tě ochrání a zóna ti pak dál dává body.',
  journal: 'Každá prozkoumaná indicie nebo místo se zapíše do Deníku (tlačítko Deník dole). Můžeš si tam psát i vlastní poznámky.',
  paint: 'Na začátku jsou všechny zóny nevybarvené. Kudy v zóně projdeš, tam se vybarví. Za každý vybarvený kousek dostaneš body (velké zóny dají víc) a za skoro celou vybarvenou zónu bonus. Kolik procent máš, ukazuje 🎨 pod názvem zóny.',
  inventory: 'Předměty najdeš pod tlačítkem Inventář dole. Získáš je za chycený maják (jen někdy), za opravenou poruchu nebo kódem (kód = jméno předmětu, např. MEČ). Do batohu se vejde 5 věcí. V Kovárně (⚒ na mapě) z nich vykuješ silnější předměty; některé recepty znáš hned, další ti prozradí indicie. Svítilna a Rádio běží na baterii (20 min), novou baterii vyměníš v Inventáři.',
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
      <div id="forgeWrap" hidden><h3>⚒ Kovárna</h3><div id="forgeBox"></div></div><button data-close>Zavřít</button></dialog>`);
    $('invBtn').addEventListener('click', () => $('inventory').showModal());
    $('forgeBox').addEventListener('click', (e) => { const b = e.target.closest('[data-recipe]'); if (b) send({ type: 'lab:craft', recipe: Number(b.dataset.recipe) }); });
    // Item buttons: new battery, throw away (two taps)
    $('invList').addEventListener('click', (e) => {
      const r = e.target.closest('[data-recharge]');
      if (r) { send({ type: 'lab:recharge', index: Number(r.dataset.recharge) }); return; }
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
      $('invBtn').classList.toggle('forge', !!F?.inside);
      const full = I.max != null && n >= I.max;
      const html = (I.max != null ? `<p class="small bag ${full ? 'full' : ''}">🎒 Batoh: ${n} / ${I.max}${full ? ' – plný, další předmět propadne. Něco vyhoď nebo vykuj.' : ''}</p>` : '')
        + (n
        ? `<div class="inv">${I.items.map((it) => `<div class="item ${it.works ? '' : 'dead'}"><span class="ic">${esc(it.icon ?? '◆')}</span><b>${esc(it.name)}</b><small>${esc(it.text ?? '')}</small>`
          + (it.battery ? `<small class="bat">${it.works ? `🔋 ${it.chargeMin} min` : '🪫 vybitá'}</small>${I.batteries > (it.id === 'battery' ? 1 : 0) && it.chargeMin < it.battery ? `<button data-recharge="${it.i}">Vyměnit baterii</button>` : ''}` : '')
          + `<button class="drop" data-drop="${it.i}">Vyhodit</button></div>`).join('')}</div>`
        : '<p>Zatím nemáš žádný předmět. Získáš je za chycený maják (jen někdy), za opravenou poruchu nebo kódem od rozhodčího.</p>')
        + (I.zoneRate !== 1 ? `<p class="rate">Teď získáváš v zónách body <b>×${esc(+I.zoneRate.toFixed(2))}</b>.</p>` : '');
      if ($('invList').dataset.html !== html) { $('invList').innerHTML = html; $('invList').dataset.html = html; }

      const showForge = !!F && (F.inside || !!F.crafting);
      $('forgeWrap').hidden = !showForge;
      const fh = !showForge ? ''
        : `<p class="small">${F.inside ? `Jsi v kovárně. Vyber, co chceš vykovat (trvá ${F.craftSec} s, musíš zůstat uvnitř).` : 'Vrať se do kovárny, ať můžeš kování dokončit.'}</p>
          ${F.crafting ? `<div class="crafting">⚒ Kuješ ${esc(F.crafting.makes?.icon ?? '')} ${esc(F.crafting.makes?.name ?? '')}… <div class="bar"><i style="width:${Math.round(F.crafting.progress * 100)}%"></i></div></div>` : ''}
          ${F.recipes.map((r) => !r.known
            ? `<div class="recipe unknown"><span>❓ <b>Neznámý recept</b> – odhalí ho indicie ${esc(r.clue ?? '')}</span></div>`
            : `<div class="recipe ${r.ready ? 'ready' : ''}"><span>${esc(r.makes?.icon ?? '')} <b>${esc(r.makes?.name ?? '?')}</b> = ${r.needs.map((x) => `${esc(x.icon ?? '')} ${esc(x.name)}`).join(' + ')}</span>
            <button data-recipe="${r.i}" ${r.ready && F.inside && !F.crafting ? '' : 'disabled'}>Kovat</button></div>`).join('')}`;
      if ($('forgeBox').dataset.html !== fh) { $('forgeBox').innerHTML = fh; $('forgeBox').dataset.html = fh; }
    }

    // Journal
    if (M.journal) {
      const items = M.journal.map((e) => e.kind === 'note'
        ? `<li class="note"><div class="meta"><span>${clock(e.t)} · poznámka</span><button class="del" data-t="${e.t}">Smazat</button></div>${esc(e.text)}</li>`
        : `<li><div class="meta"><span>${clock(e.t)} · ${e.kind === 'place' ? 'místo' : 'indicie'}</span></div><b>${esc(e.title)}</b><br>${esc(e.text)}${e.recipe ? `<div class="recipeNote">⚒ ${esc(e.recipe)}</div>` : ''}</li>`).join('') || '<li>Zatím prázdný. Prozkoumej první místo.</li>';
      if ($('journalList').dataset.html !== items) { $('journalList').innerHTML = items; $('journalList').dataset.html = items; }
    }
  }

  // Clue card text: the journal entry (lab.json "journal") while the journal is on.
  // A clue that reveals a recipe says so (also without the journal).
  clueBody(state, view) {
    if (!view.focus) return null;
    const M = view.lab?.mech;
    const rec = M?.inventory ? recipeText(this.game, view.focus.id) : null;
    const recHtml = rec ? `<p class="recipeNote">⚒ ${esc(rec)} – teď ho můžeš vykovat v Kovárně.</p>` : '';
    if (!M?.journal) return rec ? `${esc(view.found.find((c) => c.id === view.focus.id)?.text ?? '')}${recHtml}` : null;
    return `<p class="jtext">${esc(journalText(this.game, view.focus.id))}</p>${recHtml}<p class="small">📖 Zapsáno do Deníku.</p>`;
  }
}
