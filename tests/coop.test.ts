import { describe, expect, it } from 'vitest';
import { carryOn, clone, fingerprint, Guest, Host, tidy } from '../src/net/coop';
import { startBoss } from '../src/sim/boss';
import { openOffer } from '../src/sim/upgrades';
import { Btn, type InputFrame, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { bot } from './bot';
import { input } from './helpers';

/** Two browsers and the wire between them. Each message takes `lag` ticks, give or take, but never overtakes another. */
function table(lag: number, jitter = 0, seed = 4) {
  let now = 0, roll = 1;
  const wire = () => { const q: { at: number; text: string }[] = []; let last = 0; return { q, send: (text: string) => { roll = (roll * 16807) % 2147483647; last = Math.max(last, now + lag + (jitter ? roll % jitter : 0)); q.push({ at: last, text }); } }; };
  const up = wire(), down = wire(), host = new Host(down, 'v1'), guest = new Guest(up, 'v1', 'tonnage');
  const pump = () => { now++; while (up.q[0]?.at <= now) host.hear(up.q.shift()!.text); while (down.q[0]?.at <= now) guest.hear(down.q.shift()!.text); };
  const go = (n: number, a: (w: World, n: number) => InputFrame, b: (w: World, n: number) => InputFrame, each?: (n: number) => void) => { for (let i = 0; i < n; i++) { pump(); if (host.world) host.tick(a(host.world, now)); if (guest.world) guest.tick(b(guest.world, now)); each?.(i); } };
  const meet = () => { for (let i = 0; i < 400 && !guest.world; i++) { pump(); if (host.mate && !host.world) host.start(createWorld(seed, 2, { hero: 'quickstep', mate: host.mate })); } };
  return { host, guest, go, meet, pump, down };
}
const real = (g: Guest) => (g as unknown as { real: World }).real;

describe('co-op', () => {
  it('meets, and each side gets the hero they asked for', () => {
    const t = table(5); t.meet(); expect(t.host.world!.players.map((p) => p.hero)).toEqual(['quickstep', 'tonnage']); expect(fingerprint(t.guest.world!)).toBe(fingerprint(t.host.world!));
  });
  it('turns away a partner on a different version', () => {
    let said = ''; const h = new Host({ send: (s) => { said = s; } }, 'v2'); h.hear(JSON.stringify({ k: 'hi', v: 'v1', hero: 'tonnage' })); expect(said).toContain('version'); expect(h.mate).toBe(null);
  });
  it('both copies stay identical through a long, laggy, busy game', () => {
    const t = table(6, 5); t.meet();
    t.go(2000, (w, n) => ({ ...bot(w, n, 'mixed'), pick: w.offer && n % 20 === 0 ? 0 : -1 }), (w, n) => input({ pick: w.offer && n % 20 === 0 ? 1 : -1, mx: Math.sin(n / 50), mz: Math.cos(n / 70), buttons: n % 40 < 3 ? Btn.Attack : n % 90 < 4 ? Btn.Jump : 0 }));
    expect(t.guest.syncs).toBe(0); expect(real(t.guest).tick).toBeGreaterThan(1500);
    for (let i = 0; i < 60; i++) t.pump(); expect(Math.abs(real(t.guest).tick - t.host.world!.tick)).toBeLessThan(3);
    expect(t.host.world!.solved + t.host.world!.lost + t.host.world!.crimes.length).toBeGreaterThan(0);
  }, 30000);
  it('your own hero answers at once, not after the round trip', () => {
    const t = table(12); t.meet(); t.go(60, () => input(), () => input()); const x = t.guest.world!.players[1].x; t.go(6, () => input(), () => input({ mx: 1 }));
    expect(t.guest.world!.players[1].x).toBeGreaterThan(x + 0.05); expect(t.host.world!.players[1].x).toBeCloseTo(x, 1);
  });
  it('the guest never runs far ahead, and catches up after a stall', () => {
    const t = table(4); t.meet(); for (let i = 0; i < 200; i++) t.guest.tick(input({ mx: 1 })); expect(t.guest.waiting).toBe(true);
    t.go(300, () => input(), () => input({ mx: 1 })); expect(t.guest.waiting).toBe(false); expect((t.guest as unknown as { pending: unknown[] }).pending.length).toBeLessThan(20);
  });
  it('puts itself right if the two copies drift apart', () => {
    const t = table(5); t.meet(); t.go(100, () => input(), () => input()); real(t.guest).players[0].x += 3;
    t.go(400, () => input({ mz: 1 }), () => input()); expect(t.guest.syncs).toBe(1); for (let i = 0; i < 30; i++) t.pump(); expect(real(t.guest).players[0].x).toBeCloseTo(t.host.world!.players[0].x, 0);
  });
  it('puts itself right even while the game is stopped for an upgrade', () => {
    const t = table(5); t.meet(); t.go(100, () => input(), () => input()); const w = t.host.world!; w.players[0].x += 4; openOffer(w); // the guest knows nothing of either
    t.go(200, () => input(), () => input()); expect(t.guest.world!.offer).toEqual(w.offer); expect(real(t.guest).players[0].x).toBeCloseTo(w.players[0].x, 1);
    t.go(60, (_, n) => input({ pick: w.chooser === 0 && n % 10 === 0 ? 0 : -1 }), (_, n) => input({ pick: w.chooser === 1 && n % 10 === 0 ? 0 : -1 })); expect(w.offer).toBe(null); expect(t.guest.world!.offer).toBe(null);
  });
  it('upgrades take turns, and only the player whose turn it is can pick', () => {
    const t = table(3); t.meet(); const w = t.host.world!; openOffer(w); const first = w.chooser; step(w, [0, 1].map((i) => input({ pick: i === first ? -1 : 1 }))); expect(w.offer).not.toBe(null);
    step(w, [0, 1].map((i) => input({ pick: i === first ? 0 : -1 }))); expect(w.offer).toBe(null); openOffer(w); expect(w.chooser).toBe(1 - first);
  });
  it('shrugs off nonsense from the other side', () => {
    const f = tidy({ mx: 1e9, mz: NaN, ax: 'x', buttons: 1e12, blueprint: 77, pick: -5, look: { dx: Infinity } } as unknown as InputFrame); expect(f).toEqual({ mx: 1, mz: 0, ax: 0, az: 0, buttons: 0, blueprint: -1, pick: -1 });
    const t = table(1); t.meet(); for (const s of ['', 'null', '[]', '{"k":"in"}', '{"k":"in","s":0,"f":[null,{}]}', '{"k":"hi"}', '5']) expect(() => t.host.hear(s)).not.toThrow(); t.go(60, () => input(), () => input()); expect(Number.isFinite(t.host.world!.players[1].x)).toBe(true);
  });
  it('whoever is left carries on alone, even mid-merge', () => {
    for (const me of [0, 1]) {
      const t = table(2); t.meet(); const w = t.host.world!; w.players[1].x = w.players[0].x + 1; w.players[1].z = w.players[0].z; w.meter = 100;
      t.go(40, () => input({ buttons: Btn.Merge }), () => input({ buttons: Btn.Merge })); expect(w.players.some((p) => p.hero === 'freight')).toBe(true);
      const solo = carryOn(me ? t.guest : t.host); expect(solo.players.length).toBe(1); expect(solo.players[0].slot).toBe(0); expect(solo.players[0].rider).toBe(-1); expect(solo.players[0].hero).not.toBe('freight');
      for (let i = 0; i < 120; i++) step(solo, [input({ mx: 1 })]); expect(Number.isFinite(solo.players[0].x)).toBe(true);
    }
  });
  it('a copy shares nothing with the original', () => { const w = createWorld(2, 2); const c = clone(w); expect(c).toEqual(w); c.players[0].run.seen.push(1); expect(w.players[0].run.seen.length).toBe(0); });
  it('two heroes make for tougher bosses', () => { const a = createWorld(1), b = createWorld(1, 2); startBoss(a); startBoss(b); expect(b.boss!.coreMax).toBeGreaterThan(a.boss!.coreMax * 1.3); });
});
