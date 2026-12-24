import type { Lesson } from './lesson';

export const hooks: Lesson = {
  id: 'hooks',
  title: 'Hooks',
  summary: 'Swing around the guard with a bent arm.',
  order: 5,
  steps: [
    { kind: 'demo', move: 'hook-left', text: 'Lift your elbow, keep it bent, and swing across.' },
    { kind: 'repeat', sequence: ['hook-left'], reps: 6, tip: 'Keep your elbow as high as your fist.' },
    { kind: 'demo', move: 'hook-right', text: 'The same with your right hand.' },
    { kind: 'repeat', sequence: ['hook-right'], reps: 6, tip: 'Turn your body with the punch.' },
    { kind: 'timed', pool: [['hook-left'], ['hook-right']], seconds: 24, paceMs: 2400 },
  ],
};
