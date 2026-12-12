// UI for the lab mechanics in core/mech/: the Deník (journal) dialog with
// notes, yellow screen edge + vibration in contamination, vibration on a new
// outage. Reads view.lab.mech (see core/mech/index.js).
import { journalText } from '../core/mech/journal.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clock = (t) => new Date(t).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

export const MECH_LABELS = {
  outage: 'Porucha', contamination: 'Zamoření', journal: 'Deník (indicie jako zápisy)',
  paint: 'Vybarvování zón', inventory: 'Inventář, předměty a kovárna', boundary: 'Hranice hry',
};
export const MECH_HELP = {
  outage: 'V některé zóně vypukne porucha (⚠ červeně na mapě). Dojdi do ní do vypršení času a chvíli v ní zůstaň, tím ji opravíš. Když to nestihneš, přijdeš o body.',
  contamination: 'Některá zóna je zamořená radiací (☢ žlutozeleně na mapě). Dokud v ní stojíš, odečítají se ti body každou minutu a obrazovka bliká žlutě. Zóna v té době nedává žádné body.',
  journal: 'Každá prozkoumaná indicie nebo místo se zapíše do Deníku (tlačítko Deník dole). Můžeš si tam psát i vlastní poznámky.',
  paint: 'Na začátku jsou všechny zóny nevybarvené. Kudy v zóně projdeš, tam se vybarví. Za každých 10 % zóny dostaneš body a za skoro celou vybarvenou zónu bonus. Kolik procent máš, ukazuje 🎨 pod názvem zóny.',
  inventory: 'Předměty vidíš v liště nad tlačítky (klepnutím otevřeš inventář 🎒). Získáš je za chycený maják, za opravenou poruchu nebo kódem (kód = jméno předmětu, např. MEČ). V Kovárně (⚒ na mapě) z nich vykuješ silnější předměty.',
  boundary: 'Červená přerušovaná čára je hranice hry. Když ji překročíš, obrazovka tě upozorní. Majáky se objevují jen uvnitř.',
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
    $('tools').insertAdjacentHTML('beforebegin', '<button id="invBar" hidden aria-label="Inventář"></button>');
    document.body.insertAdjacentHTML('beforeend', `<dialog id="inventory"><h2>🎒 Inventář</h2><div id="invList"></div>
      <h3>⚒ Kovárna</h3><div id="forgeBox"></div><button data-close>Zavřít</button></dialog>`);
    $('invBar').addEventListener('click', () => $('inventory').showModal());
    $('forgeBox').addEventListener('click', (e) => { const b = e.target.closest('[data-recipe]'); if (b) send({ type: 'lab:craft', recipe: Number(b.dataset.recipe) }); });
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

    // Inventory
    $('invBar').hidden = !M.inventory;
    if (M.inventory) {
      const I = M.inventory;
      const slots = 6;
      const icons = I.items.map((it) => `<span class="slot full" title="${esc(it.name)}">${esc(it.icon ?? '◆')}</span>`);
      while (icons.length < slots) icons.push('<span class="slot"></span>');
      const bar = `<span class="lbl">🎒</span>${icons.join('')}${I.zoneRate !== 1 ? `<span class="rate">×${esc(I.zoneRate)}</span>` : ''}${I.forge?.inside ? '<span class="forge">⚒ kovat</span>' : ''}`;
      if ($('invBar').dataset.html !== bar) { $('invBar').innerHTML = bar; $('invBar').dataset.html = bar; }

      const how = { base: 'za chycený maják nebo kódem', part: 'za opravenou poruchu nebo kódem', crafted: 'jen v kovárně' };
      const card = (it) => `<div class="item ${it.count ? '' : 'missing'}"><span class="ic">${esc(it.icon ?? '◆')}</span><b>${esc(it.name)}${it.count > 1 ? ` ×${it.count}` : ''}</b>
          <small>${esc(it.text ?? '')}</small>${it.count ? '' : `<small class="dim">získáš ${how[it.kind ?? 'base'] ?? ''}</small>`}</div>`;
      const group = (kind, title) => { const list = I.all.filter((it) => (it.kind ?? 'base') === kind); return list.length ? `<h4>${title}</h4><div class="inv">${list.map(card).join('')}</div>` : ''; };
      const html = group('base', 'Základní předměty') + group('part', 'Díly z oprav') + group('crafted', 'Z kovárny')
        + (I.zoneRate !== 1 ? `<p class="rate">Teď získáváš v zónách body <b>×${esc(+I.zoneRate.toFixed(2))}</b>.</p>` : '');
      if ($('invList').dataset.html !== html) { $('invList').innerHTML = html; $('invList').dataset.html = html; }

      const F = I.forge;
      const fh = !F ? '<p class="small">Kovárna není nastavená.</p>'
        : `<p class="small">${F.inside ? '✓ Jsi v kovárně. Vyber, co chceš vykovat (trvá ' + F.craftSec + ' s, musíš zůstat uvnitř).' : 'Kovat můžeš jen v kovárně (⚒ oranžová zóna na mapě).'}</p>
          ${F.crafting ? `<div class="crafting">⚒ Kuješ ${esc(F.crafting.makes?.icon ?? '')} ${esc(F.crafting.makes?.name ?? '')}… <div class="bar"><i style="width:${Math.round(F.crafting.progress * 100)}%"></i></div></div>` : ''}
          ${F.recipes.map((r) => `<div class="recipe ${r.ready ? 'ready' : ''}"><span>${esc(r.makes?.icon ?? '')} <b>${esc(r.makes?.name ?? '?')}</b> = ${r.needs.map((n) => `${esc(n.icon ?? '')} ${esc(n.name)}`).join(' + ')}</span>
            <button data-recipe="${r.i}" ${r.ready && F.inside && !F.crafting ? '' : 'disabled'}>Kovat</button></div>`).join('')}`;
      if ($('forgeBox').dataset.html !== fh) { $('forgeBox').innerHTML = fh; $('forgeBox').dataset.html = fh; }
    }

    // Journal
    if (M.journal) {
      const items = M.journal.map((e) => e.kind === 'note'
        ? `<li class="note"><div class="meta"><span>${clock(e.t)} · poznámka</span><button class="del" data-t="${e.t}">Smazat</button></div>${esc(e.text)}</li>`
        : `<li><div class="meta"><span>${clock(e.t)} · ${e.kind === 'place' ? 'místo' : 'indicie'}</span></div><b>${esc(e.title)}</b><br>${esc(e.text)}</li>`).join('') || '<li>Zatím prázdný. Prozkoumej první místo.</li>';
      if ($('journalList').dataset.html !== items) { $('journalList').innerHTML = items; $('journalList').dataset.html = items; }
    }
  }

  // Clue card text: the journal entry (lab.json "journal") while the journal is on.
  clueBody(state, view) {
    if (!view.lab?.mech?.journal || !view.focus) return null;
    return `<p class="jtext">${esc(journalText(this.game, view.focus.id))}</p><p class="small">📖 Zapsáno do Deníku.</p>`;
  }
}
