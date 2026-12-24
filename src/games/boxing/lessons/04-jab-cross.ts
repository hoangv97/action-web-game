import type { Lesson } from './lesson';

export const jabCross: Lesson = {
  id: 'jab-cross',
  title: 'Jab-cross',
  summary: 'Your first combination.',
  order: 4,
  steps: [
    { kind: 'demo', move: 'jab', text: 'The jab opens the way.' },
    { kind: 'demo', move: 'cross', text: 'The cross follows as the jab comes back.' },
    { kind: 'repeat', sequence: ['jab', 'cross'], reps: 6, tip: 'Front hand, then back hand.' },
    { kind: 'timed', pool: [['jab', 'cross'], ['jab'], ['jab', 'cross']], seconds: 30, paceMs: 2600 },
  ],
};
