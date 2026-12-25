import { T } from '../config/tuning';
import { areaOf } from './area';
import { districtAt, FIXTURES, OUTPOSTS } from './city';
import { emit } from './combat';
import { tighten } from './grip';
import type { Crime, World } from './types';

const U = T.turf;

/** The districts on this side of the bridge. */
export const districtsOf = (w: World) => areaOf(w).districts;
export const isFree = (w: World, x: number, z: number) => w.free.includes(districtAt(x, z));

/** A finished job throws the Levy out of the district it began in. Freeing the whole city pays once per run. */
export function liberate(w: World, c: Crime) {
  if (w.free.includes(c.home)) return;
  w.free.push(c.home);
  const all = w.free.length === districtsOf(w).length && !w.swept;
  if (all) { w.swept = true; w.picks++; w.meter = 100; }
  emit(w, 'freed', c.x, 3, c.z, all ? 1 : 0, c.home);
}

/**
 * The Levy moves back in after a job that failed, or a call nobody took. They tighten their grip, and in a district that
 * had been freed they put everything back up, out of sight of the heroes.
 */
export function retake(w: World, c: Crime, failed: boolean) {
  const lost = w.free.includes(c.home), was = w.grip;
  tighten(w, (failed ? U.failed : U.ignored) + (lost ? U.taken : 0));
  if (lost) {
    w.free = w.free.filter((d) => d !== c.home);
    const back = (o: { x: number; z: number }) => districtAt(o.x, o.z) === c.home && w.players.every((p) => Math.hypot(p.x - o.x, p.z - o.z) > U.unseen);
    FIXTURES.forEach((f, i) => { if (w.broken[i] && back(f)) w.broken[i] = false; });
    OUTPOSTS.forEach((o, i) => { if (w.outposts[i].done && back(o)) w.outposts[i] = { spawned: false, done: false }; });
  }
  if (lost || w.grip > was) emit(w, 'retake', c.x, 3, c.z, (lost ? 1 : 0) + (failed ? 2 : 0), c.home);
}
