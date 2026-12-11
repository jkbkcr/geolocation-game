// Status bar, Investigate button, reveal card, clue list and menu.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Panel {
  constructor(game, { onInvestigate, onReset, onClearTrail }) {
    this.game = game;
    this.focusId = null;
    $('investigate').addEventListener('click', () => this.focusId && onInvestigate(this.focusId));
    $('cluesBtn').addEventListener('click', () => $('clues').showModal());
    $('menuBtn').addEventListener('click', () => $('menu').showModal());
    $('redBtn').addEventListener('click', () => {
      document.body.classList.toggle('red');
      localStorage.setItem('geogame:red', document.body.classList.contains('red') ? '1' : '');
    });
    if (localStorage.getItem('geogame:red')) document.body.classList.add('red');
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

  setSource(name, error) {
    $('src').textContent = name;
    $('src').className = error ? 'warn' : '';
    if (error) $('hint').textContent = error;
  }

  update(state, view) {
    const pos = state.position;
    const acc = $('acc');
    acc.textContent = pos ? `±${Math.round(pos.accuracy)} m` : '–';
    acc.className = pos && pos.accuracy > 40 ? 'warn' : '';

    const zones = view.activeZones.map((id) => this.game.zones.find((z) => z.id === id).name);
    $('zone').textContent = zones.length ? zones.join(', ') : 'mimo zóny';
    $('count').textContent = `${view.found.length}/${view.total}`;

    const btn = $('investigate'), hint = $('hint'), reveal = $('reveal');
    const f = view.focus;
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
    } else {
      btn.disabled = true; btn.textContent = 'Prozkoumáno';
      const clue = view.found.find((c) => c.id === f.id);
      hint.textContent = '';
      reveal.innerHTML = `<h3>${esc(clue.title)}</h3>${esc(clue.text)}`;
      reveal.hidden = false;
    }

    $('clueList').innerHTML = view.found.length
      ? view.found.map((c) => `<li><b>${esc(c.title)}</b><br>${esc(c.text)}</li>`).join('')
      : '<li>Zatím nic.</li>';
  }
}
