// Lab (test version) UI: only created when the app is opened with ?lab.
// Adds a status bar, message banner, code entry, menu switches, and
// rewrites the clue card for riddles / fake clues / code words.
import { MECHANICS, labClue } from '../core/lab.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

const LABELS = {
  dark: 'Zhasínání zón', fog: 'Mlha (vidíš jen okolí)', score: 'Body za čas v zónách',
  beacon: 'Putující maják', clues: 'Hádanky, falešné stopy, kódová slova',
  codes: 'Zadávání kódů (rozhodčí, žetony)', messages: 'Zprávy od vedoucího',
};

export class LabUI {
  constructor(game, send) {
    this.game = game;
    this.send = send;
    this.seenKey = `geogame:${game.id}:labmsg`;
    this.seen = new Set(JSON.parse(localStorage.getItem(this.seenKey) || '[]'));
    document.body.classList.add('lab');

    $('status').insertAdjacentHTML('afterend', '<div id="labbar"></div><div id="labmsg" hidden></div>');
    $('investigate').insertAdjacentHTML('afterend',
      '<form id="labcode" hidden><input id="labcodeIn" placeholder="Kód od rozhodčího / ze žetonu" autocomplete="off" autocapitalize="characters"><button>OK</button></form><div id="labcodeMsg"></div>');
    $('menu').querySelector('h2').insertAdjacentHTML('afterend', `
      <section id="labmenu"><h3>Lab – testovací mechaniky</h3>
        <button id="labStart">Spustit testovací hru</button>
        ${MECHANICS.map((m) => `<label><input type="checkbox" data-m="${m}"> ${LABELS[m]}</label>`).join('')}
      </section>`);

    $('labStart').addEventListener('click', () => {
      this.seen.clear(); this.saveSeen();
      send({ type: 'lab:start' }); $('menu').close();
    });
    for (const cb of document.querySelectorAll('#labmenu input')) {
      cb.addEventListener('change', () => send({ type: 'lab:toggle', mechanic: cb.dataset.m, on: cb.checked }));
    }
    $('labmsg').addEventListener('click', (e) => {
      if (!e.target.closest('.close')) return;
      this.seen.add(this.msgId); this.saveSeen(); this.update(...this.last);
    });
    $('labcode').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $('labcodeIn').value.trim();
      if (!code) return;
      const before = this.last?.[1].lab.codesFound.length ?? 0;
      send({ type: 'lab:code', code });
      const after = this.last?.[1].lab.codesFound;
      $('labcodeMsg').textContent = after && after.length > before
        ? `✓ ${after[after.length - 1].message ?? 'Kód přijat.'} (+${after[after.length - 1].points ?? 0} b)`
        : '✗ Neplatný nebo už použitý kód.';
      $('labcodeIn').value = '';
      setTimeout(() => { $('labcodeMsg').textContent = ''; }, 6000);
    });
    $('reveal').addEventListener('submit', (e) => {
      if (!e.target.matches('.riddle')) return;
      e.preventDefault();
      send({ type: 'lab:answer', pointId: e.target.dataset.id, answer: e.target.querySelector('input').value });
    });
  }

  // Card body for riddles / fake clues / code words (called by Panel).
  clueBody(state, view) {
    const id = view.focus?.id;
    const clue = id && labClue(state, this.game, id);
    if (!clue) return null;
    if (clue.type === 'riddle') {
      return clue.solved ? `${esc(clue.question)}<p class="ok">✓ Správně!</p>`
        : `${esc(clue.question)}<form class="riddle" data-id="${id}"><input placeholder="Odpověď" autocomplete="off"><button>Odeslat</button></form>${clue.attempts ? `<p class="bad">✗ Špatně (${clue.attempts}×)</p>` : ''}`;
    }
    if (clue.type === 'fake') return esc(clue.text);
    if (clue.type === 'codeword') return `${esc(clue.text ?? '')}<p>Kódové slovo: <b class="word">${esc(clue.word)}</b></p>`;
    return null;
  }

  saveSeen() { localStorage.setItem(this.seenKey, JSON.stringify([...this.seen])); }

  update(state, view) {
    this.last = [state, view];
    const L = view.lab;
    for (const cb of document.querySelectorAll('#labmenu input')) cb.checked = !!L.enabled[cb.dataset.m];
    $('labStart').textContent = L.started ? 'Restartovat testovací hru' : 'Spustit testovací hru';

    // Status bar
    const bits = [];
    if (!L.started) bits.push('Lab: ⋯ › Spustit testovací hru');
    else {
      bits.push(`⏱ ${mmss(L.elapsedMs)}`);
      if (L.score != null) bits.push(`<b>${L.score} b</b>`);
      if (L.nextDark) bits.push(`${esc(L.nextDark.zone)} zhasne za ${mmss(L.nextDark.inMs)}`);
      if (L.beacon) bits.push(`maják se přesune za ${mmss(L.beacon.movesInMs)}`);
    }
    $('labbar').innerHTML = bits.join(' · ');

    // Messages: newest unseen one
    const msg = [...L.messages].reverse().find((m) => !this.seen.has(m.id));
    this.msgId = msg?.id;
    $('labmsg').hidden = !msg;
    if (msg) {
      if ($('labmsg').dataset.id !== msg.id) navigator.vibrate?.([200, 100, 200]);
      $('labmsg').dataset.id = msg.id;
      $('labmsg').innerHTML = `<button class="close" aria-label="Zavřít">✕</button>📣 ${esc(msg.text)}`;
    }

    // Code entry
    $('labcode').hidden = !(L.started && L.enabled.codes);

    // Locked (dark) clue
    if (view.focus?.locked && view.focus.status === 'none') $('hint').textContent = 'Tahle zóna už zhasla – indicie je zamčená.';

    // Journal in the clue list
    if (L.journal.length || L.codesFound.length) {
      $('clueList').insertAdjacentHTML('beforeend', `<li class="journal"><b>Deník</b><br>
        ${L.journal.map((j) => `Kódové slovo z „${esc(j.title)}“: <b>${esc(j.word)}</b>`).join('<br>')}
        ${L.codesFound.length ? `<br>Kódy: ${L.codesFound.map((c) => esc(c.label)).join(', ')}` : ''}</li>`);
    }
  }
}
