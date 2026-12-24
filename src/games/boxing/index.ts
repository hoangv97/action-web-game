import type { GameDefinition } from '../../core/game';
import { lessons } from './lessons';
import { MatchGame } from './matchGame';
import { PracticeGame, starsKey } from './practiceGame';
import type { Level } from './rules/computer';

export const boxing: GameDefinition = {
  id: 'boxing',
  title: 'Boxing',
  summary: 'Jab, cross, hook and uppercut. Guard and dodge.',
  players: { min: 1, max: 2 },
  body: 'upper',
  gestures: ['punch', 'guard', 'dodge'],
  firstTime: { text: 'The first lesson shows the stance and the guard. It takes about a minute.', mode: 'practice', option: 'stance' },
  modes: [
    { id: 'versus', title: '2 players', players: { min: 2, max: 2 } },
    {
      id: 'solo',
      title: 'Against the computer',
      players: { min: 1, max: 1 },
      optionsTitle: 'Choose an opponent',
      options: () => [
        { id: 'easy', title: 'Easy', detail: 'Slow single punches' },
        { id: 'medium', title: 'Medium', detail: 'Guards more and throws combinations' },
        { id: 'hard', title: 'Hard', detail: 'Fast combinations and quick defence' },
      ],
    },
    {
      id: 'practice',
      title: 'Practice',
      players: { min: 1, max: 2 },
      optionsTitle: 'Choose a lesson',
      options: (storage) =>
        lessons.map((lesson) => ({
          id: lesson.id,
          title: `${lesson.order}. ${lesson.title}`,
          detail: lesson.summary,
          stars: storage.get(starsKey(lesson), 0),
        })),
    },
  ],
  create(ctx, mode, option) {
    if (mode === 'practice') return new PracticeGame(ctx, lessons.find(({ id }) => id === option) ?? lessons[0]!);
    return new MatchGame(ctx, mode === 'solo' ? ((option as Level | undefined) ?? 'easy') : null);
  },
};
