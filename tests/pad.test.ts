import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Menu, Pad, push } from '../src/input/pad';
import { Btn } from '../src/sim/types';

/** A stand-in for the browser's list of controllers. */
const one = (index = 0, id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)') => ({ index, id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) });
let list: ReturnType<typeof one>[] = [], was: PropertyDescriptor | undefined;
beforeEach(() => { was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => list }, configurable: true }); });
afterEach(() => { if (was) Object.defineProperty(globalThis, 'navigator', was); });

function rig(g = one()) {
  list = [g]; const pad = new Pad(), did: (Menu | 'pause')[] = [];
  const poll = (menu: boolean, dt = 1 / 60, mine = true) => pad.poll(dt, menu, mine, { menu: (m) => did.push(m), pause: () => did.push('pause'), scroll: () => {} });
  const hold = (...n: number[]) => g.buttons.forEach((b, i) => { b.pressed = n.includes(i); });
  poll(true, 1); return { g, pad, did, poll, hold };
}

describe('a controller', () => {
  it('attacks and flies from the triggers as well as the face buttons', () => {
    const { pad, poll, hold } = rig(); poll(false);
    for (const [n, bit] of [[2, Btn.Attack], [7, Btn.Attack], [0, Btn.Jump], [6, Btn.Jump], [1, Btn.Dodge], [3, Btn.Special]]) { hold(n); poll(false); expect(pad.held).toBe(bit); hold(); poll(false); expect(pad.held).toBe(0); }
  });
  it('remembers a press that was over before the game asked', () => {
    const { pad, poll, hold } = rig(); poll(false); hold(7); poll(false); hold(); poll(false); expect(pad.latch).toBe(Btn.Attack);
  });
  it('does not carry the button that chose something into the game', () => {
    const { pad, did, poll, hold } = rig(); hold(0); poll(true); expect(did).toEqual(['ok']);
    poll(false); poll(false); expect(pad.held | pad.latch).toBe(0);
    hold(); poll(false); hold(0); poll(false); expect(pad.held).toBe(Btn.Jump);
  });
  it('does not take the first card because somebody was hammering a button', () => {
    const { did, poll, hold } = rig(); poll(false); hold(0); poll(false); poll(true); hold(); poll(true); hold(0); poll(true); expect(did).toEqual([]);
    hold(); poll(true, 0.7); hold(0); poll(true); expect(did).toEqual(['ok']);
  });
  it('steps once for a push of the stick, then repeats while it is held', () => {
    const { g, did, poll } = rig(); g.axes[1] = 1; poll(true); poll(true); expect(did).toEqual(['down']);
    for (let i = 0; i < 60; i++) poll(true); expect(did.length).toBeGreaterThan(4); expect(did.length).toBeLessThan(9);
  });
  it('only shows where you are on the first touch in a menu', () => {
    const { did, poll, hold } = rig(); hold(0); expect(poll(true, 1 / 60, false)).toBe(true); expect(did).toEqual([]);
  });
  it('pauses with Start, and Start answers a menu too', () => {
    const { did, poll, hold } = rig(); poll(false); hold(9); poll(false); hold(); poll(true); hold(9); poll(true); expect(did).toEqual(['pause', 'start']);
  });
  it('is named after what is printed on it', () => {
    const xbox = rig().pad, sony = rig(one(0, 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).pad, other = rig(one(0, 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).pad;
    expect([xbox.name('X'), sony.name('X'), other.name('X')]).toEqual(['X', '□', 'X']); expect(sony.name('RT')).toBe('R2');
  });
  it('is the one being pressed when a computer lists several', () => {
    const { pad, poll } = rig(), real = one(1); list.push(real); poll(false); real.buttons[7].pressed = true; poll(false); poll(false); expect(pad.get()!.index).toBe(1); real.buttons[7].pressed = false; poll(false); expect(pad.get()!.index).toBe(1);
  });
  it('lets go of everything when it is unplugged', () => {
    const { g, pad, poll, hold } = rig(); poll(false); hold(7); g.axes[0] = 1; poll(false); list = []; poll(false); expect(pad.held | pad.latch).toBe(0); expect(pad.stick.x).toBe(0);
  });
  it('ignores a stick that does not quite rest in the middle, and reaches full speed before the edge', () => {
    expect(push(0.1, -0.1)).toEqual({ x: 0, y: -0 }); expect(push(0.95, 0).x).toBeCloseTo(1); expect(Math.hypot(...Object.values(push(1, 1)))).toBeCloseTo(1); expect(push(0.2, 0).x).toBeLessThan(0.1);
  });
});
