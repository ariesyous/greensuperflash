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
