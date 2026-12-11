// Pick `count` different zone ids from `list` (or all zones) with a seeded rng.
export function pickZones(game, list, count, rnd) {
  const pool = (list?.length ? list : game.zones.map((z) => z.id)).filter((id) => game.zones.some((z) => z.id === id));
  const out = [];
  while (out.length < Math.min(count, pool.length)) {
    const id = pool[Math.floor(rnd() * pool.length)];
    if (!out.includes(id)) out.push(id);
  }
  return out;
}
export const zoneName = (game, id) => game.zones.find((z) => z.id === id)?.name ?? id;
