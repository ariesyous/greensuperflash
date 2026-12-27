import type { Box } from './city';

/** Squares of the map this wide each know which buildings are within PAD of them, so nothing has to look at the whole city. */
const CELL = 8;
export const PAD = 4;
const NONE: readonly number[] = [];

/** Finds the buildings close to a point. Lists keep the order the buildings were given in, because pushing somebody out of two walls depends on which comes first. */
export class Near {
  private x0 = Infinity; private z0 = Infinity; private wide = 0; private deep = 0; private cells: number[][] = [];
  readonly all: number[];
  constructor(readonly boxes: Box[]) {
    let x1 = -Infinity, z1 = -Infinity;
    for (const b of boxes) { this.x0 = Math.min(this.x0, b.x0 - PAD); this.z0 = Math.min(this.z0, b.z0 - PAD); x1 = Math.max(x1, b.x1 + PAD); z1 = Math.max(z1, b.z1 + PAD); }
    this.wide = Math.ceil((x1 - this.x0) / CELL) + 1; this.deep = Math.ceil((z1 - this.z0) / CELL) + 1;
    this.cells = Array.from({ length: this.wide * this.deep }, () => []);
    this.all = boxes.map((_, i) => i);
    boxes.forEach((b, i) => {
      for (let u = this.col(b.x0 - PAD, this.x0); u <= this.col(b.x1 + PAD, this.x0); u++) for (let v = this.col(b.z0 - PAD, this.z0); v <= this.col(b.z1 + PAD, this.z0); v++) this.cells[u * this.deep + v].push(i);
    });
  }
  private col(v: number, from: number) { return Math.floor((v - from) / CELL); }
  /** Every building within PAD of this point, and perhaps a few more. The same square always gives the very same list. */
  at(x: number, z: number): readonly number[] {
    const u = this.col(x, this.x0), v = this.col(z, this.z0);
    return u >= 0 && v >= 0 && u < this.wide && v < this.deep ? this.cells[u * this.deep + v] : NONE;
  }
  /** Every building a straight line passes, as far as `reach()` says it still matters. Some come up more than once. */
  along(x: number, z: number, dx: number, dz: number, reach: () => number, see: (b: Box, i: number) => void) {
    const flat = Math.hypot(dx, dz), hop = PAD; let last: readonly number[] = NONE;
    if (flat < 1e-6) { for (const i of this.at(x, z)) see(this.boxes[i], i); return; }
    for (let s = 0; ; s += hop / flat) {
      const list = this.at(x + dx * s, z + dz * s);
      if (list !== last) { last = list; for (const i of list) see(this.boxes[i], i); }
      if (s > reach()) return;
    }
  }
}
