import { T } from '../config/tuning';
import { districtAt } from './city';
import type { CrimeKind, World } from './types';

/** What each district thinks of the heroes. `love` comes from finished jobs, `dread` from wrecked cars. */
export const placeOf = (w: World, x: number, z: number) => (w.places[districtAt(x, z)] ??= { love: 0, dread: 0, last: '' });

export function remember(w: World, x: number, z: number, love: number, dread: number, last: CrimeKind | '' = '') {
  const q = placeOf(w, x, z);
  q.love = Math.min(9, q.love + love); q.dread = Math.max(0, Math.min(9, q.dread + dread));
  if (last) q.last = last;
}

export type Mood = 'loved' | 'feared' | 'known' | '';
export function standing(w: World, x: number, z: number): Mood {
  const q = w.places[districtAt(x, z)];
  if (!q) return '';
  return q.dread - q.love >= T.memory.feared ? 'feared' : q.love >= T.memory.loved ? 'loved' : q.love || q.dread ? 'known' : '';
}

const DEEDS: Partial<Record<CrimeKind, string[]>> = {
  van: ['You got my stuff back!', 'That van never stood a chance!'], shakedown: ['They left us alone, thanks to you!', 'No more fees on this street!'],
  tram: ['I was on that tram!', 'You stopped a tram! With your hands!'], locks: ['Free parking!', 'You broke my meter. I love you.'],
  roofs: ['You got my sister off the roof!', 'Best view I ever had!'], blimp: ['You shot down a blimp!', 'It landed on my shed!'],
  party: ['Best party ever!', 'Same time next week?'], parcel: ['We heard it go off at sea!', 'I nearly signed for that!'], duel: ['You beat a lieutenant!', 'Did you see their face?'],
  press: ['I can hear myself think again!', 'That press was going to blow!'], heist: ['My savings were in there!', 'You outran a getaway van!'],
  wheel: ['I have never been so sick!', 'You caught my gran in mid-air!'], march: ['We walked right past them!', 'What do we want? You!'],
  convoy: ['Three trucks! Three!', 'That was my toll money!'], runaway: ['I set my watch by that train!', 'You uncoupled it! At that speed!'], breakin: ['Drinks are on the Treasury!', 'I got my fine back!'],
  ship: ['They never got out of the bay!', 'You sank my commute. Worth it!'], chase: ['You got my necklace back!', 'I saw you up on the roofs!'],
};
const NAMES = { quickstep: 'Quickstep', tonnage: 'Tonnage', plumbline: 'Plumbline', freight: 'Freight Train' };

/** Something a passer-by would say, given what you have done around here. */
export function remark(w: World, x: number, z: number, hero: keyof typeof NAMES, roll: number): string {
  const q = w.places[districtAt(x, z)], m = standing(w, x, z), from = (a: string[]) => a[Math.min(a.length - 1, Math.floor(roll * a.length))];
  if (m === 'feared') return from(['Not my car!', 'Hide the scooter!', `${NAMES[hero]}? Run!`, 'My insurance went up!']);
  const said = q?.last ? DEEDS[q.last] : undefined;
  if (said && roll < 0.55) return from([...said, ...said]);
  if (m === 'loved') return from(['Our hero!', `We love you, ${NAMES[hero]}!`, 'Free snacks for life!', `Go ${NAMES[hero]}!`]);
  return m === 'known' ? from([`It's ${NAMES[hero]}!`, 'You again!', 'Hey, I saw you fight!']) : 'Hi!';
}
