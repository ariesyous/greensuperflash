import { emit } from './combat';
import { nextRandom } from './rng';
import type { World } from './types';

export interface Upgrade { id: string; name: string; for: 'quickstep' | 'tonnage' | 'any' | 'glove' | 'merge'; max: number; text: string }

export const UPGRADES: Upgrade[] = [
  { id: 'heels', name: 'Hot Heels', for: 'quickstep', max: 3, text: 'Sprinting flat out leaves a burning trail.' },
  { id: 'parcel', name: 'Double Parcel', for: 'quickstep', max: 2, text: 'A dash that hits is ready again almost at once.' },
  { id: 'tailwind', name: 'Tailwind', for: 'quickstep', max: 2, text: 'Slipstream reaches further and comes back sooner.' },
  { id: 'route', name: 'Multi-Drop Route', for: 'quickstep', max: 3, text: 'Dashes also strike the next nearest crook.' },
  { id: 'express', name: 'Air Express', for: 'quickstep', max: 3, text: 'Strikes from the air or off a wall hit much harder.' },
  { id: 'fuse', name: 'Return to Sender', for: 'tonnage', max: 2, text: 'Thrown things blow up a second time.' },
  { id: 'seismic', name: 'Aftershock', for: 'tonnage', max: 3, text: 'Drop Load sends out a second, wider wave.' },
  { id: 'longarm', name: 'Long Arm', for: 'tonnage', max: 3, text: 'Every third punch launches a wall of air.' },
  { id: 'magnet', name: 'Magnet Cargo', for: 'tonnage', max: 1, text: 'After a throw, the nearest object flies to your hands.' },
  { id: 'feather', name: 'Light Load', for: 'tonnage', max: 2, text: 'Fly faster and tackle harder.' },
  { id: 'strong', name: 'Heavy Duty', for: 'any', max: 4, text: 'All your hits deal 12% more.' },
  { id: 'hat', name: 'Hard Hat', for: 'any', max: 3, text: 'Take 12% less damage and heal up now.' },
  { id: 'timing', name: 'Perfect Timing', for: 'any', max: 2, text: 'Perfect dodges slow time for longer and hit back harder.' },
  { id: 'change', name: 'Loose Change', for: 'any', max: 2, text: 'Tokens fly to you, and crooks drop more.' },
  { id: 'wind', name: 'Second Wind', for: 'any', max: 1, text: 'Once per crime, shrug off a knockout.' },
  { id: 'crowd', name: 'Crowd Pleaser', for: 'any', max: 2, text: 'Style fades slower and fills the Merge meter faster.' },
  { id: 'ink', name: 'Bottomless Ink', for: 'glove', max: 3, text: 'Ink refills 35% faster.' },
  { id: 'nib', name: 'Broad Nib', for: 'glove', max: 3, text: 'Drafts hit 25% harder and last longer.' },
  { id: 'twin', name: 'Carbon Copy', for: 'glove', max: 1, text: 'Cannons and hammers are drafted in pairs.' },
  { id: 'redink', name: 'Red Ink', for: 'glove', max: 2, text: 'Overcharged bursts are huge and never hurt you.' },
  { id: 'auto', name: 'Doodler', for: 'glove', max: 2, text: 'Paper planes launch themselves in a fight.' },
  { id: 'carriage', name: 'Extra Carriage', for: 'merge', max: 2, text: 'Freight Train lasts 5 seconds longer.' },
  { id: 'overtime', name: 'Overtime', for: 'merge', max: 1, text: 'Knockouts while merged add a second.' },
  { id: 'coal', name: 'Coal Shower', for: 'merge', max: 2, text: 'Freight Train leaves fire on the road behind it.' },
];
export const byId = (id: string) => UPGRADES.find((u) => u.id === id)!;
/** These join the pool as you earn reputation across runs. */
export const LOCKED = ['route', 'fuse', 'auto', 'redink', 'overtime', 'coal', 'longarm', 'wind'];
export const START_POOL = UPGRADES.map((u) => u.id).filter((id) => !LOCKED.includes(id));

export const lv = (w: World, id: string) => w.up[id] ?? 0;

export function openOffer(w: World) {
  const hero = w.players[0].base;
  const open = UPGRADES.filter((u) => w.pool.includes(u.id) && lv(w, u.id) < u.max && (u.for === 'any' || u.for === 'merge' || u.for === hero || (u.for === 'glove' && w.gloveFound)));
  const out: string[] = [];
  while (out.length < 3 && open.length) {
    const weight = open.map((u) => (u.for === hero ? 2.4 : 1) * (lv(w, u.id) ? 1.5 : 1) * ((w.bias === 'hero' && u.for === hero) || (w.bias === 'glove' && u.for === 'glove') || (w.bias === 'merge' && u.for === 'merge') ? 3 : 1));
    let r = nextRandom(w) * weight.reduce((a, b) => a + b, 0), k = 0;
    while (k < open.length - 1 && (r -= weight[k]) > 0) k++;
    out.push(open.splice(k, 1)[0].id);
  }
  w.picks--;
  if (!out.length) { w.tokens += 25; return; }
  w.offer = out;
  const p = w.players[0];
  emit(w, 'offer', p.x, p.y, p.z);
}

export function takeOffer(w: World, n: number) {
  const id = w.offer?.[n];
  if (!id) return;
  w.up[id] = lv(w, id) + 1;
  w.offer = null; w.offerT = 0.35; w.bias = 'tokens';
  if (id === 'hat') for (const p of w.players) p.hp = 100;
  const p = w.players[0];
  p.invuln = Math.max(p.invuln, 1);
  emit(w, 'upgrade', p.x, p.y + 1, p.z, w.up[id], id);
}
