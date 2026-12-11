// Lab (test version) UI: only created when the app is opened with ?lab.
// Adds a status bar, message banner, code entry, menu switches, and
// rewrites the clue card for riddles / fake clues / code words.
import { MECHANICS, labClue } from '../core/lab.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// What each mechanic does, shown on the start screen and in the ? help.
const HELP = {
  dark: 'Každých 20 minut jedna zóna na 10 minut zhasne a pak se zase rozsvítí. Zhasnutá zóna je šedá, nedává body a její indicie jsou zamčené. Žlutý řádek ukazuje, která zhasne příště.',
  fog: 'Mapa je černá. Vidíš jen okolí kolem sebe a místa, kudy jsi už prošel.',
  score: 'Body (nahoře ve žlutém řádku): 1 bod za každou minutu v zóně, 10 za indicii, 15 za vyřešenou hádanku.',
  beacon: 'Oranžový kruh ✦ na mapě se každých 5 minut přesune jinam. Kdo v něm stojí ve chvíli přesunu, dostane 20 bodů. Tlačítkem „Přesunout maják teď“ v menu ⋯ ho můžeš přesunout hned.',
  clues: 'Některé indicie jsou hádanky (napiš odpověď), jedna je falešná a některé dají kódové slovo do Deníku (tlačítko Indicie).',
  codes: 'Dole je tlačítko Kód. Klepni na něj a napiš kód, který dal rozhodčí nebo je na žetonu. Každý kód platí jednou. Testovací kódy: SVETLO, TICHO, ZETON.',
  messages: 'Občas vyskočí zpráva od vedoucího hry (telefon zavibruje). Zavřeš ji křížkem.',
};

const LABELS = {
  dark: 'Zhasínání zón', fog: 'Mlha (vidíš jen okolí)', score: 'Body za čas v zónách',
  beacon: 'Putující maják', clues: 'Hádanky, falešné stopy, kódová slova',
  codes: 'Zadávání kódů (rozhodčí, žetony)', messages: 'Zprávy od vedoucího',
};

export class LabUI {
  constructor(game, send, { requestGps } = {}) {
    this.game = game;
    this.send = send;
    this.requestGps = requestGps;
    this.seenKey = `geogame:${game.id}:labmsg`;
    this.seen = new Set(JSON.parse(localStorage.getItem(this.seenKey) || '[]'));
    document.body.classList.add('lab');

    $('status').insertAdjacentHTML('afterend', '<div id="labbar"><span id="labinfo"></span><button id="labHelpBtn" aria-label="Nápověda">?</button></div><div id="labmsg" hidden></div>');
    const helpList = MECHANICS.map((m) => `<li><b>${LABELS[m]}</b><br>${HELP[m]}</li>`).join('');
    document.body.insertAdjacentHTML('beforeend', `
      <dialog id="labintro">
        <h2>Testovací verze hry</h2>
        <p>Tady si můžeš vyzkoušet nové herní mechaniky. Běžná hra se tím nijak nemění.</p>
        <ol class="steps">
          <li>Zadej <b>kód ze zahájení</b> (při testu: NOC), nebo klepni na <b>Začít test</b>. Zapnou se všechny mechaniky a Chrome se zeptá na polohu – <b>povol ji</b>.</li>
          <li>Nahoře uvidíš <b>GPS</b> (skutečná poloha). Klepnutím na GPS/SIM přepneš na simulaci a zpět.</li>
          <li>Žlutý řádek ukazuje čas, body a co se stane dál. <b>?</b> vpravo vysvětlí vše znovu.</li>
          <li>Kód od rozhodčího nebo ze žetonu zadáš tlačítkem <b>Kód</b> dole.</li>
          <li>Hru pozastavíš, ukončíš nebo spustíš znovu v ⋯ › Lab. Tam taky vypneš jednotlivé mechaniky.</li>
        </ol>
        <form id="labStartCode"><input id="labStartCodeIn" placeholder="Kód ze zahájení hry" autocomplete="off" autocapitalize="characters"><button>Spustit</button></form>
        <p id="labStartCodeMsg" class="small"></p>
        <p class="small">Nebo bez kódu:</p>
        <button id="labGo" class="big">Začít test</button>
        <details><summary>Co která mechanika dělá</summary><ul class="help">${helpList}</ul></details>
        <button data-close>Jen se rozhlédnout</button>
      </dialog>
      <dialog id="labhelp"><h2>Jak to funguje</h2><ul class="help">${helpList}</ul><button data-close>Zavřít</button></dialog>`);
    for (const b of document.querySelectorAll('#labintro [data-close], #labhelp [data-close]')) b.addEventListener('click', () => b.closest('dialog').close());
    $('labHelpBtn').addEventListener('click', () => (this.last?.[1].lab.started ? $('labhelp') : $('labintro')).showModal());
    const begin = (action) => {
      const before = this.last?.[0].lab?.startedAt;
      send(action);
      if (this.last?.[0].lab?.startedAt == null || this.last[0].lab.startedAt === before) return false;
      for (const m of MECHANICS) send({ type: 'lab:toggle', mechanic: m, on: true });
      this.seen.clear(); this.saveSeen();
      this.requestGps?.();   // inside the tap, so Chrome shows its location question
      $('labintro').close();
      return true;
    };
    $('labGo').addEventListener('click', () => begin({ type: 'lab:start' }));
    $('labStartCode').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!begin({ type: 'lab:startCode', code: $('labStartCodeIn').value })) $('labStartCodeMsg').textContent = '✗ Špatný kód.';
    });
    $('investigate').insertAdjacentHTML('afterend',
      '');
    $('cluesBtn').insertAdjacentHTML('afterend', '<button id="labCodeBtn" hidden>Kód</button>');
    document.body.insertAdjacentHTML('beforeend', `
      <dialog id="labcodeDlg"><h2>Zadat kód</h2>
        <p class="small">Kód dostanete od rozhodčího (světelný signál, tichá zóna…) nebo je napsaný na svítícím žetonu.</p>
        <form id="labcode"><input id="labcodeIn" placeholder="např. SVETLO" autocomplete="off" autocapitalize="characters"><button>OK</button></form>
        <p id="labcodeMsg"></p><button data-close>Zavřít</button></dialog>`);
    $('labCodeBtn').addEventListener('click', () => { $('labcodeMsg').textContent = ''; $('labcodeDlg').showModal(); $('labcodeIn').focus(); });
    $('labcodeDlg').querySelector('[data-close]').addEventListener('click', () => $('labcodeDlg').close());
    $('menu').querySelector('h2').insertAdjacentHTML('afterend', `
      <section id="labmenu"><h3>Lab – testovací mechaniky</h3>
        <p id="labState" class="small"></p>
        <div class="row"><button id="labStart">Spustit</button><button id="labPause">Pauza</button><button id="labEnd">Ukončit</button></div>
        <div class="row"><button id="labBeaconMove">✦ Přesunout maják teď</button></div>
        ${MECHANICS.map((m) => `<label><input type="checkbox" data-m="${m}"> ${LABELS[m]}</label>`).join('')}
      </section>`);

    $('labPause').addEventListener('click', () => send({ type: this.last?.[1].lab.status === 'paused' ? 'lab:resume' : 'lab:pause' }));
    $('labEnd').addEventListener('click', () => send({ type: 'lab:end' }));
    $('labBeaconMove').addEventListener('click', () => { send({ type: 'lab:beaconMove' }); $('menu').close(); });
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
    const ST = { idle: 'Hra neběží.', running: 'Hra běží.', paused: 'Hra je pozastavená (čas stojí).', ended: 'Hra skončila.' };
    $('labState').textContent = ST[L.status] + (L.started ? ` Herní čas ${mmss(L.elapsedMs)}.` : '');
    $('labStart').textContent = L.started ? 'Znovu od začátku' : 'Spustit';
    $('labPause').textContent = L.status === 'paused' ? 'Pokračovat' : 'Pauza';
    $('labPause').disabled = !(L.status === 'running' || L.status === 'paused');
    $('labEnd').disabled = !(L.status === 'running' || L.status === 'paused');

    // Status bar
    const bits = [];
    if (!L.started) bits.push('nespuštěno – klepni na ?');
    else {
      bits.push(`${L.status === 'paused' ? '⏸' : L.status === 'ended' ? '■' : '⏱'} ${mmss(L.elapsedMs)}`);
      if (L.score != null) bits.push(`<b>${L.score} b</b>`);
      if (L.ended) bits.push('hra skončila');
      const D = L.ended ? null : L.darkInfo;
      if (D?.zone) bits.push(`🌑 ${esc(D.zone)} – tma ještě ${mmss(D.backInMs)}`);
      else if (D?.next) bits.push(`${esc(D.next.zone)} zhasne za ${mmss(D.next.inMs)}`);
      if (L.beacon && !L.ended) bits.push(`maják se přesune za ${mmss(L.beacon.movesInMs)}`);
    }
    if (L.end && L.end.inMs > 0 && !L.ended) bits.push(`konec za ${mmss(L.end.inMs)}`);
    $('labinfo').innerHTML = `<span class="ver">LAB ${esc(document.body.dataset.ver ?? '')}</span> · ` + bits.join(' · ');
    if (!L.started && !this.introShown) { this.introShown = true; $('labintro').showModal(); }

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
    $('labCodeBtn').hidden = !L.enabled.codes;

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
