import { describe, expect, it } from 'vitest';
import { Geo } from '../src/render/geo';
import { MODELS } from '../src/render/models';

const points = (g: Geo) => (g as unknown as { pos: number[] }).pos;

describe('models', () => {
  it.each(Object.keys(MODELS))('builds %s', (kind) => {
    const parts = Object.values(MODELS[kind]());
    expect(parts.length).toBeGreaterThan(0);
    for (const p of parts) expect(points(p.geo).every(Number.isFinite)).toBe(true);
  });

  it.each([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('builds a ball with %i sides', (n) => {
    const p = points(new Geo(0).ball(0, 0, 0, 1, 1, 1, 0xffffff, { n }));
    expect(p.length).toBeGreaterThan(0);
    expect(p.every(Number.isFinite)).toBe(true);
  });

  it('has a model for everything the game can put on the street', () => {
    const kinds = ['quickstep', 'tonnage', 'plumbline', 'freight', 'attendant', 'barrier', 'booter', 'bruiser', 'thief', 'tow', 'towBig', 'lt0', 'lt1', 'lt2',
      'civ0', 'civ1', 'civ2', 'truck', 'parcel', 'tomato', 'meteor', 'glove', 'boss', 'bang', 'star', 'ward', 'lt3', 'impounder', 'repo', 'coner', 'collector', 'mine', 'wreck', 'signquickstep', 'signtonnage', 'signplumbline', 'signfreight', 'toll', 'tollOff', 'camera', 'cameraOff', 'billboard', 'billboardOff', 'ship', 'boiler', 'boilerOff', 'cargo', 'ram', 'furnace', 'vault', 'vaultOff', 'cups', 'motor', 'motorOff', 'blockade', 'blockadeOff', 'placard0'];
    expect(kinds.filter((k) => !MODELS[k])).toEqual([]);
  });
});
