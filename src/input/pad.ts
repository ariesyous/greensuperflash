import { Btn } from '../sim/types';

export type PadKey = 'A' | 'B' | 'X' | 'Y' | 'LB' | 'RB' | 'LT' | 'RT' | 'Start';
export type Menu = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'start';

/** The browser gives every controller it knows the same button numbers, wherever they sit and whatever is printed on them. */
const PLAY: Record<number, number> = {
  0: Btn.Jump, 1: Btn.Dodge, 2: Btn.Attack, 3: Btn.Special, 4: Btn.Down, 5: Btn.Merge, 12: Btn.Glove, 14: Btn.NextBlueprint, 15: Btn.NextBlueprint,
  6: Btn.Jump, 7: Btn.Attack, // the triggers again, so the right thumb can stay on the camera while you fly and fight
};
const SONY: Record<PadKey, string> = { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', Start: 'Options' };
const WAYS: Menu[] = ['up', 'down', 'left', 'right'];

/** A stick's push as a direction and a strength from 0 to 1. Worn sticks never quite rest in the middle or reach the edge. */
export function push(x: number, y: number, dead = 0.16) {
  const d = Math.hypot(x, y), k = d > dead ? Math.min(1, (d - dead) / (0.94 - dead)) / d : 0;
  return { x: x * k, y: y * k };
}

/** One controller, read once per drawn frame. While playing it holds buttons down, and in a menu it moves about. */
export class Pad {
  sony = false;
  /** Buttons down for the game now, and those pressed since it last asked. */
  held = 0; latch = 0;
  stick = { x: 0, y: 0 }; view = { x: 0, y: 0 };
  private at = -1; private was = 0; private mute = 0; private menu = true; private hush = 0; private way = -1; private wait = 0;

  /** The controller in use: the last one to have a button pressed, since some computers list extra ones that nobody is holding. */
  get(): Gamepad | null {
    const all = [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g?.connected && g.mapping === 'standard');
    const mine = all.find((g) => g.index === this.at), g = mine?.buttons.some((b) => b.pressed) ? mine : all.find((o) => o.buttons.some((b) => b.pressed)) ?? mine ?? all[0] ?? null;
    if (g && g.index !== this.at) { this.at = g.index; this.sony = /054c|dualsense|dualshock|playstation/i.test(g.id); this.was = bits(g); }
    if (!g) this.at = -1;
    return g;
  }
  name(k: PadKey) { return this.sony ? SONY[k] : k; }
  /** Whatever is down now belongs to the last screen. It counts again once it has been let go. */
  clear() { this.held = this.latch = 0; this.mute |= this.was; }

  /** `menu` is whether there is something to choose, and `mine` whether this was already the device in use. Returns true if it was touched. */
  poll(dt: number, menu: boolean, mine: boolean, on: { menu: (m: Menu) => void; pause: () => void; scroll: (n: number) => void }): boolean {
    const g = this.get();
    if (!g) { this.held = this.latch = this.was = 0; this.stick = { x: 0, y: 0 }; this.view = { x: 0, y: 0 }; return false; }
    const now = bits(g), hit = now & ~this.was; this.was = now;
    this.stick = push(g.axes[0], -g.axes[1]); this.view = push(g.axes[2], g.axes[3]);
    const used = !!hit || !!(this.stick.x || this.stick.y || this.view.x || this.view.y);
    if (menu !== this.menu) { this.menu = menu; this.mute |= now; this.hush = menu ? 0.6 : 0; } // hammering attack must not pick the first card dealt
    this.mute &= now; this.hush -= dt;
    if (!menu) {
      this.held = down(now & ~this.mute); this.latch |= down(hit & ~this.mute); this.way = -1;
      if (hit & (1 << 9)) on.pause();
      return used;
    }
    this.held = this.latch = 0;
    const s = this.stick, far = Math.max(Math.abs(s.x), Math.abs(s.y)) > 0.55, d = [12, 13, 14, 15].findIndex((b) => now & (1 << b));
    const way = d >= 0 ? d : far ? (Math.abs(s.x) > Math.abs(s.y) ? (s.x < 0 ? 2 : 3) : s.y > 0 ? 0 : 1) : -1, fresh = way !== this.way;
    this.wait -= dt; this.way = way; if (fresh) this.wait = 0.38;
    if (!mine) return used; // the first touch only shows where you are
    if (hit & (1 << 9)) { on.menu('start'); return used; }
    if (way >= 0 && (fresh || this.wait <= 0)) { if (!fresh) this.wait = 0.12; on.menu(WAYS[way]); }
    if (this.view.y) on.scroll(this.view.y * 1100 * dt);
    if (this.hush > 0) return used;
    if (hit & 1) on.menu('ok'); else if (hit & 2) on.menu('back');
    return used;
  }
}
const bits = (g: Gamepad) => g.buttons.reduce((n, b, i) => (b.pressed ? n | (1 << i) : n), 0);
const down = (n: number) => Object.entries(PLAY).reduce((b, [i, bit]) => (n & (1 << +i) ? b | bit : b), 0);
