import { SynthAudio } from '../core/audio';
import type { Game, GameDefinition, GameMode, GameResult, ModeOption } from '../core/game';
import { FixedSteps, STEP } from '../core/loop';
import { defaultSettings, openStorage, type Settings } from '../core/storage';
import { games } from '../games/registry';
import { drawOverlay } from '../lab/overlay';
import { freeAll } from '../render/kit';
import { newView, Stage, type View } from '../render/stage';
import { Session } from '../vision/session';
import { h, setText, stars } from './dom';
import { HtmlHud } from './hud';
import { menuView } from './menuScene';
import { settingsForm } from './settingsForm';

interface Choice {
  game: GameDefinition;
  mode: GameMode;
  players: 1 | 2;
  option?: ModeOption;
}

interface Match {
  choice: Choice;
  view: View;
  hud: HtmlHud;
  game: Game;
  steps: FixedSteps;
  state: 'countdown' | 'playing' | 'paused' | 'over';
  /** Seconds left before play starts. */
  countdown: number;
  /** The number last shown. */
  counted: number;
}

const COUNTDOWN = 3;
/** How long the detected stance is shown. */
const STANCE_MS = 2500;
/** For tests: `?speed=4` runs matches faster. */
const SPEED = Math.min(20, Math.max(1, Number(new URLSearchParams(location.search).get('speed')) || 1));
const KEY_HELP = [
  ['Jab / cross / kick', 'F G R', 'K L P'],
  ['Hold for hook / uppercut / body', 'Q E C', 'U O M'],
  ['Guard', 'S', '↓'],
  ['Dodge left / right / down', 'A D X', '← → Right Shift'],
];

/** The whole app: menu, camera setup, matches, pause and results. */
export class App {
  private readonly audio = new SynthAudio();
  private readonly storage = openStorage('app');
  private readonly settings: Settings = { ...defaultSettings(), ...this.storage.get<Partial<Settings>>('settings', {}) };
  private readonly session = new Session((error) => this.showProblem(error));
  private readonly stage: Stage;
  private readonly screen = h('div', { class: 'screen' });
  private readonly hudLayer = h('div', { class: 'hud-layer' });
  private readonly readout = h('p', { class: 'readout', hidden: true });
  private match: Match | null = null;
  private setup: { choice: Choice; update(): void } | null = null;
  private pictureTimes: number[] = [];
  private backdrop: (ReturnType<typeof menuView> & { key: string }) | null = null;

  constructor(root: HTMLElement) {
    const canvas = h('div', { class: 'stage' });
    root.append(canvas, this.hudLayer, this.screen, this.readout);
    this.stage = new Stage(canvas, this.settings.quality);
    this.audio.enabled = this.settings.sound;
    addEventListener('pointerdown', () => this.audio.unlock());
    addEventListener('keydown', (event) => {
      this.audio.unlock();
      if (event.code === 'Escape') this.togglePause();
      if (event.code === 'Backquote') this.readout.hidden = !this.readout.hidden;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
  }

  start(): void {
    this.showMenu();
  }

  // Menu

  private showMenu(): void {
    this.endMatch();
    this.setup = null;
    this.showBackdrop();

    const input = (value: Settings['input'], label: string) =>
      h('label', {}, h('input', { type: 'radio', name: 'input', value, checked: this.settings.input === value, onchange: () => {
        this.settings.input = value;
        this.save();
      } }), label);
    const cards = games.map((game) =>
      h(
        'section',
        { class: 'game', id: `game-${game.id}` },
        h('h2', {}, game.title),
        h('p', {}, game.summary),
        h('div', { class: 'modes' }, ...game.modes.map((mode) => this.button(mode.title, () => this.chooseMode(game, mode)))),
      ),
    );
    this.show(
      'menu',
      h('h1', {}, 'Motion Games'),
      h('fieldset', { class: 'inputs' }, h('legend', {}, 'Play with'), input('camera', 'Camera'), input('keyboard', 'Keyboard')),
      ...cards,
      h(
        'footer',
        {},
        this.button('Settings', () => this.showSettings(), 'quiet'),
        h('a', { href: '#lab' }, 'Tracking lab'),
      ),
    );
  }

  private showSettings(): void {
    this.show(
      'settings',
      h('h1', {}, 'Settings'),
      settingsForm(this.settings, () => {
        this.save();
        this.audio.enabled = this.settings.sound;
        this.stage.setQuality(this.settings.quality);
      }),
      this.button('Done', () => this.showMenu()),
    );
  }

  private chooseMode(game: GameDefinition, mode: GameMode): void {
    if (this.offerFirstLesson(game, mode)) return;
    const { min, max } = mode.players;
    const options = mode.options?.(openStorage(game.id)) ?? [];
    if (min === max && options.length === 0) return this.showSetup({ game, mode, players: max });

    let players = max === min ? max : this.storage.get<1 | 2>(`players:${game.id}:${mode.id}`, min);
    const count = (value: 1 | 2) =>
      h('label', {}, h('input', { type: 'radio', name: 'players', value: String(value), checked: players === value, onchange: () => {
        players = value;
        this.storage.set(`players:${game.id}:${mode.id}`, value);
      } }), value === 1 ? '1 player' : '2 players');
    const go = (option?: ModeOption) => this.showSetup({ game, mode, players, ...(option && { option }) });
    this.show(
      'options',
      h('h1', {}, `${game.title}: ${mode.title}`),
      min !== max && h('fieldset', { class: 'inputs' }, h('legend', {}, 'Players'), count(1), count(2)),
      mode.optionsTitle && h('h2', {}, mode.optionsTitle),
      h(
        'ol',
        { class: 'option-list' },
        ...options.map((option) =>
          h(
            'li',
            {},
            h(
              'button',
              { type: 'button', data: { option: option.id }, onclick: () => this.press(() => go(option)) },
              h('strong', {}, option.title),
              option.detail && h('span', {}, option.detail),
              option.stars !== undefined && stars(option.stars),
            ),
          ),
        ),
      ),
      options.length === 0 && this.button('Start', () => go()),
      this.button('Back', () => this.showMenu(), 'quiet'),
    );
  }

  /** Returns true if it shows the offer. */
  private offerFirstLesson(game: GameDefinition, mode: GameMode): boolean {
    const offer = game.firstTime;
    const key = `welcomed:${game.id}`;
    if (!offer || this.storage.get(key, false)) return false;
    this.storage.set(key, true);
    if (mode.id === offer.mode) return false;
    const lessons = game.modes.find(({ id }) => id === offer.mode)!;
    const option = lessons.options?.(openStorage(game.id)).find(({ id }) => id === offer.option);
    this.show(
      'options',
      h('h1', {}, `New to ${game.title.toLowerCase()}?`),
      h('p', {}, offer.text),
      this.button('Start the first lesson', () => {
        const { min, max } = lessons.players;
        const players = Math.min(max, Math.max(min, mode.players.max)) as 1 | 2;
        this.showSetup({ game, mode: lessons, players, ...(option && { option }) });
      }),
      this.button('Go to the match', () => this.chooseMode(game, mode), 'quiet'),
    );
    return true;
  }

  // Safety, camera and calibration

  private showSetup(choice: Choice, remeasure = false): void {
    this.endMatch();
    const overlay = h('canvas', { width: 640, height: 360 });
    overlay.setAttribute('role', 'img');
    overlay.setAttribute('aria-label', 'Camera view with the tracked players');
    const advice = h('p', { class: 'advice' });
    advice.setAttribute('role', 'status');
    const progress = h('progress', { max: 1, value: 0 });
    const facts = h('p', { class: 'facts' });
    const keyboard = this.settings.input === 'keyboard';
    this.show(
      'setup',
      h('h1', {}, 'Get into place'),
      h(
        'ul',
        { class: 'safety' },
        h('li', {}, 'Clear the floor around you.'),
        choice.players === 2 && h('li', {}, "Keep an arm's length plus a gap between you."),
        h('li', {}, choice.players === 2 ? 'Move towards the screen, never towards each other.' : 'Move towards the screen, not towards the furniture.'),
      ),
      overlay,
      advice,
      progress,
      facts,
      keyboard && keyTable(choice.players),
      this.button('Back', () => this.leaveSetup(), 'quiet'),
    );
    this.showBackdrop();

    const session = this.session;
    let measuredNow = false;
    let readySince: number | null = null;
    this.setup = {
      choice,
      update: () => {
        if (session.frame) drawOverlay(overlay, session.frame, session.phase === 'placing' ? [] : session.tracked, session.video, choice.players);
        setText(advice, session.phase === 'starting' ? 'Starting the camera and loading the tracking model…' : session.advice);
        progress.value = session.progress;
        setText(facts, session.tooSlow ? `Tracking is slow (${session.posesPerSecond.toFixed(0)} per second), so moves may be missed. Try the fast model or a smaller picture in Settings.` : '');
        if (session.phase === 'calibrating') measuredNow = true;
        if (session.phase !== 'ready') return;
        // Which hand is in front decides what a jab is, so new players see what was found.
        if (measuredNow && choice.game.gestures.includes('punch')) {
          readySince ??= performance.now();
          setText(advice, `Ready! ${session.stances.map(({ id, lead }) => `${id.toUpperCase()}: ${lead} hand in front`).join(', ')}.`);
          setText(facts, 'Not right? Choose the front hand in Settings.');
          if (performance.now() - readySince < STANCE_MS / SPEED) return;
        }
        this.startMatch(choice);
      },
    };
    if (remeasure) session.close();
    const { body, gestures } = choice.game;
    session.open({ players: choice.players, body, gestures }, this.settings).catch((error: unknown) => {
      if (this.setup?.choice === choice) this.showProblem(error);
    });
  }

  private leaveSetup(): void {
    this.session.close();
    this.showMenu();
  }

  // A match

  private startMatch(choice: Choice): void {
    this.setup = null;
    const view = newView();
    const hud = new HtmlHud();
    this.hudLayer.replaceChildren(hud.root);
    const { game: definition, mode, option } = choice;
    const { quality, reducedMotion } = this.settings;
    const game = definition.create(
      {
        ...view,
        audio: this.audio,
        hud,
        rng: Math.random,
        storage: openStorage(definition.id),
        inputDelay: () => this.session.delay,
        quality,
        reducedMotion,
      },
      mode.id,
      option?.id,
    );
    this.match = { choice, view, hud, game, steps: new FixedSteps(), state: 'countdown', countdown: COUNTDOWN, counted: COUNTDOWN + 1 };
    this.show('playing', this.button('Pause', () => this.pause(), 'pause-button'));
    this.stage.show(view, (seconds) => this.onPicture(seconds));
  }

  private onPicture(seconds: number): void {
    this.updateReadout(seconds);
    const match = this.match;
    if (!match) return;
    document.body.dataset.match = match.state;
    const { game, hud, steps } = match;
    if (this.session.phase === 'lost' && match.state !== 'over') this.pause('lost');

    if (match.state === 'countdown') {
      match.countdown -= Math.min(seconds, 0.25) * SPEED;
      const count = Math.max(0, Math.ceil(match.countdown));
      if (count !== match.counted) {
        match.counted = count;
        this.audio.play(count > 0 ? 'tick' : 'go');
        hud.announce(count > 0 ? String(count) : '');
      }
      if (match.countdown <= 0) {
        hud.announce('');
        match.state = 'playing';
        this.session.input.dropEvents();
        steps.reset();
      }
    }
    let alpha = 0;
    if (match.state === 'playing') {
      alpha = steps.advance(Math.min(seconds, 0.25) * SPEED, () => {
        if (match.state !== 'playing') return;
        game.update(STEP, this.session.input.take());
        const result = game.result();
        if (result) this.finish(match, result);
      });
    }
    game.render(alpha);
  }

  private togglePause(): void {
    if (this.match?.state === 'paused') this.resume();
    else this.pause();
  }

  private pause(why: 'asked' | 'lost' = 'asked'): void {
    const match = this.match;
    if (!match || match.state === 'over' || match.state === 'paused') return;
    match.state = 'paused';
    match.hud.announce('');
    this.show(
      'paused',
      h('h1', {}, why === 'lost' ? 'Player out of view' : 'Paused'),
      why === 'lost' && h('p', {}, 'Step back into your place. The game carries on by itself.'),
      this.button('Resume', () => this.resume()),
      this.button('Measure players again', () => this.showSetup(match.choice, true), 'quiet'),
      this.button('Leave game', () => this.showMenu(), 'quiet'),
    );
    this.screen.dataset.why = why;
    if (why === 'lost') this.waitForPlayers(match);
  }

  private waitForPlayers(match: Match): void {
    const check = () => {
      if (this.match !== match || match.state !== 'paused' || this.screen.dataset.why !== 'lost') return;
      if (this.session.phase === 'ready') this.resume();
      else setTimeout(check, 200);
    };
    check();
  }

  private resume(): void {
    const match = this.match;
    if (!match || match.state !== 'paused') return;
    match.state = 'countdown';
    match.countdown = COUNTDOWN;
    match.counted = COUNTDOWN + 1;
    this.show('playing', this.button('Pause', () => this.pause(), 'pause-button'));
  }

  private finish(match: Match, { headline, details = [], stars: earned }: GameResult): void {
    match.state = 'over';
    match.hud.announce('');
    match.hud.task('');
    this.audio.play('win');
    this.show(
      'results',
      h('h1', {}, headline),
      earned !== undefined && stars(earned),
      details.length > 0 && h('ul', {}, ...details.map((line) => h('li', {}, line))),
      this.button('Play again', () => this.showSetup(match.choice)),
      match.choice.option && this.button('Choose another', () => {
        const { game, mode } = match.choice;
        this.endMatch();
        this.showMenu();
        this.chooseMode(game, mode);
      }, 'quiet'),
      this.button('New players', () => this.showSetup(match.choice, true), 'quiet'),
      this.button('Menu', () => this.showMenu(), 'quiet'),
    );
  }

  private endMatch(): void {
    const match = this.match;
    if (!match) return;
    this.match = null;
    delete document.body.dataset.match;
    match.game.dispose();
    match.hud.dispose();
    freeAll(match.view.scene);
  }

  // Shared

  /** The island behind the menus. Made once, and again if the graphics setting changes. */
  private showBackdrop(): void {
    const key = `${this.settings.quality} ${this.settings.reducedMotion}`;
    if (this.backdrop?.key !== key) {
      if (this.backdrop) freeAll(this.backdrop.view.scene);
      this.backdrop = { key, ...menuView(this.settings.quality, this.settings.reducedMotion) };
    }
    const { view, update } = this.backdrop;
    this.stage.show(view, (seconds) => {
      update(seconds);
      this.updateReadout(seconds);
      this.setup?.update();
    });
  }

  private show(name: string, ...children: (Node | string | false | null | undefined | '')[]): void {
    this.screen.className = `screen ${name}`;
    delete this.screen.dataset.why;
    document.body.dataset.screen = name;
    this.screen.replaceChildren(...children.filter((child): child is Node | string => Boolean(child)));
    // Keyboard and screen reader users start at the top of the new screen.
    const heading = this.screen.querySelector('h1');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  private button(label: string, action: () => void, className = ''): HTMLButtonElement {
    return h('button', { type: 'button', class: className, onclick: () => this.press(action) }, label);
  }

  private press(action: () => void): void {
    // Keys must reach the game, not the last button pressed.
    (document.activeElement as HTMLElement | null)?.blur();
    this.audio.play('click');
    action();
  }

  private save(): void {
    this.storage.set('settings', this.settings);
  }

  private showProblem(error: unknown): void {
    console.warn(error);
    this.endMatch();
    this.setup = null;
    this.show(
      'problem',
      h('h1', {}, 'The camera is not working'),
      h('p', {}, problemText(error)),
      this.button('Play with the keyboard', () => {
        this.settings.input = 'keyboard';
        this.save();
        this.showMenu();
      }),
      this.button('Menu', () => this.showMenu(), 'quiet'),
    );
  }

  private updateReadout(seconds: number): void {
    this.pictureTimes.push(seconds);
    if (this.pictureTimes.length > 60) this.pictureTimes.shift();
    if (this.readout.hidden) return;
    const average = this.pictureTimes.reduce((sum, time) => sum + time, 0) / this.pictureTimes.length;
    const { calls, triangles } = this.stage.cost;
    setText(this.readout, `${(1 / average).toFixed(0)} fps · ${calls} draw calls · ${triangles} triangles · ${this.session.posesPerSecond.toFixed(0)} poses/s · input delay ${(this.session.delay * 1000).toFixed(0)} ms`);
  }
}

function keyTable(players: 1 | 2): HTMLElement {
  return h(
    'table',
    { class: 'key-table' },
    h('tr', {}, h('th', {}, 'Move'), h('th', {}, 'P1'), players === 2 && h('th', {}, 'P2')),
    ...KEY_HELP.map(([move, p1, p2]) => h('tr', {}, h('td', {}, move), h('td', {}, p1), players === 2 && h('td', {}, p2))),
  );
}

export function problemText(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return 'The browser blocked the camera. Allow it for this page, then try again.';
  if (name === 'NotFoundError') return 'No camera was found. Connect one, then try again.';
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it, then try again.';
  return error instanceof Error ? error.message : String(error);
}
