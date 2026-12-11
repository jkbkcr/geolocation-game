// Lab (test version) UI: only created when the app is opened with ?lab.
// Layout:
//   HUD (top): game clock · real clock · total points (tap = overview) · ?
//   next line: what happens next (zone goes dark, beacon moves, end)
//   zone bar (over the map): which zone you're in, points earned there, warnings
//   bottom tools: Indicie · Kód · Zprávy · ⋯
//   ⋯ menu › Hra (start/pause/end), Mechaniky (on/off + ⚙ settings), Testování
import { MECHANICS, labClue } from '../core/lab.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const dur = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
export const clock = (t) => new Date(t).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

// What each mechanic does (start screen, ? help). Other mechanics add theirs.
export const HELP = {
  dark: 'Zóny postupně na chvíli zhasínají. Zhasnutá zóna je šedá, nedává body a její indicie jsou zamčené. Řádek pod časem ukazuje, která zhasne příště.',
  fog: 'Mapa je černá. Vidíš jen okolí kolem sebe a místa, kudy jsi už prošel.',
  score: 'Body nahoře vpravo (klepni na ně pro přehled): body za každou minutu v zóně, za indicie, maják a kódy.',
  beacon: 'Oranžový kruh ✦ se po čase přesune jinam. Kdo v něm stojí ve chvíli přesunu, dostane body.',
  clues: 'Některé indicie jsou hádanky (napiš odpověď), jedna je falešná a některé dají kódové slovo do Deníku (tlačítko Indicie).',
  codes: 'Tlačítko Kód dole: napiš kód od rozhodčího nebo ze žetonu. Každý kód platí jednou. Testovací kódy: SVETLO, TICHO, ZETON.',
  messages: 'Občas přijde zpráva od vedoucího hry (telefon zavibruje). Všechny zprávy s časem najdeš pod tlačítkem Zprávy.',
};
export const LABELS = {
  dark: 'Zhasínání zón', fog: 'Mlha', score: 'Body',
  beacon: 'Putující maják', clues: 'Hádanky a kódová slova',
  codes: 'Zadávání kódů', messages: 'Zprávy od vedoucího',
};
const label = (m) => LABELS[m] ?? m;

export class LabUI {
  constructor(game, send, { requestGps } = {}) {
    this.game = game;
    this.send = send;
    this.requestGps = requestGps;
    this.seenKey = `geogame:${game.id}:labmsg`;
    this.seen = new Set(JSON.parse(localStorage.getItem(this.seenKey) || '[]'));
    document.body.classList.add('lab');

    // --- HUD + map wrapper with the zone bar ---
    $('status').insertAdjacentHTML('afterend', `
      <div id="hud">
        <span id="hudGame" class="clk">–</span><span id="hudReal" class="clk"></span>
        <button id="hudScore" hidden>0 b</button>
        <button id="labHelpBtn" aria-label="Nápověda">?</button>
      </div>
      <div id="hudNext"></div>
      <div id="labmsg" hidden></div>`);
    const map = $('map'), wrap = document.createElement('div');
    wrap.id = 'mapwrap'; map.before(wrap); wrap.append(map);
    wrap.insertAdjacentHTML('beforeend', '<div id="zonebar"></div>');

    // --- Bottom tools ---
    $('cluesBtn').insertAdjacentHTML('afterend', '<button id="labCodeBtn" hidden>Kód</button><button id="labMsgsBtn" hidden>Zprávy<span id="msgBadge" hidden></span></button>');

    // --- Dialogs ---
    const helpList = () => this.mechanics().map((m) => `<li><b>${esc(label(m))}</b><br>${esc(HELP[m] ?? '')}</li>`).join('');
    document.body.insertAdjacentHTML('beforeend', `
      <dialog id="labintro">
        <h2>Testovací verze hry</h2>
        <p>Tady si můžeš vyzkoušet nové herní mechaniky. Běžná hra se tím nijak nemění.</p>
        <ol class="steps">
          <li>Zadej <b>kód ze zahájení</b> (při testu: NOC), nebo klepni na <b>Začít test</b>. Chrome se zeptá na polohu – <b>povol ji</b>.</li>
          <li>Nahoře je <b>herní čas</b> ⏱, <b>skutečný čas</b> 🕐 a <b>body</b> (klepnutím uvidíš, za co jsou).</li>
          <li>Hru ovládáš v <b>⋯</b>: start, pauza, konec, zapnutí a nastavení každé mechaniky.</li>
        </ol>
        <form id="labStartCode" class="inline"><input id="labStartCodeIn" placeholder="Kód ze zahájení hry" autocomplete="off" autocapitalize="characters"><button>Spustit</button></form>
        <p id="labStartCodeMsg" class="small"></p>
        <button id="labGo" class="big">Začít test</button>
        <details><summary>Co která mechanika dělá</summary><ul class="help" data-help></ul></details>
        <button data-close>Jen se rozhlédnout</button>
      </dialog>
      <dialog id="labhelp"><h2>Jak to funguje</h2><ul class="help" data-help></ul><button data-close>Zavřít</button></dialog>
      <dialog id="labcodeDlg"><h2>Zadat kód</h2>
        <p class="small">Kód dostanete od rozhodčího nebo je napsaný na žetonu.</p>
        <form id="labcode" class="inline"><input id="labcodeIn" placeholder="např. SVETLO" autocomplete="off" autocapitalize="characters"><button>OK</button></form>
        <p id="labcodeMsg"></p><button data-close>Zavřít</button></dialog>
      <dialog id="labpoints"><h2>Body</h2><div id="labpointsBody"></div><button data-close>Zavřít</button></dialog>
      <dialog id="labmsgs"><h2>Zprávy od vedoucího</h2><div id="labmsgsBody"></div><button data-close>Zavřít</button></dialog>
      <dialog id="labend"><h2>Konec hry</h2><div id="labendBody"></div><button data-close>Zavřít</button></dialog>`);
    const fillHelp = () => { for (const u of document.querySelectorAll('[data-help]')) u.innerHTML = helpList(); };
    fillHelp();
    for (const b of document.querySelectorAll('#labintro [data-close], #labhelp [data-close], #labcodeDlg [data-close], #labpoints [data-close], #labmsgs [data-close], #labend [data-close]')) {
      b.addEventListener('click', () => b.closest('dialog').close());
    }
    $('labHelpBtn').addEventListener('click', () => { fillHelp(); (this.last?.[1].lab.started ? $('labhelp') : $('labintro')).showModal(); });
    $('hudScore').addEventListener('click', () => { this.renderPoints(); $('labpoints').showModal(); });
    $('labMsgsBtn').addEventListener('click', () => {
      for (const m of this.last?.[1].lab.messages ?? []) this.seen.add(m.id);
      this.saveSeen(); this.renderMsgs(); $('labmsgs').showModal(); this.update(...this.last);
    });

    // --- Start ---
    const begin = (action) => {
      const before = this.last?.[0].lab?.startedAt;
      send(action);
      if (this.last?.[0].lab?.startedAt == null || this.last[0].lab.startedAt === before) return false;
      for (const m of this.mechanics()) send({ type: 'lab:toggle', mechanic: m, on: true });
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

    // --- Code entry ---
    $('labCodeBtn').addEventListener('click', () => { $('labcodeMsg').textContent = ''; $('labcodeDlg').showModal(); $('labcodeIn').focus(); });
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

    // --- ⋯ menu: game control, mechanics, test tools ---
    $('menu').querySelector('h2').insertAdjacentHTML('afterend', `
      <section id="labmenu">
        <h3>Hra</h3>
        <p id="labState" class="small"></p>
        <div class="row"><button id="labStart">Spustit</button><button id="labPause">Pauza</button><button id="labEnd">Ukončit</button></div>
        <h3>Mechaniky <span class="small">zapnout · ⚙ nastavit</span></h3>
        <div id="labMechs"></div>
        <h3>Testování</h3>
        <div class="row"><button id="labBeaconMove">✦ Přesunout maják</button><button data-set="">⚙ Všechna nastavení</button></div>
      </section>`);
    this.renderMechs();
    $('labPause').addEventListener('click', () => send({ type: this.last?.[1].lab.status === 'paused' ? 'lab:resume' : 'lab:pause' }));
    $('labEnd').addEventListener('click', () => send({ type: 'lab:end' }));
    $('labBeaconMove').addEventListener('click', () => { send({ type: 'lab:beaconMove' }); $('menu').close(); });
    $('labStart').addEventListener('click', () => {
      this.seen.clear(); this.saveSeen();
      send({ type: 'lab:start' }); $('menu').close();
    });
    $('labmenu').addEventListener('change', (e) => {
      if (e.target.dataset.m) send({ type: 'lab:toggle', mechanic: e.target.dataset.m, on: e.target.checked });
    });
    $('labmenu').addEventListener('click', (e) => {
      const b = e.target.closest('[data-set]');
      if (!b) return;
      $('menu').close();
      document.dispatchEvent(new CustomEvent('labsettings', { detail: b.dataset.set }));
    });

    $('labmsg').addEventListener('click', (e) => {
      if (!e.target.closest('.close')) return;
      this.seen.add(this.msgId); this.saveSeen(); this.update(...this.last);
    });
    $('reveal').addEventListener('submit', (e) => {
      if (!e.target.matches('.riddle')) return;
      e.preventDefault();
      send({ type: 'lab:answer', pointId: e.target.dataset.id, answer: e.target.querySelector('input').value });
    });
  }

  mechanics() { return MECHANICS; }

  renderMechs() {
    $('labMechs').innerHTML = this.mechanics().map((m) => `<div class="mech"><label><input type="checkbox" data-m="${m}"> ${esc(label(m))}</label><button data-set="${m}" aria-label="Nastavit">⚙</button></div>`).join('');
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

  // Game time at a real moment t (only exact while nothing was paused since)
  gameAt(t) { const L = this.last[1].lab; return L.elapsedMs == null ? null : L.elapsedMs - (Date.now() - t); }
  when(t) { const g = this.gameAt(t); return `${clock(t)}${g != null && g > -5000 ? ` <span class="dim">· hra ${dur(Math.max(0, g))}</span>` : ''}`; }

  // Points overview: total, by source, per zone, history
  pointsHtml(P) {
    const row = (a, b, c = '') => `<tr><td>${a}</td><td class="n">${c}</td><td class="n">${b}</td></tr>`;
    const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
    return `<p class="total">${P.total} b</p>
      <table class="pts"><tbody>${P.bySrc.length ? P.bySrc.map((b) => row(esc(b.label), `<b>${sign(b.pts)}</b>`, b.src === 'zone' ? '' : `${b.count}×`)).join('') : row('Zatím žádné body', '')}</tbody></table>
      ${P.zones.length ? `<h3>Zóny</h3><table class="pts"><tbody>${P.zones.map((z) => row(esc(z.label), sign(z.pts), `${Math.floor(z.min)} min`)).join('')}</tbody></table>` : ''}
      ${P.log.length ? `<h3>Historie</h3><ul class="log">${P.log.map((l) => `<li><span class="${l.pts < 0 ? 'bad' : 'ok'}">${sign(l.pts)}</span> ${esc(l.label ?? '')}<br><small>${this.when(l.t)}</small></li>`).join('')}</ul>` : ''}`;
  }
  renderPoints() { $('labpointsBody').innerHTML = this.pointsHtml(this.last[1].lab.points); }

  msgHtml(m) { return `${m.image ? `<img src="${esc(m.image)}" alt="">` : ''}${m.text ? `<p>${esc(m.text)}</p>` : ''}`; }
  renderMsgs() {
    const ms = [...this.last[1].lab.messages].reverse();
    $('labmsgsBody').innerHTML = ms.length
      ? `<ul class="msgs">${ms.map((m) => `<li><small>${this.when(m.at)}</small>${this.msgHtml(m)}</li>`).join('')}</ul>`
      : '<p class="small">Zatím žádné zprávy.</p>';
  }

  renderEnd() {
    const L = this.last[1].lab, S = L.stats;
    $('labendBody').innerHTML = `
      <table class="pts stats"><tbody>
        <tr><td>Odehraný čas</td><td class="n">${dur(S.playedMs ?? 0)}</td></tr>
        <tr><td>Ušlá vzdálenost</td><td class="n">${(S.walkedM / 1000).toFixed(2)} km</td></tr>
        <tr><td>Indicie</td><td class="n">${S.clues} / ${S.cluesTotal}</td></tr>
        <tr><td>Navštívené zóny</td><td class="n">${S.zones} / ${S.zonesTotal}</td></tr>
        ${L.enabled.beacon ? `<tr><td>Chycené majáky</td><td class="n">${S.beacons}</td></tr>` : ''}
        ${L.enabled.codes ? `<tr><td>Kódy</td><td class="n">${S.codes}</td></tr>` : ''}
      </tbody></table>
      ${L.score != null ? `<h3>Body</h3>${this.pointsHtml(L.points)}` : ''}`;
  }

  update(state, view) {
    this.last = [state, view];
    const L = view.lab;
    const now = Date.now();
    for (const cb of document.querySelectorAll('#labMechs input')) cb.checked = !!L.enabled[cb.dataset.m];
    const ST = { idle: 'Hra neběží.', running: 'Hra běží.', paused: 'Hra je pozastavená (čas stojí).', ended: 'Hra skončila.' };
    $('labState').textContent = (L.waitingMs ? `Hra začne v ${clock(now + L.waitingMs)} (za ${dur(L.waitingMs)}).` : ST[L.status])
      + (L.started && !L.waitingMs ? ` Herní čas ${dur(L.elapsedMs)}.` : '') + (L.seed ? ` Herní klíč: ${L.seed}.` : '');
    $('labStart').textContent = L.started ? 'Znovu od začátku' : 'Spustit';
    $('labPause').textContent = L.status === 'paused' ? 'Pokračovat' : 'Pauza';
    $('labPause').disabled = !(L.status === 'running' || L.status === 'paused');
    $('labEnd').disabled = !(L.status === 'running' || L.status === 'paused');

    // HUD: game clock, real clock, points
    const icon = L.status === 'paused' ? '⏸' : L.ended ? '■' : '⏱';
    $('hudGame').textContent = !L.started ? '⏱ nespuštěno' : L.waitingMs ? `⏳ start za ${dur(L.waitingMs)}` : `${icon} ${dur(L.elapsedMs)}`;
    $('hudReal').textContent = `🕐 ${clock(now)}`;
    $('hudGame').classList.toggle('paused', L.status === 'paused');
    const sc = $('hudScore');
    sc.hidden = L.score == null;
    if (L.score != null) {
      if (this.lastScore != null && L.score !== this.lastScore) { sc.classList.remove('up', 'down'); void sc.offsetWidth; sc.classList.add(L.score > this.lastScore ? 'up' : 'down'); }
      sc.textContent = `${L.score} b`;
      this.lastScore = L.score;
    }

    // What happens next
    const next = [];
    if (L.started && !L.ended) {
      const D = L.darkInfo;
      if (D?.zone) next.push(`🌑 ${esc(D.zone)} – tma ještě ${dur(D.backInMs)}`);
      else if (D?.next?.inMs != null) next.push(`${esc(D.next.zone)} zhasne za ${dur(D.next.inMs)}`);
      if (L.beacon?.movesInMs != null) next.push(`✦ přesun za ${dur(L.beacon.movesInMs)}`);
      if (L.end && L.end.inMs > 0) next.push(`konec za ${dur(L.end.inMs)}`);
    }
    $('hudNext').innerHTML = `<span class="ver">LAB ${esc(document.body.dataset.ver ?? '')}</span>${next.length ? ' · ' + next.join(' · ') : !L.started ? ' · klepni na ? a spusť hru' : ''}`;
    if (!L.started && !this.introShown) { this.introShown = true; $('labintro').showModal(); }

    // Zone bar over the map: where you are + warnings from mechanics
    const bars = [];
    for (const a of L.alerts ?? []) bars.push(`<div class="zb ${esc(a.kind ?? 'info')}">${esc(a.text)}</div>`);
    if (L.started) for (const z of L.here ?? []) {
      if (z.dark) bars.push(`<div class="zb dark" style="--zc:${esc(z.color)}">🌑 <b>${esc(z.name)}</b> je zhasnutá – teď nedává body</div>`);
      else bars.push(`<div class="zb ${z.earning ? 'earning' : ''}" style="--zc:${esc(z.color)}"><i></i>Jsi v zóně <b>${esc(z.name)}</b>${z.pts != null ? ` · tady <b>${z.pts} b</b>` : ''}</div>`);
    }
    const html = bars.join('');
    if ($('zonebar').dataset.html !== html) { $('zonebar').innerHTML = html; $('zonebar').dataset.html = html; }

    // Messages: banner for the newest unseen one, history behind the button
    const unseen = L.messages.filter((m) => !this.seen.has(m.id));
    const msg = unseen[unseen.length - 1];
    this.msgId = msg?.id;
    $('labmsg').hidden = !msg;
    if (msg && $('labmsg').dataset.id !== msg.id) {
      navigator.vibrate?.([200, 100, 200]);
      $('labmsg').dataset.id = msg.id;
      $('labmsg').innerHTML = `<button class="close" aria-label="Zavřít">✕</button><small>📣 ${clock(msg.at)}</small>${this.msgHtml(msg)}`;
    }
    $('labMsgsBtn').hidden = !L.enabled.messages && !L.messages.length;
    $('msgBadge').hidden = !unseen.length; $('msgBadge').textContent = unseen.length;
    if ($('labmsgs').open) this.renderMsgs();
    if ($('labpoints').open) this.renderPoints();

    // End of game: statistics once per game
    const endKey = `geogame:${this.game.id}:labend`;
    if (L.ended && localStorage.getItem(endKey) !== String(state.lab.startedAt)) {
      localStorage.setItem(endKey, String(state.lab.startedAt));
      this.renderEnd(); $('labend').showModal();
    } else if ($('labend').open) this.renderEnd();

    $('labCodeBtn').hidden = !L.enabled.codes;

    // Locked (dark) clue
    if (view.focus?.locked && view.focus.status === 'none') $('hint').textContent = 'Tahle zóna je zhasnutá – indicie je zamčená.';

    // Journal in the clue list
    if (L.journal.length || L.codesFound.length) {
      $('clueList').insertAdjacentHTML('beforeend', `<li class="journal"><b>Deník</b><br>
        ${L.journal.map((j) => `Kódové slovo z „${esc(j.title)}“: <b>${esc(j.word)}</b>`).join('<br>')}
        ${L.codesFound.length ? `<br>Kódy: ${L.codesFound.map((c) => esc(c.label)).join(', ')}` : ''}</li>`);
    }
  }
}
