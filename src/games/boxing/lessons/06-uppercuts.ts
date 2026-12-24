import type { Lesson } from './lesson';

export const uppercuts: Lesson = {
  id: 'uppercuts',
  title: 'Uppercuts',
  summary: 'Drive up from below. Best against someone who ducks.',
  order: 6,
  steps: [
    { kind: 'demo', move: 'uppercut-right', text: 'Drop your hand to your waist, then drive it up.' },
    { kind: 'repeat', sequence: ['uppercut-right'], reps: 6, tip: 'Keep your elbow bent.' },
    { kind: 'demo', move: 'uppercut-left', text: 'The same with your left hand.' },
    { kind: 'repeat', sequence: ['uppercut-left'], reps: 6, tip: 'Push up from your legs.' },
    { kind: 'timed', pool: [['uppercut-left'], ['uppercut-right']], seconds: 24, paceMs: 2600 },
  ],
};
