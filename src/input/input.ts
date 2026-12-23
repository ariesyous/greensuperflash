import { toWorld } from '../render/view';
import { Btn, type InputFrame } from '../sim/types';

export type Device = 'keys' | 'touch' | 'pad';

const KEYS: Record<string, number> = {
  Space: Btn.Jump, ControlLeft: Btn.Down, KeyC: Btn.Down, KeyQ: Btn.Swap, KeyE: Btn.Merge, KeyF: Btn.Glove, KeyR: Btn.NextBlueprint,
  KeyJ: Btn.Attack, KeyK: Btn.Special,
};
const PAD: Record<number, number> = {
  0: Btn.Jump, 1: Btn.Down, 2: Btn.Attack, 3: Btn.Special, 4: Btn.Swap, 5: Btn.Merge, 7: Btn.Glove, 6: Btn.NextBlueprint, 15: Btn.NextBlueprint,
};

/** Reads keyboard, mouse, touch and gamepad, and turns whichever is in use into one InputFrame. */
export class Input {
  device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  onDevice: (d: Device) => void = () => {};
  onPause: () => void = () => {};
  private down = new Set<string>(); private held = 0; private latch = 0; private blueprint = -1;
  private mouse = { x: 0, y: 0, active: false };
  private stick = { x: 0, y: 0 }; private drag = { x: 0, y: 0 };
  private padStart = false;

  constructor(canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) this.onPause(); return; }
      if (e.code === 'Space' || e.code.startsWith('Arrow') || (e.code in KEYS && !e.metaKey && e.target === document.body)) e.preventDefault();
      if (e.repeat) return;
      this.use('keys'); this.down.add(e.code);
      if (KEYS[e.code]) this.press(KEYS[e.code]);
      if (/^Digit[1-4]$/.test(e.code)) this.blueprint = +e.code[5] - 1;
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); if (KEYS[e.code]) this.release(KEYS[e.code]); });
    window.addEventListener('blur', () => this.clear());
    window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.mouse = { x: e.clientX, y: e.clientY, active: true }; });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.use('keys'); this.mouse = { x: e.clientX, y: e.clientY, active: true };
      this.press(e.button === 2 ? Btn.Special : Btn.Attack);
    });
    window.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') this.release(e.button === 2 ? Btn.Special : Btn.Attack); });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { if (e.deltaY && this.device === 'keys') this.latch |= Btn.NextBlueprint; }, { passive: true });
  }

  private use(d: Device) { if (d !== this.device) { this.device = d; this.onDevice(d); } }
  press(b: number) { this.held |= b; this.latch |= b; }
  release(b: number) { this.held &= ~b; }
  select(i: number) { this.blueprint = i; }
  clear() { this.held = this.latch = 0; this.down.clear(); this.stick = { x: 0, y: 0 }; this.drag = { x: 0, y: 0 }; }

  /** Hook up the on-screen stick and buttons. */
  bindTouch(zone: HTMLElement, base: HTMLElement, knob: HTMLElement, buttons: Iterable<HTMLElement>) {
    let id = -1, ox = 0, oy = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - ox, dy = e.clientY - oy, d = Math.hypot(dx, dy), m = Math.min(1, d / 52);
      const k = d > 0 ? m / d : 0;
      this.stick = { x: dx * k, y: -dy * k };
      knob.style.transform = `translate(${dx * k * 44}px, ${dy * k * 44}px)`;
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1; this.stick = { x: 0, y: 0 }; knob.style.transform = ''; base.classList.remove('live');
    };
    zone.addEventListener('pointerdown', (e) => {
      if (id !== -1) return;
      this.use(e.pointerType === 'mouse' ? this.device : 'touch');
      id = e.pointerId; ox = e.clientX; oy = e.clientY;
      zone.setPointerCapture(id);
      base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('live');
      e.preventDefault();
    });
    zone.addEventListener('pointermove', move); zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);

    for (const b of buttons) {
      const bit = Btn[b.dataset.btn as keyof typeof Btn];
      let start: { x: number; y: number } | null = null;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on');
        if (e.pointerType !== 'mouse') this.use('touch');
        start = { x: e.clientX, y: e.clientY };
        // Attack fires on release so it can be dragged to aim; everything else is instant.
        if (bit !== Btn.Attack) this.press(bit);
        if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8);
      });
      b.addEventListener('pointermove', (e) => {
        if (!start || bit !== Btn.Attack) return;
        const dx = e.clientX - start.x, dy = e.clientY - start.y, d = Math.hypot(dx, dy);
        this.drag = d > 22 ? { x: dx / d, y: -dy / d } : { x: 0, y: 0 };
        b.style.setProperty('--aim', d > 22 ? `${Math.atan2(dx, -dy)}rad` : '0rad'); b.classList.toggle('aiming', d > 22);
      });
      const up = () => {
        if (!start) return;
        start = null; b.classList.remove('on', 'aiming');
        if (bit === Btn.Attack) { this.latch |= bit; this.fired = this.drag; this.drag = { x: 0, y: 0 }; } else this.release(bit);
      };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    }
  }
  private fired = { x: 0, y: 0 };

  /** Build this step's input. `aimFrom` converts the mouse position into a direction from the hero. */
  sample(aimFrom: (px: number, py: number) => { x: number; z: number }): InputFrame {
    let sx = 0, sy = 0, buttons = this.held | this.latch, aim = { x: 0, z: 0 };
    const k = (...c: string[]) => c.some((q) => this.down.has(q));
    if (k('KeyD', 'ArrowRight')) sx++; if (k('KeyA', 'ArrowLeft')) sx--;
    if (k('KeyW', 'ArrowUp')) sy++; if (k('KeyS', 'ArrowDown')) sy--;
    const l = Math.hypot(sx, sy); if (l > 1) { sx /= l; sy /= l; }

    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g?.connected || g.mapping !== 'standard') continue;
      const gx = g.axes[0], gy = -g.axes[1], rx = g.axes[2], ry = -g.axes[3];
      if (Math.hypot(gx, gy) > 0.22) { sx = gx; sy = gy; this.use('pad'); }
      g.buttons.forEach((b, i) => { if (b.pressed && PAD[i]) { buttons |= PAD[i]; this.use('pad'); } });
      if (g.buttons[9]?.pressed && !this.padStart) this.onPause();
      this.padStart = !!g.buttons[9]?.pressed;
      if (this.device === 'pad' && Math.hypot(rx, ry) > 0.35) aim = toWorld(rx, ry);
      break;
    }
    if (this.device === 'touch') {
      if (this.stick.x || this.stick.y) { sx = this.stick.x; sy = this.stick.y; }
      if (this.latch & Btn.Attack && (this.fired.x || this.fired.y)) aim = toWorld(this.fired.x, this.fired.y);
    } else if (this.device === 'keys' && this.mouse.active) aim = aimFrom(this.mouse.x, this.mouse.y);

    const m = toWorld(sx, sy), out = { mx: m.x, mz: m.z, ax: aim.x, az: aim.z, buttons, blueprint: this.blueprint };
    this.latch = 0; this.blueprint = -1; this.fired = { x: 0, y: 0 };
    return out;
  }
}
