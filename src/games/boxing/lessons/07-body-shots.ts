import type { Lesson } from './lesson';

export const bodyShots: Lesson = {
  id: 'body-shots',
  title: 'Body shots',
  summary: 'Go under the guard and take their energy.',
  order: 7,
  steps: [
    { kind: 'demo', move: 'jab-body', text: 'Bend your knees and jab below the chest.' },
    { kind: 'repeat', sequence: ['jab-body'], reps: 6, tip: 'Finish below chest height.' },
    { kind: 'demo', move: 'cross-body', text: 'Now the same with your back hand.' },
    { kind: 'repeat', sequence: ['cross-body'], reps: 6, tip: 'Turn your shoulders and aim low.' },
    { kind: 'repeat', sequence: ['jab-body', 'guard'], reps: 4, tip: 'Hands straight back up.' },
    { kind: 'timed', pool: [['jab-body'], ['cross-body'], ['jab']], seconds: 24, paceMs: 2400 },
  ],
};
