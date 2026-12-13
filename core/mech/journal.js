import { recipeText } from './inventory.js';
// Deník (journal): every explored clue or place becomes a plain text entry,
// in the order found, plus the team's own notes.
//
// lab.json  "journal": { "<point id>": "Text zápisu…" }  (optional; else the
// point's own text from game.json)
export function journalEntries(state, game, now) {
  const texts = game.lab?.journal ?? {};
  const found = game.points
    .filter((p) => state.investigations[p.id] && now >= state.investigations[p.id].revealAt)
    .map((p) => ({ kind: p.unlock ? 'place' : 'clue', id: p.id, t: state.investigations[p.id].revealAt, title: p.title, text: texts[p.id] ?? p.text ?? '',
      recipe: state.lab?.enabled?.inventory ? recipeText(game, p.id) : null }));
  const notes = (state.lab?.notes ?? []).map((n) => ({ kind: 'note', t: n.t, text: n.text }));
  return [...found, ...notes].sort((a, b) => a.t - b.t);
}

export function journalText(game, pointId) {
  return game.lab?.journal?.[pointId] ?? game.points.find((p) => p.id === pointId)?.text ?? '';
}

export function reduceNote(state, action) {
  const notes = state.lab.notes ?? [];
  if (action.type === 'lab:note') {
    const text = String(action.text ?? '').trim().slice(0, 2000);
    return text ? { ...state, lab: { ...state.lab, notes: [...notes, { t: action.t, text }] } } : state;
  }
  if (action.type === 'lab:noteDelete') return { ...state, lab: { ...state.lab, notes: notes.filter((n) => n.t !== action.noteT) } };
  return state;
}
