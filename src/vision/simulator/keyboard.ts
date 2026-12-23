import type { Hand } from '../../core/input';
import type { Dodge, SimMove, SimPunch, SimulatedPlayer } from './simulatedPlayer';

/** Physical keys (`KeyboardEvent.code`), so the layout works on any keyboard language. */
export interface KeyMap {
  lead: string;
  rear: string;
  hook: string;
  uppercut: string;
  body: string;
  guard: string;
  dodgeLeft: string;
  dodgeRight: string;
  dodgeDown: string;
  kick: string;
}

export const P1_KEYS: KeyMap = {
  lead: 'KeyF',
  rear: 'KeyG',
  hook: 'KeyQ',
  uppercut: 'KeyE',
  body: 'KeyC',
  guard: 'KeyS',
  dodgeLeft: 'KeyA',
  dodgeRight: 'KeyD',
  dodgeDown: 'KeyX',
  kick: 'KeyR',
};

export const P2_KEYS: KeyMap = {
  lead: 'KeyK',
  rear: 'KeyL',
  hook: 'KeyU',
  uppercut: 'KeyO',
  body: 'KeyM',
  guard: 'ArrowDown',
  dodgeLeft: 'ArrowLeft',
  dodgeRight: 'ArrowRight',
  dodgeDown: 'ShiftRight',
  kick: 'KeyP',
};

const otherHand = (hand: Hand): Hand => (hand === 'left' ? 'right' : 'left');

/** Turns key presses into moves for one simulated player. */
export class KeyboardPlayer {
  private readonly held = new Set<string>();
  private readonly keys: Set<string>;

  constructor(
    private readonly player: SimulatedPlayer,
    private readonly map: KeyMap,
    private readonly onMove: (move: SimMove) => void = () => {},
  ) {
    this.keys = new Set(Object.values(map));
  }

  /** Returns true if this player uses the key. */
  press(code: string): boolean {
    if (!this.keys.has(code)) return false;
    if (this.held.has(code)) return true;
    this.held.add(code);
    const { map, player } = this;
    const { lead } = player.body;
    if (code === map.lead) this.punch(lead, 'jab');
    if (code === map.rear) this.punch(otherHand(lead), 'cross');
    if (code === map.kick) this.start({ kind: 'kick', foot: otherHand(lead), aimX: player.dodge === 'left' ? 1 : player.dodge === 'right' ? -1 : 0 });
    this.updateHolds();
    return true;
  }

  release(code: string): void {
    if (this.held.delete(code)) this.updateHolds();
  }

  releaseAll(): void {
    this.held.clear();
    this.updateHolds();
  }

  private punch(hand: Hand, straight: SimPunch): void {
    const punch = this.held.has(this.map.hook) ? 'hook' : this.held.has(this.map.uppercut) ? 'uppercut' : straight;
    this.start({ kind: 'punch', punch, hand, target: this.held.has(this.map.body) ? 'body' : 'head' });
  }

  private start(move: SimMove): void {
    if (this.player.perform(move)) this.onMove(move);
  }

  private updateHolds(): void {
    const { held, map, player } = this;
    player.guard = held.has(map.guard);
    const dodges: [string, Dodge][] = [
      [map.dodgeDown, 'down'],
      [map.dodgeLeft, 'left'],
      [map.dodgeRight, 'right'],
    ];
    player.dodge = dodges.find(([code]) => held.has(code))?.[1] ?? null;
  }
}

/** Connects the page's keyboard to the players. Returns a function that disconnects it. */
export function connectKeyboard(players: KeyboardPlayer[], target: Window = window): () => void {
  const options = new AbortController();
  const { signal } = options;
  target.addEventListener(
    'keydown',
    (event) => {
      // Leave browser shortcuts such as Ctrl+R alone.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (players.map((player) => player.press(event.code)).some(Boolean)) event.preventDefault();
    },
    { signal },
  );
  target.addEventListener('keyup', (event) => players.forEach((p) => p.release(event.code)), { signal });
  target.addEventListener('blur', () => players.forEach((p) => p.releaseAll()), { signal });
  return () => options.abort();
}
