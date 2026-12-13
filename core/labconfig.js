// Lab settings: the organiser's changes (stored on the phone) laid over the
// defaults from data/lab.json and data/game.json. Pure functions.
//
// overrides = {
//   game:  { revealDelaySec, pointRadius, hintRadius },
//   lab:   any part of lab.json; objects merge, arrays (messages, codes, zones,
//          dark.zones) `clues` and `journal` replace the default as a whole
// }
export function applyOverrides(gameData, labData, overrides = {}) {
  const g = overrides.game ?? {};
  const game = structuredClone(gameData);
  game.settings = { ...game.settings };
  if (g.revealDelaySec != null) game.settings.revealDelaySec = g.revealDelaySec;
  if (g.hintRadius != null) game.settings.hintRadius = g.hintRadius;
  if (g.pointRadius != null) game.points = game.points.map((p) => ({ ...p, radius: g.pointRadius }));
  const { clues, journal, ...rest } = overrides.lab ?? {};
  const lab = merge(labData, rest);
  if (clues) lab.clues = clues;
  if (journal) lab.journal = journal;
  // Messages: settings saved on a phone keep their own list, but default
  // messages added later ("added": defaultsVersion when added) are appended.
  if (Array.isArray(rest.messages) && Array.isArray(labData.messages)) {
    const since = overrides.lab?.savedWith ?? 0;
    const fresh = labData.messages.filter((m) => (m.added ?? 0) > since && !rest.messages.some((x) => x.text === m.text && x.image === m.image));
    lab.messages = [...rest.messages, ...fresh];
  }
  // Items: new default items (lab.json) are added to an older saved list,
  // so settings saved before a new item existed don't hide it.
  if (Array.isArray(rest.items) && Array.isArray(labData.items)) {
    const have = new Set(rest.items.map((it) => it.id));
    lab.items = [...rest.items, ...labData.items.filter((it) => !have.has(it.id))];
  }
  return { game, lab };
}

function merge(base, over) {
  if (Array.isArray(over) || over === null || typeof over !== 'object') return over;
  const out = { ...(base && typeof base === 'object' && !Array.isArray(base) ? base : {}) };
  for (const [k, v] of Object.entries(over)) out[k] = v === undefined ? out[k] : merge(out[k], v);
  return out;
}
