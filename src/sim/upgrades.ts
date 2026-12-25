import { T } from '../config/tuning';
import { choosing, decide } from './bridge';
import { emit, heal } from './combat';
import { tighten } from './grip';
import { CREDIT, nextRandom, OFFER, pick, stream } from './rng';
import { rule } from './surcharge';
import type { BaseHero, World } from './types';

export interface Upgrade { id: string; name: string; for: BaseHero | 'any' | 'glove' | 'merge'; max: number; text: string;
  /** A fusion: only offered once you own both of these. */
  from?: [string, string];
  /** A devil's bargain: what it costs you, for the rest of the run. */
  cost?: string;
}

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
  { id: 'bold', name: 'Bold Line', for: 'plumbline', max: 3, text: 'Your beam is wider and cuts through one more crook.' },
  { id: 'prism', name: 'Prism', for: 'plumbline', max: 3, text: 'The beam bends on to one more crook nearby.' },
  { id: 'tools', name: 'Heavy Stock', for: 'plumbline', max: 3, text: 'Set square, compass and crane hit 25% harder.' },
  { id: 'cartridge', name: 'Spare Cartridge', for: 'plumbline', max: 2, text: 'The pen lasts longer and tools come back sooner.' },
  { id: 'table', name: 'Light Table', for: 'plumbline', max: 2, text: 'Hover and fly 18% faster.' },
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
  { id: 'devil', name: 'Fire Devil', for: 'quickstep', max: 1, from: ['heels', 'tailwind'], text: 'Slipstream becomes a burning whirlwind that hunts crooks after you let it go.' },
  { id: 'skip', name: 'Hopscotch', for: 'quickstep', max: 1, from: ['parcel', 'express'], text: 'Every dash that lands bounces you up, ready to strike again. Never touch the ground.' },
  { id: 'meteor', name: 'Meteor Shift', for: 'tonnage', max: 1, from: ['seismic', 'feather'], text: 'Drop Load from up high brings burning rubble down on every crook around.' },
  { id: 'wreck', name: 'Wrecking Ball', for: 'tonnage', max: 1, from: ['magnet', 'nib'], text: 'Whatever you throw turns to violet light and bounces from crook to crook.' },
  { id: 'kaleido', name: 'Kaleidoscope', for: 'plumbline', max: 1, from: ['prism', 'bold'], text: 'The beam splits to hit every crook in sight at once.' },
  { id: 'plan', name: 'Moving Floor Plan', for: 'plumbline', max: 1, from: ['tools', 'table'], text: 'The compass keeps spinning around you for as long as the fight lasts.' },
  { id: 'encore', name: 'Second Take', for: 'any', max: 1, from: ['timing', 'strong'], text: 'A perfect dodge sets off a blast and readies every move.' },
  { id: 'watch', name: 'Neighborhood Watch', for: 'any', max: 1, from: ['crowd', 'change'], text: 'Passers-by stop filming and start throwing their lunch at crooks.' },
  { id: 'loophole', name: 'Loophole', for: 'any', max: 1, from: ['', ''], text: 'Won from the Adjuster. The move they studied never goes stale and hits 40% harder.' },
  { id: 'blank', name: 'Blank Check', for: 'any', max: 1, text: 'Everything you do hits twice as hard.', cost: 'Nothing heals you any more. Only a knockout gives you a fresh start.' },
  { id: 'short', name: 'Short Circuit', for: 'any', max: 1, text: 'Specials recharge twice as fast.', cost: 'Every special burns some of your health.' },
  { id: 'print', name: 'Easy Credit', for: 'any', max: 1, text: 'Two random upgrades, right now.', cost: 'The Levy tightens its grip on the city.' },
  { id: 'price', name: 'Price on Your Head', for: 'any', max: 1, text: 'Crooks drop three times the tokens.', cost: 'Every crew brings two more crooks.' },
  { id: 'oneway', name: 'One-Way Ticket', for: 'merge', max: 1, text: 'The Merge meter fills twice as fast.', cost: 'Every hit you take knocks some of it out again.' },
];
export const byId = (id: string) => UPGRADES.find((u) => u.id === id)!;
/** These join the pool as you earn reputation across runs. */
export const LOCKED = ['route', 'fuse', 'auto', 'redink', 'overtime', 'coal', 'longarm', 'wind'];
export const START_POOL = UPGRADES.filter((u) => !u.from && !u.cost && !LOCKED.includes(u.id)).map((u) => u.id);
/** The other half of any fusion this upgrade belongs to, that this hero could still make. */
export const partners = (w: World, id: string) => UPGRADES.filter((u) => u.from?.includes(id) && !lv(w, u.id) && (u.for === 'any' || u.for === chooser(w).base)).map((u) => ({ into: u, other: u.from!.find((q) => q !== id)! })).filter((q) => q.other);

export const lv = (w: World, id: string) => w.up[id] ?? 0;
/** Whose turn it is to pick an upgrade. */
export const chooser = (w: World) => w.players[w.chooser] ?? w.players[0];

/** Something the hero whose turn it is could still use. */
const fits = (w: World, u: Upgrade) => lv(w, u.id) < u.max && (u.for === 'any' || u.for === 'merge' || u.for === chooser(w).base || (u.for === 'glove' && w.gloveFound));

export function openOffer(w: World) {
  w.chooser = (w.chooser + 1) % w.players.length;
  const hero = chooser(w).base, s = stream(w.seed, OFFER, w.offers++), most = rule(w, 'slim') ? 2 : 3;
  const open = UPGRADES.filter((u) => w.pool.includes(u.id) && fits(w, u));
  const out = UPGRADES.filter((u) => u.from && !lv(w, u.id) && u.from.every((q) => lv(w, q)) && (u.for === 'any' || u.for === hero)).slice(0, 1).map((u) => u.id);
  const deals = UPGRADES.filter((u) => u.cost && !lv(w, u.id)), deal = w.solved > 1 && nextRandom(s) < T.bargain.chance && deals.length ? pick(s, deals) : null;
  while (out.length < (deal ? most - 1 : most) && open.length) {
    const weight = open.map((u) => (u.for === hero ? 2.4 : 1) * (lv(w, u.id) ? 1.3 : 1) * (partners(w, u.id).some((q) => lv(w, q.other)) && !lv(w, u.id) ? 2.6 : 1) * ((w.bias === 'hero' && u.for === hero) || (w.bias === 'glove' && u.for === 'glove') || (w.bias === 'merge' && u.for === 'merge') ? 3 : 1));
    let r = nextRandom(s) * weight.reduce((a, b) => a + b, 0), k = 0;
    while (k < open.length - 1 && (r -= weight[k]) > 0) k++;
    out.push(open.splice(k, 1)[0].id);
  }
  if (deal) out.push(deal.id); // always the last card, and never the only kind on the table
  w.picks--;
  if (!out.length) { w.tokens += 25; return; }
  w.offer = out;
  const p = chooser(w);
  emit(w, 'offer', p.x, p.y, p.z);
}

export function takeOffer(w: World, n: number) {
  if (choosing(w)) { decide(w, n); return; }
  const id = w.offer?.[n];
  if (!id) return;
  w.up[id] = lv(w, id) + 1;
  w.offer = null; w.offerT = 0.35; w.bias = 'tokens';
  if (id === 'hat') for (const p of w.players) heal(w, p, 100);
  const p = chooser(w);
  if (byId(id).cost) emit(w, 'bargain', p.x, p.y + 2, p.z, 0, id);
  if (id === 'print') {
    const s = stream(w.seed, CREDIT);
    for (let n = 0; n < 2; n++) { const open = UPGRADES.filter((u) => w.pool.includes(u.id) && fits(w, u)); if (open.length) { const u = pick(s, open); w.up[u.id] = lv(w, u.id) + 1; emit(w, 'upgrade', p.x, p.y + 1, p.z, w.up[u.id], u.id); } }
    tighten(w, T.bargain.grip);
  }
  for (const q of w.players) q.invuln = Math.max(q.invuln, 1);
  emit(w, 'upgrade', p.x, p.y + 1, p.z, w.up[id], id);
  if (byId(id).from) emit(w, 'fused', p.x, p.y + 1, p.z, 0, id);
}
