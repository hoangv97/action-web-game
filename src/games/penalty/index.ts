import type { Game, GameContext, GameDefinition, GameResult } from '../../core/game';
import { PLAYER_IDS, type PlayerId, type PlayerInput } from '../../core/input';
import { ComputerFootballer, type Level } from './rules/computer';
import { ShootoutRules, SHOOTOUT, type KickResult, type ShootoutEvent } from './rules/shootout';
import { PenaltyView } from './view';

const RESULT_TEXT: Record<KickResult, string> = {
  goal: 'Goal!',
  save: 'Saved!',
  post: 'Off the post!',
  miss: 'Missed!',
  late: 'Too late!',
};

class PenaltyGame implements Game {
  private readonly rules: ShootoutRules;
  private readonly computer: ComputerFootballer | null;
  private readonly view: PenaltyView;
  private readonly names: Record<PlayerId, string>;
  private pending = 0;

  constructor(
    private readonly ctx: GameContext,
    level: Level | null,
  ) {
    this.computer = level && new ComputerFootballer(level, ctx.rng);
    this.names = { p1: 'P1', p2: this.computer ? 'Computer' : 'P2' };
    this.rules = new ShootoutRules(ctx.rng, (keeper) => (keeper === 'p2' && this.computer ? 0 : ctx.inputDelay()));
    this.view = new PenaltyView(ctx);
    this.showHud();
  }

  update(dt: number, players: PlayerInput[]): void {
    this.pending += dt;
    const inputs = [...players];
    if (this.computer) inputs.push(this.computer.update(dt, this.rules));
    this.view.follow(inputs);
    this.rules.step(dt, inputs);
    for (const event of this.rules.takeEvents()) this.show(event);
    this.showHud();
  }

  render(): void {
    this.view.render(this.pending, this.rules);
    this.pending = 0;
  }

  result(): GameResult | null {
    const { winner, kicks } = this.rules;
    if (!winner) return null;
    const [p1, p2] = [this.rules.goals('p1'), this.rules.goals('p2')];
    return {
      winner,
      scores: { p1, p2 },
      headline: `${this.names[winner]} wins ${Math.max(p1, p2)}–${Math.min(p1, p2)}`,
      details: PLAYER_IDS.map((id) => {
        const saves = kicks[id === 'p1' ? 'p2' : 'p1'].filter((result) => result === 'save').length;
        return `${this.names[id]}: ${this.rules.goals(id)} of ${kicks[id].length} scored, ${saves} saved`;
      }),
    };
  }

  dispose(): void {}

  private show(event: ShootoutEvent): void {
    const { audio } = this.ctx;
    switch (event.type) {
      case 'roles':
        audio.play('tick');
        break;
      case 'whistle':
        audio.play('whistle');
        break;
      case 'early':
        audio.play('bad');
        break;
      case 'kick':
        audio.play('kick', event.power);
        this.view.effects.shake(event.power * 0.4);
        break;
      case 'dive':
        audio.play('swing');
        break;
      case 'outcome': {
        const { result } = event;
        this.view.outcome(result);
        audio.play(result === 'goal' ? 'cheer' : result === 'save' ? 'good' : 'groan');
        break;
      }
    }
  }

  private showHud(): void {
    const { hud } = this.ctx;
    const { phase, kicker, keeper, kicks, shot, secondsLeft, suddenDeath, dive } = this.rules;
    for (const id of PLAYER_IDS) {
      const taken = kicks[id].map((result) => (result === 'goal' ? '●' : '✕')).join(' ');
      const open = '○ '.repeat(Math.max(0, SHOOTOUT.kicksEach - kicks[id].length)).trim();
      hud.player(id, { name: this.names[id], score: String(this.rules.goals(id)), note: `${taken} ${open}`.trim() });
    }
    hud.centre(suddenDeath ? 'Sudden death' : `Kick ${kicks.p1.length + kicks.p2.length + (phase === 'outcome' ? 0 : 1)}`);
    const big = {
      roles: `${this.names[kicker]} kicks, ${this.names[keeper]} saves`,
      retake: 'Wait for the whistle',
      waiting: '',
      aiming: '',
      flight: '',
      outcome: shot || kicks[kicker].at(-1) === 'late' ? RESULT_TEXT[kicks[kicker].at(-1) ?? 'miss'] : '',
      over: '',
    }[phase];
    hud.announce(big);
    const task = {
      roles: 'Feet still until the whistle.',
      retake: 'The kick is taken again.',
      waiting: 'Get ready…',
      aiming: `${this.names[kicker]}, kick! ${Math.ceil(secondsLeft)}`,
      flight: dive ? '' : `${this.names[keeper]}, dive!`,
      outcome: '',
      over: '',
    }[phase];
    hud.task(task);
  }
}

export const penalty: GameDefinition = {
  id: 'penalty',
  title: 'Penalty shootout',
  summary: 'Take turns to kick and to save. Best of five.',
  players: { min: 1, max: 2 },
  body: 'full',
  gestures: ['kick', 'dive'],
  modes: [
    { id: 'versus', title: '2 players', players: { min: 2, max: 2 } },
    {
      id: 'solo',
      title: 'Against the computer',
      players: { min: 1, max: 1 },
      optionsTitle: 'Choose an opponent',
      options: () => [
        { id: 'easy', title: 'Easy', detail: 'Often dives the wrong way' },
        { id: 'medium', title: 'Medium', detail: 'Reads half of your shots' },
        { id: 'hard', title: 'Hard', detail: 'Quick keeper, shots into the corners' },
      ],
    },
  ],
  create: (ctx, mode, option) => new PenaltyGame(ctx, mode === 'solo' ? ((option as Level | undefined) ?? 'easy') : null),
};
