// Status bar, Investigate button, reveal card, clue list and menu.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Every dialog: a ✕ in the top right corner that stays visible while you
// scroll, and it always opens scrolled to the top.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.__xclose) {
  const show = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.__xclose = true;
  HTMLDialogElement.prototype.showModal = function () {
    if (!this.querySelector(':scope > .xclose')) {
      const b = document.createElement('button');
      b.className = 'xclose'; b.type = 'button'; b.textContent = '✕'; b.setAttribute('aria-label', 'Zavřít');
      b.addEventListener('click', () => this.close());
      this.prepend(b);
    }
    show.call(this);
    this.scrollTop = 0;
    requestAnimationFrame(() => { this.scrollTop = 0; });
  };
}

export class Panel {
  constructor(game, { onInvestigate, onReset, onClearTrail }) {
    this.game = game;
    this.clueBody = null; // optional (state, view) => html for the card body (lab clue types)
    this.focusId = null;
    // Closed clue cards (UI only; the clue stays in the Indicie list)
    this.dismissKey = `geogame:${game.id}:dismissed`;
    this.dismissed = new Set(JSON.parse(localStorage.getItem(this.dismissKey) || '[]'));
    $('reveal').addEventListener('click', (e) => {
      if (!e.target.closest('.close')) return;
      this.dismissed.add(this.shownId);
      localStorage.setItem(this.dismissKey, JSON.stringify([...this.dismissed]));
      this.last && this.update(...this.last);
    });
    $('investigate').addEventListener('click', () => this.focusId && onInvestigate(this.focusId));
    $('cluesBtn').addEventListener('click', () => $('clues').showModal());
    $('menuBtn').addEventListener('click', () => $('menu').showModal());
    localStorage.removeItem('geogame:red'); // red mode was removed
    for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());
    $('clearTrail').addEventListener('click', () => { onClearTrail(); $('menu').close(); });
    // Two-tap confirm instead of a blocking confirm() dialog
    const reset = $('reset');
    reset.addEventListener('click', () => {
      if (!reset.classList.contains('armed')) {
        reset.classList.add('armed'); reset.textContent = 'Opravdu smazat? Klepni znovu';
        setTimeout(() => { reset.classList.remove('armed'); reset.textContent = 'Smazat veškerý postup'; }, 4000);
        return;
      }
      onReset(); reset.classList.remove('armed'); reset.textContent = 'Smazat veškerý postup'; $('menu').close();
    });
  }

  // Location source in the status bar. `waiting`: no fix from this source yet.
  setSource(name, { error = null, waiting = false } = {}) {
    this.gpsError = error;
    this.gpsWaiting = waiting;
    $('src').textContent = error ? `${name}!` : waiting ? `${name}…` : name;
    $('src').className = error || waiting ? 'warn' : '';
    this.last && this.update(...this.last);
  }

  update(state, view) {
    this.last = [state, view];
    if (!state.investigations || !Object.keys(state.investigations).length) this.dismissed.clear();
    const pos = state.position;
    const acc = $('acc');
    acc.textContent = pos ? `±${Math.round(pos.accuracy)} m` : '–';
    acc.className = pos && pos.accuracy > 40 ? 'warn' : '';

    const zones = view.activeZones.map((id) => this.game.zones.find((z) => z.id === id).name);
    $('zone').textContent = zones.length ? zones.join(', ') : 'mimo zóny';
    $('count').textContent = `${view.found.length}/${view.total}`;

    const btn = $('investigate'), hint = $('hint'), reveal = $('reveal');
    const f = view.focus;
    if (this.gpsError || this.gpsWaiting) acc.textContent = '–';
    this.focusId = f?.id ?? null;
    btn.classList.remove('pending');
    if (!f) {
      btn.disabled = true; btn.textContent = 'Prozkoumat';
      hint.textContent = pos && pos.accuracy > 40 ? 'Slabý signál GPS…' : 'Hledej místo k prozkoumání…';
      reveal.hidden = true;
    } else if (f.status === 'none') {
      btn.disabled = !f.canInvestigate; btn.textContent = 'Prozkoumat';
      hint.textContent = 'Tady něco je!';
      reveal.hidden = true;
    } else if (f.status === 'pending') {
      btn.disabled = true; btn.classList.add('pending');
      btn.textContent = `Zkoumám… ${Math.ceil(f.remainingMs / 1000)} s`;
      hint.textContent = f.title;
      reveal.hidden = true;
    } else if (this.dismissed.has(f.id)) {
      btn.disabled = true; btn.textContent = 'Prozkoumáno';
      hint.textContent = 'Indicii najdeš v seznamu Indicie.';
      reveal.hidden = true;
    } else {
      btn.disabled = true; btn.textContent = 'Prozkoumáno';
      const clue = view.found.find((c) => c.id === f.id);
      hint.textContent = '';
      this.shownId = f.id;
      const body = this.clueBody?.(state, view) ?? esc(clue.text);
      const html = `<button class="close" aria-label="Zavřít">✕</button><h3>${esc(clue.title)}</h3>${body}`;
      // Only touch the DOM when the content changes (keeps typed answers)
      if (reveal.dataset.html !== html) { reveal.innerHTML = html; reveal.dataset.html = html; }
      reveal.hidden = false;
    }

    // Lab hides the Prozkoumat button while there is nothing to investigate
    document.body.classList.toggle('noclue', !f && !this.gpsError && !this.gpsWaiting);
    if (this.gpsError) hint.textContent = this.gpsError;
    else if (this.gpsWaiting && !f) hint.textContent = 'Čekám na polohu z GPS…';

    $('clueList').innerHTML = view.found.length
      ? view.found.map((c) => `<li><b>${esc(c.title)}</b><br>${esc(c.text)}</li>`).join('')
      : '<li>Zatím nic.</li>';
  }
}
