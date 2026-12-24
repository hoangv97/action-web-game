import type { Lesson } from './lesson';

export const stance: Lesson = {
  id: 'stance',
  title: 'Stance and guard',
  summary: 'Stand well and keep your hands up.',
  order: 1,
  steps: [
    { kind: 'demo', move: 'stance', text: 'Feet apart, one foot in front, knees soft.' },
    { kind: 'hold', move: 'stance', seconds: 4 },
    { kind: 'demo', move: 'guard', text: 'Raise both fists to your cheeks. Elbows in.' },
    { kind: 'hold', move: 'guard', seconds: 5 },
    { kind: 'repeat', sequence: ['guard'], reps: 4, tip: 'Drop your hands, then bring them back up fast.' },
  ],
};
