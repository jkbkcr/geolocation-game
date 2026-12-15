// Vybarvování zón (paint): at the start every zone is blank. Walking through
// a zone paints the ground around you (a grid of small cells). Points for
// every 10 % painted and a bonus when the zone is (almost) fully painted.
//
// lab.json  "paint": { "cell": 8, "brush": 15, "perCell": 0.5, "bonus": 10,
//                      "full": 85, "maxAccuracy": 25 }
//   cell: grid cell size (m); brush: painted radius around you (m);
//   perCell: points per painted square; bonus: extra points at `full` %.
import { signedDistance } from '../geo.js';
import { effect } from './inventory.js';
import { isZoneActive } from './zonetypes.js';

const cfg = (game) => game.lab?.paint ?? {};
// paint.needsBrush (default true): with the inventory on, painting needs a tool
export const canPaintNeedsTool = (state, game) => !!state.lab?.enabled?.inventory && cfg(game).needsBrush !== false;
export const canPaint = (state, game) => !canPaintNeedsTool(state, game) || !!effect(state, game, 'paintBrush');

// Precompute the cells of every zone (centres inside the zone), local metres.
export function attachPaint(game) {
  const size = cfg(game).cell ?? 8;
  const cells = {};
  for (const z of game.zones) {
    const pts = z.shape.type === 'circle'
      ? [{ x: z.shape.center.x - z.shape.radius, y: z.shape.center.y - z.shape.radius }, { x: z.shape.center.x + z.shape.radius, y: z.shape.center.y + z.shape.radius }]
      : z.shape.points;
    const x0 = Math.floor(Math.min(...pts.map((p) => p.x)) / size) * size, x1 = Math.max(...pts.map((p) => p.x));
    const y0 = Math.floor(Math.min(...pts.map((p) => p.y)) / size) * size, y1 = Math.max(...pts.map((p) => p.y));
    const list = [];
    for (let x = x0; x <= x1; x += size) for (let y = y0; y <= y1; y += size) {
      const c = { x: x + size / 2, y: y + size / 2 };
      if (signedDistance(c, z.shape) <= 0) list.push(c);
    }
    // Tiny zones still get one cell
    if (!list.length) list.push(z.shape.type === 'circle' ? z.shape.center : { x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
    cells[z.id] = list;
  }
  game.lab.paintCells = cells;
  game.lab.paintSize = size;
  return game;
}

// On each position fix while the game runs: paint cells within the brush.
// state.lab.painted = { zoneId: [cell index, ...] }
export function paintAt(state, game, pos, accuracy) {
  const c = cfg(game), cells = game.lab?.paintCells;
  if (!cells || accuracy > (c.maxAccuracy ?? 25)) return state;
  // Paint only with a Štětec (or Barevný válec) when items are on; without
  // the inventory mechanic everyone paints with the default brush.
  const tool = effect(state, game, 'paintBrush');
  if (canPaintNeedsTool(state, game) && !tool) return state;
  const r = Math.max(c.brush ?? 15, tool ?? 0);
  const rate = effect(state, game, 'paintRate') ?? 1; // Barevný válec: new squares count more
  let painted = state.lab.painted ?? {}, changed = false, fresh = 0;
  for (const z of game.zones) {
    if (signedDistance(pos, z.shape) > r || !isZoneActive(state, game, z.id)) continue;
    const have = new Set(painted[z.id] ?? []);
    const before = have.size;
    cells[z.id].forEach((cell, i) => { if (Math.hypot(cell.x - pos.x, cell.y - pos.y) <= r) have.add(i); });
    if (have.size !== before) { painted = { ...painted, [z.id]: [...have] }; changed = true; fresh += have.size - before; }
  }
  if (!changed) return state;
  const paintBonus = (state.lab.paintBonus ?? 0) + (rate > 1 ? fresh * (rate - 1) : 0);
  return { ...state, lab: { ...state.lab, painted, paintBonus } };
}

// Per zone: share painted (0..1).
export function paintShares(state, game) {
  const cells = game.lab?.paintCells ?? {};
  return Object.fromEntries(game.zones.map((z) => [z.id, (state.lab?.painted?.[z.id]?.length ?? 0) / (cells[z.id]?.length || 1)]));
}

export function paintScore(state, game) {
  const c = cfg(game), sh = paintShares(state, game), items = [];
  for (const z of game.zones) {
    const pct = sh[z.id] * 100;
    const n = state.lab?.painted?.[z.id]?.length ?? 0;
    // perCell: points for every painted square (bigger zones pay more);
    // per10 (older setting): points for every 10 % of the zone
    const pts = Math.floor(n * (c.perCell ?? 0.5)) + Math.floor(pct / 10) * (c.per10 ?? 0) + (pct >= (c.full ?? 85) ? (c.bonus ?? 10) : 0);
    if (pts) items.push({ src: 'paint', pts, label: `${z.name} (${Math.round(pct)} %)` });
  }
  return items;
}

export function paintView(state, game) {
  const sh = paintShares(state, game), full = cfg(game).full ?? 85;
  return {
    size: game.lab?.paintSize ?? 8,
    cells: game.lab?.paintCells ?? {},
    painted: state.lab?.painted ?? {},
    shares: sh,
    canPaint: canPaint(state, game),
    full,
    done: game.zones.filter((z) => sh[z.id] * 100 >= full).length,
  };
}
