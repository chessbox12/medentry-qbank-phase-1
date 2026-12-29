import { describe, expect, it } from 'vitest';
import { advanceDifficulty, displayLevel, stages } from '../../src/trainers/levels.js';
import { scoreRound, startRound } from '../../src/trainers/catalogue.js';
import { emptyStore, finishRound, parseStore } from '../../src/trainers/progress.js';
import { trainerIds } from '../../src/trainers/model.js';

describe('Seven trainer levels', () => {
  it('progresses once per qualifying round through the same seven visible stages', () => {
    expect(stages.map(s => s.name)).toEqual(['Beginner', 'Novice', 'Graduate', 'Expert', 'Master', 'Grand Master', 'Legend']);
    for (const id of trainerIds) {
      let store = emptyStore();
      for (let n = 1; n <= 7; n++) {
        const round = startRound(id, store, 100 + n, 1000 + n);
        expect(displayLevel(round.level)).toBe(n);
        store = finishRound(store, round, { correct: 1, total: 1, explanation: 'Test' }, round.started + 1);
        expect(displayLevel(store.level)).toBe(Math.min(7, n + 1));
      }
    }
  });

  it('reopens legacy rounds with the original seed and generator difficulty', () => {
    for (const id of trainerIds) for (let level = 1; level <= 10; level++) {
      const state = { ...emptyStore(), level };
      const draft = startRound(id, state, 4321, 1000);
      expect(parseStore(JSON.stringify({ ...state, draft }), id).draft).toEqual(draft);
      const completed = finishRound(state, draft, scoreRound(draft), 2000);
      const reopened = parseStore(JSON.stringify({ ...completed, draft }), id);
      expect(reopened.draft).toBeUndefined();
      expect(reopened.history[0].seed).toBe(draft.seed);
      expect(reopened.history[0].level).toBe(level);
      expect(scoreRound(reopened.history[0])).toEqual(scoreRound(draft));
      expect(displayLevel(advanceDifficulty(level))).toBe(Math.min(7, displayLevel(level) + 1));
    }
  });
});
