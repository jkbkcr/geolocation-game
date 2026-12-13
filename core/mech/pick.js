// Pick `count` different zone ids from `list` (or all zones) with a seeded rng.
// `avoid`: zones busy with another event; used only while enough others are
// left, so the event always happens (in a busy zone if nothing else is free).
export function pickZones(game, list, count, rnd, avoid = []) {
  const all = (list?.length ? list : game.zones.map((z) => z.id)).filter((id) => game.zones.some((z) => z.id === id));
  const free = all.filter((id) => !avoid.includes(id));
  const pool = free.length >= Math.min(count, all.length) ? free : all;
  const out = [];
  while (out.length < Math.min(count, pool.length)) {
    const id = pool[Math.floor(rnd() * pool.length)];
    if (!out.includes(id)) out.push(id);
  }
  return out;
}
export const zoneName = (game, id) => game.zones.find((z) => z.id === id)?.name ?? id;
