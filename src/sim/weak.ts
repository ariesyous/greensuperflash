import { T } from '../config/tuning';
import type { Boss } from './types';

/** The parts a boss has to lose first: the Toll Collector's three coin tanks, or the Impounder's four legs. */
export const spec = (b: Boss) => (b.kind === 'chief' ? T.chief : b.kind === 'toll' ? T.boss : T.impounder);
export function weakSpot(b: Boss, i: number) {
  if (b.kind === 'toll') { const a = b.angle + (i * Math.PI * 2) / 3; return { x: b.x + Math.sin(a) * T.boss.r, y: 3.2, z: b.z + Math.cos(a) * T.boss.r, r: 1.3, h: 2.6 }; }
  const a = b.angle + Math.PI / 4 + (i * Math.PI) / 2;
  return { x: b.x + Math.sin(a) * T.impounder.legR, y: 1.8, z: b.z + Math.cos(a) * T.impounder.legR, r: 1.5, h: 2.2 };
}
export const isOpenCore = (b: Boss) => b.tanks.every((t) => t <= 0);
/** The Chief Collector has no parts to lose first. The Impounder only lies still for so long, and only then can its engine be reached. */
export const canHurtCore = (b: Boss) => isOpenCore(b) && (b.kind === 'toll' || (b.kind === 'chief' ? b.state !== 'leap' : b.state === 'down'));
