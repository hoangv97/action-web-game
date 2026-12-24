import type { Lesson } from './lesson';

export const combos: Lesson = {
  id: 'combos',
  title: 'Combos',
  summary: 'Three punches together, and low to high.',
  order: 9,
  steps: [
    { kind: 'demo', move: 'hook-left', text: 'Finish a jab and cross with a left hook.' },
    { kind: 'repeat', sequence: ['jab', 'cross', 'hook-left'], reps: 5, tip: 'Front, back, then swing.' },
    { kind: 'demo', move: 'jab-body', text: 'Bring their hands down with a body shot…' },
    { kind: 'demo', move: 'uppercut-right', text: '…then come up through the middle.' },
    { kind: 'repeat', sequence: ['jab-body', 'uppercut-right'], reps: 5, tip: 'Low first, then up.' },
    { kind: 'timed', pool: [['jab', 'cross', 'hook-left'], ['jab-body', 'uppercut-right'], ['jab', 'cross']], seconds: 36, paceMs: 3600 },
  ],
};
