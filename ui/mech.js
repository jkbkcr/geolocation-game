// UI for the lab mechanics in core/mech/: outage + contamination alerts,
// the Deník (journal) dialog with notes, and a notice when a code unlocks a
// new place. Reads view.lab.mech (see core/mech/index.js).
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const clock = (t) => new Date(t).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

export const MECH_LABELS = {
  outage: 'Porucha', contamination: 'Zamoření', journal: 'Deník (indicie jako zápisy)',
};
export const MECH_HELP = {
  outage: 'V některé zóně vypukne porucha (⚠ červeně na mapě). Dojdi do ní do vypršení času a chvíli v ní zůstaň, tím ji opravíš. Když to nestihneš, přijdeš o body.',
  contamination: 'Některá zóna je zamořená radiací (☢ žlutozeleně na mapě). Dokud v ní stojíš, odečítají se ti body každou minutu a obrazovka bliká žlutě. Zóna v té době nedává žádné body.',
  journal: 'Každá prozkoumaná indicie nebo místo se zapíše do Deníku (tlačítko Deník dole). Můžeš si tam psát i vlastní poznámky.',
};

export class MechUI {
  constructor(game, send) {
    this.game = game; this.send = send;
    document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="ui/mech.css">');
    const anchor = $('labmsg') ?? $('status');
    anchor.insertAdjacentHTML('afterend', '<div id="mechAlerts"></div>');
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
    // The Indicie button becomes Deník while the journal is on.
    $('cluesBtn').addEventListener('click', (e) => {
      if (!this.journalOn) return;
      e.stopImmediatePropagation(); $('clues').close?.();
      $('journal').showModal();
    }, true);
    this.seenPlaces = null;
  }

  update(state, view) {
    const M = view.lab?.mech;
    if (!M) return;
    this.journalOn = !!M.journal;
    $('cluesBtn').textContent = M.journal ? 'Deník' : 'Indicie';
    const running = view.lab.status === 'running';

    // Alerts
    const html = [];
    const O = running && M.outage;
    if (O?.active) {
      html.push(`<div class="malert outage">⚠ <b>Porucha: ${esc(O.zoneName)}</b> – dojdi tam do ${mmss(O.endsInMs)}, jinak −${O.penalty} b.
        ${O.progress > 0 ? `<div class="bar"><i style="width:${Math.round(O.progress * 100)}%"></i></div><small>Opravuješ… zůstaň v zóně.</small>` : ''}</div>`);
    } else if (O?.justFixed) html.push('<div class="malert ok">✓ Porucha opravena.</div>');
    const C = running && M.contamination;
    if (C?.inside) html.push(`<div class="malert contam inside">☢ ZAMOŘENÁ ZÓNA: ${esc(C.insideName)}!<small>Ztrácíš ${C.perMinute} b za minutu. Odejdi! (ztraceno celkem ${C.lost} b)</small></div>`);
    else if (C?.zones.length) html.push(`<div class="malert contam">☢ Zamořeno: ${esc(C.names.join(', '))} – ještě ${mmss(C.endsInMs)}</div>`);
    const out = html.join('');
    if ($('mechAlerts').dataset.html !== out) { $('mechAlerts').innerHTML = out; $('mechAlerts').dataset.html = out; }
    document.body.classList.toggle('contaminated', !!C?.inside);

    // Vibrate: a new outage once, contamination every 15 s while inside
    if (O?.active && this.lastOutage !== O.id) { this.lastOutage = O.id; navigator.vibrate?.([400, 150, 400, 150, 400]); }
    if (C?.inside && Date.now() - (this.lastBuzz ?? 0) > 15000) { this.lastBuzz = Date.now(); navigator.vibrate?.([100, 60, 100, 60, 100, 60, 100]); }

    // New place unlocked by a code
    const places = M.places ?? [];
    if (this.seenPlaces && places.length > this.seenPlaces) {
      const p = places[places.length - 1];
      this.toast(`📍 Na mapě se objevilo nové místo: <b>${esc(p.title)}</b>. Dojdi tam a prozkoumej ho.`);
    }
    this.seenPlaces = places.length;

    // Journal
    if (M.journal) {
      const items = M.journal.map((e) => e.kind === 'note'
        ? `<li class="note"><div class="meta"><span>${clock(e.t)} · poznámka</span><button class="del" data-t="${e.t}">Smazat</button></div>${esc(e.text)}</li>`
        : `<li><div class="meta"><span>${clock(e.t)} · ${e.kind === 'place' ? 'místo' : 'indicie'}</span></div><b>${esc(e.title)}</b><br>${esc(e.text)}</li>`).join('') || '<li>Zatím prázdný. Prozkoumej první místo.</li>';
      if ($('journalList').dataset.html !== items) { $('journalList').innerHTML = items; $('journalList').dataset.html = items; }
    }
  }

  toast(html) {
    $('mechToast')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div id="mechToast">${html}</div>`);
    navigator.vibrate?.([200, 100, 200]);
    const t = $('mechToast');
    t.addEventListener('click', () => t.remove());
    setTimeout(() => t.remove(), 6000);
  }
}
