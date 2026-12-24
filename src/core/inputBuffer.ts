import type { GestureEvent, PlayerId, PlayerInput } from './input';

/**
 * Poses arrive more slowly than game updates. This keeps the latest pose and
 * hands every event to exactly one update.
 */
export class InputBuffer {
  private readonly latest = new Map<PlayerId, PlayerInput>();
  private readonly waiting = new Map<PlayerId, GestureEvent[]>();

  push(players: PlayerInput[]): void {
    for (const player of players) {
      this.latest.set(player.id, player);
      this.waiting.set(player.id, [...(this.waiting.get(player.id) ?? []), ...player.events]);
    }
  }

  take(): PlayerInput[] {
    const players = [...this.latest.values()].map((player) => ({
      ...player,
      events: this.waiting.get(player.id) ?? [],
    }));
    this.waiting.clear();
    return players;
  }

  /** Forgets moves made while the game was not running. */
  dropEvents(): void {
    this.waiting.clear();
  }
}
