import { describe, expect, it } from 'vitest';
import { scoreRound, startRound, targetMs, timerValue } from '../../src/trainers/catalogue.js';
import { stages } from '../../src/trainers/levels.js';
import { trainerIds } from '../../src/trainers/model.js';
import { emptyStore, finishRound, parseStore } from '../../src/trainers/progress.js';
import { graphRound, keypadSequence } from '../../src/trainers/quantitative.js';
import { keywordRound, readingDurationMs } from '../../src/trainers/verbal.js';

describe('Trainer time allowances', () => {
  it.each(trainerIds)('%s scales the displayed standard allowance at every selectable level', id => {
    const seed = 123;
    for (const { difficulty: level } of stages) {
      const standard = targetMs(id, level, 1);
      const steps = id === 'graph-table' ? graphRound(seed, level).questions.length * 2 : 1;
      for (const pace of [1, 1.5, 2] as const) {
        const round = startRound(id, { ...emptyStore(), level, pace }, seed, 1000);
        const fixed = id === 'speed-reading' ? readingDurationMs(seed, level, round.reportId) : 0;
        // Whole-second countdowns must never give less time than promised.
        const expected = Math.ceil(standard * pace / 1000) * 1000;
        expect(targetMs(id, level, pace)).toBe(expected);
        expect(round.limitMs).toBe(fixed + steps * expected);
        if (id !== 'speed-reading') expect(timerValue(round).value).toBe(expected);
      }
    }
  });

  it.each(['keyword-scanning', 'numeric-keypad', 'graph-table'] as const)(
    '%s credits a perfect answer at the exact double-time deadline', id => {
      const state = { ...emptyStore(), level: 3, pace: 2 as const };
      const round = startRound(id, state, 123, 1000);
      const { seed, level, data } = round;
      if (id === 'keyword-scanning') {
        data.found = keywordRound(seed, level, round.reportId).targets.flatMap(t => t.positions).join(',');
      } else if (id === 'numeric-keypad') {
        data.keys = [...keypadSequence(seed, level)].join(',');
      } else {
        graphRound(seed, level).questions.forEach((q, i) => {
          data['cells' + i] = q.cells.join(',');
          data['answer' + i] = q.answer;
          data['checked' + i] = '1';
        });
      }
      const normal = startRound(id, { ...state, pace: 1 }, seed, round.started);
      round.elapsedMs = 2 * normal.limitMs;
      const score = scoreRound(round);
      expect(score.correct).toBe(score.total);
      const result = finishRound(state, round, score, round.started + round.elapsedMs);
      expect(result.history[0].points).toBe(250);
      expect(result.level).toBeGreaterThan(level);
      const late = { ...round, elapsedMs: round.elapsedMs + 1 };
      expect(finishRound(state, late, score, late.started + late.elapsedMs).level).toBe(level);
    },
  );

  it('keeps the original per-step allowance of a graph round saved under older settings', () => {
    const state = { ...emptyStore(), level: 3, pace: 2 as const };
    // Older level 3 rounds offered 55 seconds for each of four steps.
    const draft = { ...startRound('graph-table', state, 123, 1000), limitMs: 220_000,
      elapsedMs: 21_000, data: { stepStart: '20000' } };
    const restored = parseStore(JSON.stringify({ ...state, draft }), draft.id).draft!;
    expect(timerValue(restored).value).toBe(54_000);
  });
});
