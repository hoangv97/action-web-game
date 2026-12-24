import type { Settings } from '../core/storage';
import { h } from './dom';

/** Changes `settings` directly and calls `onChange` after each change. */
export function settingsForm(settings: Settings, onChange: () => void): HTMLElement {
  const pick = <T extends string | number>(label: string, value: T, options: [T, string][], set: (value: T) => void) => {
    const select = h('select', {}, ...options.map(([option, text]) => h('option', { value: String(option), selected: option === value }, text)));
    select.onchange = () => {
      set(options[select.selectedIndex]![0]);
      onChange();
    };
    return h('label', {}, h('span', {}, label), select);
  };
  const toggle = (label: string, checked: boolean, set: (value: boolean) => void) => {
    const box = h('input', { type: 'checkbox', checked });
    box.onchange = () => {
      set(box.checked);
      onChange();
    };
    return h('label', {}, h('span', {}, label), box);
  };
  const stance = (id: 'p1' | 'p2') =>
    pick(`${id.toUpperCase()} stance`, settings.stance[id], [['auto', 'Find it for me'], ['left', 'Left hand in front'], ['right', 'Right hand in front']], (value) => {
      settings.stance = { ...settings.stance, [id]: value };
    });
  return h(
    'div',
    { class: 'settings-form' },
    toggle('Sound', settings.sound, (value) => (settings.sound = value)),
    toggle('Reduce motion', settings.reducedMotion, (value) => (settings.reducedMotion = value)),
    pick('Graphics', settings.quality, [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], (value) => (settings.quality = value)),
    stance('p1'),
    stance('p2'),
    pick('Tracking model', settings.model, [['lite', 'Fast'], ['full', 'Balanced'], ['heavy', 'Accurate']], (value) => (settings.model = value)),
    pick('Tracking runs on', settings.delegate, [['GPU', 'Graphics card'], ['CPU', 'Processor']], (value) => (settings.delegate = value)),
    pick('Camera picture', settings.resolution, [[720, '720p'], [480, '480p, faster']], (value) => (settings.resolution = value)),
  );
}
