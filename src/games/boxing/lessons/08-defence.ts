import type { Lesson } from './lesson';

export const defence: Lesson = {
  id: 'defence',
  title: 'Defence',
  summary: 'Guard, lean and duck when the coach attacks.',
  order: 8,
  steps: [
    { kind: 'demo', move: 'guard', text: 'A guard stops most punches to the head.' },
    { kind: 'react', attacks: ['jab', 'cross'], reps: 4 },
    { kind: 'demo', move: 'dodge-left', text: 'Lean your head and shoulders aside.' },
    { kind: 'repeat', sequence: ['dodge-left', 'dodge-right'], reps: 3, tip: 'Come back to the middle each time.' },
    { kind: 'demo', move: 'dodge-down', text: 'Bend your knees to duck under a hook.' },
    { kind: 'repeat', sequence: ['dodge-down'], reps: 4, tip: 'Keep your back straight.' },
    { kind: 'react', attacks: ['jab', 'hook-left', 'cross', 'hook-right', 'jab-body'], reps: 10 },
  ],
};
