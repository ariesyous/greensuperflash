/** Small seeded generator (mulberry32). State lives on the object so it can be saved and synced. */
export function nextRandom(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const range = (s: { rng: number }, a: number, b: number) => a + (b - a) * nextRandom(s);
export const pick = <V,>(s: { rng: number }, list: V[]): V => list[Math.min(list.length - 1, Math.floor(nextRandom(s) * list.length))];
/**
 * A stream of its own for one decision, such as the third job or the fifth upgrade. It depends only on the seed, so two
 * people on the same seed get the same run however differently they fight.
 */
export function stream(seed: number, what: number, n = 0): { rng: number } {
  const s = { rng: Math.imul(seed ^ Math.imul(what + 1, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(n + 1, 0xc2b2ae35) };
  nextRandom(s); nextRandom(s);
  return s;
}
export const JOBS = 1, BAG = 2, OFFER = 3, DUEL = 4, SKY = 5, CREDIT = 6, ORDER = 7, CAST = 8, DAILY = 9, ACROSS = 10;
