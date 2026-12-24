import type { Lesson } from './lesson';

export const padWork: Lesson = {
  id: 'pad-work',
  title: 'Pad work',
  summary: 'One minute of everything.',
  order: 10,
  steps: [
    {
      kind: 'timed',
      pool: [
        ['jab'],
        ['cross'],
        ['jab', 'cross'],
        ['hook-left'],
        ['hook-right'],
        ['uppercut-right'],
        ['jab-body'],
        ['dodge-down'],
        ['jab', 'cross', 'hook-left'],
      ],
      seconds: 60,
      paceMs: 2800,
    },
  ],
};
