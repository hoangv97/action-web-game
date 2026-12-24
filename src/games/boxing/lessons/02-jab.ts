import type { Lesson } from './lesson';

export const jab: Lesson = {
  id: 'jab',
  title: 'Jab',
  summary: 'A quick straight punch with your front hand.',
  order: 2,
  steps: [
    { kind: 'demo', move: 'jab', text: 'Shoot your front hand straight out, then bring it straight back.' },
    { kind: 'repeat', sequence: ['jab'], reps: 8, tip: 'Stretch your arm all the way.' },
    { kind: 'repeat', sequence: ['jab', 'guard'], reps: 4, tip: 'Hands back to your cheeks after every jab.' },
    { kind: 'timed', pool: [['jab'], ['jab', 'jab']], seconds: 24, paceMs: 2400 },
  ],
};
