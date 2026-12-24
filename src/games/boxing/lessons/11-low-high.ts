import type { Lesson } from './lesson';

export const lowHigh: Lesson = {
  id: 'low-high',
  title: 'Low then high',
  summary: 'Draw the guard down, then go over the top.',
  order: 11,
  steps: [
    { kind: 'demo', move: 'jab-body', text: 'Bend your knees and jab to the body.' },
    { kind: 'repeat', sequence: ['jab-body', 'cross'], reps: 6, tip: 'Come up as you throw the cross.' },
    { kind: 'timed', pool: [['jab-body', 'cross'], ['cross-body', 'hook-left']], seconds: 30, paceMs: 2800 },
  ],
};
