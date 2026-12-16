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
  // Items, recipes and trolls are edited in lab.json only (not in the app):
  // old saved copies of them and of removed mechanics are ignored.
  const { clues, journal, items: _i, contamination: _c, paint: _p, outage: _o, fog: _f, ...rest } = overrides.lab ?? {};
  // LES v28 reshaped these: settings saved before it (savedWith < 69) don't override them
  if ((rest.savedWith ?? 0) < 69) { delete rest.beacon; delete rest.forest; delete rest.zoneClues; delete rest.clueCount; }
  if (rest.zoneTypes) rest.zoneTypes = { ...rest.zoneTypes, types: undefined };
  if (rest.forge) rest.forge = { ...rest.forge, recipes: undefined };
  if (rest.forest) rest.forest = { ...rest.forest, monsters: undefined, spawn: undefined };
  // Event types: the list comes from lab.json (removed events never come back
  // from a saved copy); from the phone only on/off and length per event.
  const savedEv = rest.events?.types;
  if (rest.events) rest.events = { ...rest.events, types: undefined };
  const lab = merge(labData, rest);
  if (Array.isArray(savedEv) && Array.isArray(lab.events?.types)) {
    lab.events = { ...lab.events, types: lab.events.types.map((t) => {
      const o = savedEv.find((x) => x?.id === t.id);
      return o ? { ...t, ...(o.on != null ? { on: o.on } : {}), ...(o.durationMin != null ? { durationMin: o.durationMin } : {}) } : t;
    }) };
  }
  if (clues) lab.clues = clues;
  if (journal) lab.journal = journal;
  // Messages: settings saved on a phone keep their own list, but default
  // messages added later ("added": defaultsVersion when added) are appended.
  if (Array.isArray(rest.messages) && Array.isArray(labData.messages)) {
    const since = overrides.lab?.savedWith ?? 0;
    const fresh = labData.messages.filter((m) => (m.added ?? 0) > since && !rest.messages.some((x) => x.text === m.text && x.image === m.image));
    lab.messages = [...rest.messages, ...fresh];
  }
  return { game, lab };
}

function merge(base, over) {
  if (Array.isArray(over) || over === null || typeof over !== 'object') return over;
  const out = { ...(base && typeof base === 'object' && !Array.isArray(base) ? base : {}) };
  for (const [k, v] of Object.entries(over)) out[k] = v === undefined ? out[k] : merge(out[k], v);
  return out;
}

// Keep only what differs from the defaults, so a value the organiser never
// changed follows the defaults (also new defaults in a later version).
// Saving the whole form used to pin every value, and new default timings,
// items or messages then never reached a phone with saved settings.
export function diffOverrides(over, gameData, labData) {
  const gdef = {
    pointRadius: gameData.points?.[0]?.radius,
    revealDelaySec: gameData.settings?.revealDelaySec ?? 10,
    hintRadius: gameData.settings?.hintRadius ?? 15,
  };
  const game = diff(over.game ?? {}, gdef) ?? {};
  const { savedWith, ...rest } = over.lab ?? {};
  const lab = diff(rest, labData) ?? {};
  return { game, lab: { savedWith, ...lab } };
}

const same = (a, b) => canon(a) === canon(b);
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
  // `added` (on default messages) isn't in the form, so it doesn't count as a change
  ? Object.fromEntries(Object.entries(x).filter(([p, y]) => y !== undefined && p !== 'added').sort(([p], [q]) => (p < q ? -1 : 1))) : x));
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

function diff(over, base) {
  if (!isObj(over) || !isObj(base)) {
    if (over === undefined || ((over === '' || over === null) && base == null)) return undefined;
    return same(over, base) ? undefined : over;
  }
  const out = {};
  for (const [k, v] of Object.entries(over)) {
    const d = diff(v, base[k]);
    if (d !== undefined) out[k] = d;
  }
  return Object.keys(out).length ? out : undefined;
}
