import type { InputFrame } from '../sim/types';

/**
 * How player inputs reach the simulation. The game loop only knows this interface, so co-op can be
 * added as a second implementation: the host runs `step()` and a guest sends InputFrames to it.
 */
export interface Transport {
  readonly playerCount: number;
  /** Inputs for every player slot for the next step, given this device's own input. */
  collect(local: InputFrame): InputFrame[];
}

export class LocalTransport implements Transport {
  readonly playerCount = 1;
  collect(local: InputFrame): InputFrame[] { return [local]; }
}
