import { BLUEPRINTS, Btn, type InputFrame, type Look } from '../sim/types';
import { type Menu, Pad, type PadKey } from './pad';

export type Device = 'keys' | 'touch' | 'pad';

// Never use Ctrl, Alt or Cmd: with another key they close the tab or quit the browser, and a page cannot stop that.
const KEYS: Record<string, number> = {
  Space: Btn.Jump, KeyC: Btn.Down, ShiftLeft: Btn.Dodge, ShiftRight: Btn.Dodge, KeyE: Btn.Merge, KeyF: Btn.Glove, KeyR: Btn.NextBlueprint, KeyQ: Btn.NextBlueprint,
  KeyJ: Btn.Attack, KeyK: Btn.Special,
};

/** How forgiving the crosshair is, in radians. Thumbs need more help than a mouse. */
const EASE: Record<Device, number> = { keys: 0.012, pad: 0.045, touch: 0.07 };

/** Reads keyboard, mouse, touch and gamepad, and turns whichever is in use into one InputFrame. */
export class Input {
  device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  onDevice: (d: Device) => void = () => {};
  onPause: () => void = () => {};
  /** The controller moved about a menu, or scrolled it. */
  onMenu: (m: Menu) => void = () => {}; onScroll: (n: number) => void = () => {};
  /** Something worth saying about a controller. */
  onNote: (text: string) => void = () => {};
  private pad = new Pad();
  /** Swap between recorded and synthesised sound. */
  onCompare: () => void = () => {};
  private down = new Set<string>(); private held = 0; private latch = 0; private blueprint = -1;
  /** Camera turn since the last frame, in radians. */
  private turn = { x: 0, y: 0 };
  private stick = { x: 0, y: 0 };
  /** While upgrade cards are up, buttons and number keys choose a card instead. */
  choosing = false; playing = false; sensitivity = 1; invert = false; rumbling = true;
  private pick = -1;

  constructor(canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; // a browser shortcut, not a move
      if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) this.onPause(); return; }
      if (e.code === 'Space' || e.code.startsWith('Arrow') || (e.code in KEYS && e.target === document.body)) e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'KeyN' && this.playing) { this.onCompare(); return; }
      this.use('keys'); this.down.add(e.code);
      if (KEYS[e.code]) this.press(KEYS[e.code]);
      if (/^Digit[1-6]$/.test(e.code)) { const n = +e.code[5] - 1; if (this.choosing) { if (n < 3) this.pick = n; } else if (n < BLUEPRINTS.length) this.blueprint = n; }
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); if (KEYS[e.code]) this.release(KEYS[e.code]); });
    window.addEventListener('blur', () => this.clear());
    window.addEventListener('gamepadconnected', (e) => { if (e.gamepad.mapping !== 'standard' && e.gamepad.buttons.length > 9 && !this.pad.get()) this.onNote('This browser does not know that controller. Try Chrome or Edge.'); });
    window.addEventListener('gamepaddisconnected', () => { if (this.device !== 'pad' || this.pad.get()) return; this.onNote('Controller disconnected'); if (this.playing) this.onPause(); });
    window.addEventListener('mousemove', (e) => {
      if (this.device === 'pad' && (!this.playing || this.choosing) && Math.hypot(e.movementX, e.movementY) > 3) this.use('keys'); // bring the pointer back
      if (this.device === 'touch' || !this.playing || this.choosing) return;
      if (document.pointerLockElement !== canvas && e.target !== canvas) return;
      // Some browsers report one huge jump when the mouse is first captured.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.turn.x += e.movementX * 0.0026; this.turn.y += e.movementY * 0.0021;
    });
    document.addEventListener('pointerlockchange', () => {
      const on = document.pointerLockElement === canvas;
      if (this.locked && !on && !this.letGo && this.playing) this.onPause(); // Esc was pressed
      this.locked = on; this.letGo = false;
    });
    canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.use('keys');
      if (this.playing && !this.locked) this.capture(canvas);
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
  choose(i: number) { this.pick = i; }
  private locked = false; private letGo = false;
  /** Hide the cursor and give the mouse to the camera. Fails quietly where that is not allowed. */
  capture(canvas: HTMLElement) {
    if (this.device !== 'keys') return;
    try { void (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* the camera still turns without it */ }
  }
  free() { if (document.pointerLockElement) { this.letGo = true; document.exitPointerLock(); } }
  clear() { this.held = this.latch = 0; this.down.clear(); this.stick = { x: 0, y: 0 }; this.turn = { x: 0, y: 0 }; this.pick = -1; this.pad.clear(); }

  /** Hook up the on-screen stick and buttons. */
  bindTouch(zone: HTMLElement, look: HTMLElement, base: HTMLElement, knob: HTMLElement, buttons: Iterable<HTMLElement>) {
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

    // Dragging anywhere on the right, buttons included, turns the camera.
    const drag = (n: HTMLElement) => {
      let who = -1, x = 0, y = 0;
      n.addEventListener('pointerdown', (e) => { if (who === -1) { who = e.pointerId; x = e.clientX; y = e.clientY; n.setPointerCapture(who); if (e.pointerType !== 'mouse') this.use('touch'); } });
      n.addEventListener('pointermove', (e) => { if (e.pointerId !== who) return; this.turn.x += (e.clientX - x) * 0.0062; this.turn.y += (e.clientY - y) * 0.0044; x = e.clientX; y = e.clientY; });
      const off = (e: PointerEvent) => { if (e.pointerId === who) who = -1; };
      n.addEventListener('pointerup', off); n.addEventListener('pointercancel', off);
    };
    drag(look);
    for (const b of buttons) {
      const bit = Btn[b.dataset.btn as keyof typeof Btn];
      drag(b);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); b.classList.add('on'); this.press(bit);
        if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8);
      });
      const up = () => { b.classList.remove('on'); this.release(bit); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    }
  }

  /** A knock you can feel: the controller's motors, or the phone's buzzer. `power` runs from 0 to 1. */
  rumble(power: number, ms: number) {
    if (!this.rumbling) return;
    if (this.device === 'pad') void this.pad.get()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, power), weakMagnitude: Math.min(1, power * 0.7 + 0.15) }).catch(() => {});
    else if (this.device === 'touch' && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(Math.round(ms * (0.35 + power * 0.5)));
  }

  /** What is printed on a button of the controller in use. */
  label(k: PadKey) { return this.pad.name(k); }
  /** Read the controller. Call once per drawn frame, before anything else. */
  poll(dt: number) {
    if (this.pad.poll(dt, !this.playing || this.choosing, this.device === 'pad', { menu: (m) => (m === 'start' && this.playing ? this.onPause() : this.onMenu(m)), pause: () => this.onPause(), scroll: (n) => this.onScroll(n) })) this.use('pad');
  }

  /** Camera turn since last asked. Call once per drawn frame. */
  look(dt: number) {
    const v = this.pad.view, f = Math.hypot(v.x, v.y); // gentle near the middle, for aiming
    let x = this.turn.x * this.sensitivity, y = this.turn.y * this.sensitivity;
    x += v.x * f * 3.4 * this.sensitivity * dt; y += v.y * f * 2.1 * this.sensitivity * dt;
    const k = (c: string) => (this.down.has(c) ? 1 : 0);
    x += (k('ArrowRight') - k('ArrowLeft')) * 2.4 * dt; y += (k('ArrowDown') - k('ArrowUp')) * 1.4 * dt;
    this.turn = { x: 0, y: 0 };
    return { x, y: this.invert ? -y : y };
  }

  /** Build this step's input. Movement is relative to where the camera is looking. `look` is the line through the middle of the screen, and `cross` is for a hero who always aims along it. */
  sample(yaw: number, look?: Omit<Look, 'ease'>, cross = !!look): InputFrame {
    let sx = 0, sy = 0, buttons = this.held | this.latch | this.pad.held | this.pad.latch;
    const k = (c: string) => this.down.has(c);
    if (k('KeyD')) sx++; if (k('KeyA')) sx--; if (k('KeyW')) sy++; if (k('KeyS')) sy--;
    const l = Math.hypot(sx, sy); if (l > 1) { sx /= l; sy /= l; }

    const g = this.pad.stick; if (g.x || g.y) { sx = g.x; sy = g.y; }
    if (this.device === 'touch' && (this.stick.x || this.stick.y)) { sx = this.stick.x; sy = this.stick.y; }

    const s = Math.sin(yaw), c = Math.cos(yaw), mx = sx * c + sy * s, mz = sy * c - sx * s, m = Math.hypot(mx, mz);
    // Attacks go where you push. Standing still, they go where you look.
    const aim = m > 0.25 && !cross ? { x: mx / m, z: mz / m } : { x: s, z: c };
    const out: InputFrame = { mx, mz, ax: aim.x, az: aim.z, buttons, blueprint: this.blueprint, pick: this.choosing ? this.pick : -1 };
    if (look) out.look = { ...look, ease: EASE[this.device] };
    this.latch = this.pad.latch = 0; this.blueprint = -1; this.pick = -1;
    return out;
  }
}
