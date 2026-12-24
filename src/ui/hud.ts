import type { Hud } from '../core/game';
import type { PlayerId } from '../core/input';
import { h, setText } from './dom';

interface PlayerPanel {
  root: HTMLElement;
  name: HTMLElement;
  score: HTMLElement;
  bars: HTMLElement;
  note: HTMLElement;
  callout: HTMLElement;
}

const CALLOUT_MS = 1400;

/** The HTML text over a game. */
export class HtmlHud implements Hud {
  readonly root = h('div', { class: 'hud' });
  private readonly panels = new Map<PlayerId, PlayerPanel>();
  private readonly centreText = h('p', { class: 'centre' });
  private readonly bigText = h('p', { class: 'announce', id: 'announce' });
  private readonly taskText = h('p', { class: 'task-text' });
  private readonly taskSteps = h('ol', { class: 'task-steps' });
  private readonly timers = new Map<PlayerId, ReturnType<typeof setTimeout>>();
  private stepsKey = '';

  constructor() {
    this.bigText.setAttribute('role', 'status');
    this.root.append(this.centreText, this.bigText, h('div', { class: 'task' }, this.taskText, this.taskSteps));
  }

  player(id: PlayerId, { name, score = '', bars = [], note = '' }: Parameters<Hud['player']>[1]): void {
    const panel = this.panel(id);
    setText(panel.name, name);
    setText(panel.score, score);
    setText(panel.note, note);
    while (panel.bars.childElementCount < bars.length) {
      panel.bars.append(h('div', { class: 'bar' }, h('span', { class: 'bar-label' }), h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill' }))));
    }
    bars.forEach(({ label, value }, i) => {
      const bar = panel.bars.children[i]!;
      setText(bar.children[0]!, label);
      const fill = bar.querySelector<HTMLElement>('.bar-fill')!;
      const width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
      if (fill.style.width !== width) fill.style.width = width;
      bar.classList.toggle('low', value < 0.25);
    });
  }

  callout(id: PlayerId, text: string, tone: 'plain' | 'good' | 'bad' = 'plain'): void {
    const { callout } = this.panel(id);
    callout.textContent = text;
    callout.className = `callout ${tone}`;
    // Restarts the entrance animation.
    void callout.offsetWidth;
    callout.classList.add('shown');
    clearTimeout(this.timers.get(id));
    this.timers.set(id, setTimeout(() => callout.classList.remove('shown'), CALLOUT_MS));
  }

  centre(text: string): void {
    setText(this.centreText, text);
  }

  announce(text: string): void {
    setText(this.bigText, text);
  }

  task(text: string, steps: { text: string; done: boolean }[] = []): void {
    setText(this.taskText, text);
    const key = JSON.stringify(steps);
    if (key === this.stepsKey) return;
    this.stepsKey = key;
    this.taskSteps.replaceChildren(...steps.map(({ text: label, done }) => h('li', { class: done ? 'done' : '' }, label)));
  }

  dispose(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.root.remove();
  }

  private panel(id: PlayerId): PlayerPanel {
    const existing = this.panels.get(id);
    if (existing) return existing;
    const panel: PlayerPanel = {
      name: h('h2'),
      score: h('p', { class: 'score' }),
      bars: h('div', { class: 'bars' }),
      note: h('p', { class: 'note' }),
      callout: h('p', { class: 'callout', id: `${id}-callout` }),
      root: h('section', { class: `player ${id}`, id: `${id}-panel` }),
    };
    panel.root.append(h('div', { class: 'player-head' }, panel.name, panel.score), panel.bars, panel.note, panel.callout);
    this.root.append(panel.root);
    this.panels.set(id, panel);
    return panel;
  }
}
