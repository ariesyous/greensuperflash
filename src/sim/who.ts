import type { World } from './types';

/** The hero closest to something. Alone, that is always you. */
export const nearestHero = (w: World, q: { x: number; z: number }) => w.players.reduce((a, b) => (Math.hypot(b.x - q.x, b.z - q.z) < Math.hypot(a.x - q.x, a.z - q.z) ? b : a));
/** Whoever something should happen to next, so that in co-op it is not always the same person. */
export const anyHero = (w: World) => w.players[Math.floor(w.tick / 7) % w.players.length];
