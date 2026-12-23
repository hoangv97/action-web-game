import { describe, expect, it } from 'vitest';
import { KeyboardPlayer, P1_KEYS, P2_KEYS } from '../../src/vision/simulator/keyboard';
import type { Hand } from '../../src/core/input';
import { SimulatedPlayer, type SimMove } from '../../src/vision/simulator/simulatedPlayer';

function setup(lead: Hand = 'left') {
  const moves: SimMove[] = [];
  const player = new SimulatedPlayer({ standX: 0.5, size: 1, lead });
  const keyboard = new KeyboardPlayer(player, P1_KEYS, (move) => moves.push(move));
  return { player, keyboard, moves };
}

describe('KeyboardPlayer', () => {
  it('gives the two players different keys', () => {
    const codes = [...Object.values(P1_KEYS), ...Object.values(P2_KEYS)];
    expect(new Set(codes).size).toBe(codes.length);
  });

  it.each(['left', 'right'] as const)('jabs with the lead hand when it is the %s', (lead) => {
    const { keyboard, moves } = setup(lead);
    keyboard.press(P1_KEYS.lead);
    expect(moves).toEqual([{ kind: 'punch', punch: 'jab', hand: lead, target: 'head' }]);
  });

  it('combines held keys into a rear hook to the body', () => {
    const { keyboard, moves } = setup();
    [P1_KEYS.hook, P1_KEYS.body, P1_KEYS.rear].forEach((code) => keyboard.press(code));
    expect(moves).toEqual([{ kind: 'punch', punch: 'hook', hand: 'right', target: 'body' }]);
  });

  it('ignores key repeat', () => {
    const { player, keyboard, moves } = setup();
    keyboard.press(P1_KEYS.lead);
    player.update(1000);
    keyboard.press(P1_KEYS.lead);
    expect(moves).toHaveLength(1);
  });

  it('holds guard and dodge until released', () => {
    const { player, keyboard } = setup();
    keyboard.press(P1_KEYS.guard);
    keyboard.press(P1_KEYS.dodgeLeft);
    expect([player.guard, player.dodge]).toEqual([true, 'left']);
    keyboard.release(P1_KEYS.guard);
    expect([player.guard, player.dodge]).toEqual([false, 'left']);
    keyboard.releaseAll();
    expect(player.dodge).toBeNull();
  });

  it("ignores the other player's keys", () => {
    const { keyboard, moves } = setup();
    expect(keyboard.press(P2_KEYS.lead)).toBe(false);
    expect(moves).toEqual([]);
  });
});
