import type { Lesson } from './lesson';

export const cross: Lesson = {
  id: 'cross',
  title: 'Cross',
  summary: 'A strong straight punch with your back hand.',
  order: 3,
  steps: [
    { kind: 'demo', move: 'cross', text: 'Punch straight with your back hand and turn your shoulders with it.' },
    { kind: 'repeat', sequence: ['cross'], reps: 8, tip: 'Turn your back shoulder forward.' },
    { kind: 'timed', pool: [['cross'], ['jab'], ['cross']], seconds: 24, paceMs: 2200 },
  ],
};
