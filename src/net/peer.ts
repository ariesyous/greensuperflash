import type { DataConnection, Peer } from 'peerjs';

/**
 * The wire between two browsers. PeerJS's free public service introduces them, then they talk directly.
 * Nothing about the players is sent, only a random room code and what the game needs.
 */
export type Trouble = 'nobody' | 'blocked' | 'lost' | 'old';
export interface LineEvents { code(code: string): void; open(): void; text(text: string): void; closed(why: Trouble): void }

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', ROOM = 'mlco-', QUIET = 20000;
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((n) => LETTERS[n % LETTERS.length]).join('');

export class Line {
  private peer: Peer | null = null; private conn: DataConnection | null = null; private done = false;
  private beat = 0; private heard = 0; private patience = 0; private tries = 0;
  constructor(private on: LineEvents) { document.addEventListener('visibilitychange', this.wake); }

  /** Phones cut the introduction service off while the browser is in the background, such as while sharing the code. */
  private wake = () => { if (!document.hidden && this.peer?.disconnected && !this.peer.destroyed && !this.done) this.peer.reconnect(); };

  /** Open a room and wait for one friend. */
  async host() {
    const Peer = await this.load(); if (!Peer) return;
    const code = newCode(), peer = (this.peer = new Peer(ROOM + code));
    peer.on('open', () => { if (!this.done) this.on.code(code); });
    peer.on('connection', (c) => { if (this.conn) c.on('open', () => c.close()); else this.use(c); });
    peer.on('error', (e) => { if (e.type === 'unavailable-id' && this.tries++ < 3) { peer.destroy(); void this.host(); } else if (!this.conn?.open) this.close('blocked'); });
    peer.on('disconnected', () => setTimeout(this.wake, 1500));
  }

  /** Join a friend's room. */
  async join(code: string) {
    const Peer = await this.load(); if (!Peer) return;
    const peer = (this.peer = new Peer());
    peer.on('open', () => { if (!this.conn && !this.done) this.use(peer.connect(ROOM + code, { reliable: true })); });
    peer.on('error', (e) => { if (!this.conn?.open) this.close(e.type === 'peer-unavailable' ? 'nobody' : 'blocked'); });
    this.patience = window.setTimeout(() => { if (!this.conn?.open) this.close('blocked'); }, 20000);
  }

  private async load() {
    try { const { Peer } = await import('peerjs'); return this.done ? null : Peer; } catch { this.close('blocked'); return null; }
  }

  private use(c: DataConnection) {
    this.conn = c;
    c.on('open', () => {
      if (this.done) return;
      clearTimeout(this.patience); this.heard = performance.now(); this.on.open();
      this.beat = window.setInterval(() => { if (c.open) c.send('.'); if (performance.now() - this.heard > QUIET) this.close('lost'); }, 1000);
    });
    c.on('data', (d) => { this.heard = performance.now(); if (typeof d === 'string' && d !== '.' && !this.done) this.on.text(d); });
    c.on('close', () => { if (this.conn === c) this.close('lost'); });
    c.on('error', () => { if (this.conn === c) this.close('lost'); });
  }

  send(text: string) { if (this.conn?.open) this.conn.send(text); }

  /** Hang up. With no reason given this was our own choice, so nobody is told. */
  close(why?: Trouble) {
    if (this.done) return;
    this.done = true; clearInterval(this.beat); clearTimeout(this.patience); document.removeEventListener('visibilitychange', this.wake);
    this.conn?.close(); const p = this.peer; setTimeout(() => p?.destroy(), 200);
    if (why) this.on.closed(why);
  }
}
