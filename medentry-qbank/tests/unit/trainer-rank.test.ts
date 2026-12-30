import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { scoreRound, startRound } from '../../src/trainers/catalogue.js';
import { equations } from '../../src/trainers/quantitative.js';
import { emptyStore, finishRound, parseStore, practiceRank, type TrainerStore } from '../../src/trainers/progress.js';

function complete(store: TrainerStore, correct: number, overtime = 0) {
  const seed = store.history.length + 1;
  const round = startRound('arithmetic', store, seed, 1000 * seed);
  round.elapsedMs = round.limitMs + overtime;
  equations(seed, round.level).slice(0, correct).forEach(({ answer }, i) => {
    round.data['answer' + i] = String(answer);
  });
  return finishRound(store, round, scoreRound(round), round.started + round.elapsedMs);
}

describe('Earned practice rank', () => {
  it('uses the same accuracy and timing thresholds as automatic progression', () => {
    let store = complete(emptyStore(), 7);
    store = complete(store, 10, 1);
    expect(store.level).toBe(1);
    expect(practiceRank(store.history)).toBe('Beginner');
    store = complete(store, 8);
    expect(store.level).toBe(2);
    expect(practiceRank(store.history)).toBe('Novice');
    expect(practiceRank(store.history.slice(1))).toBe('Beginner');
  });

  it('keeps the earned rank across difficulty changes, failed attempts and reloads', async () => {
    const { Leaderboard, Rank } = await import('../../src/trainers/' + 'ResultsPanel.tsx');
    let store = complete(emptyStore(), 10, -44000);
    store = complete({ ...store, level: 10 }, 0);
    for (let i = 0; i < 10; i++) store = complete({ ...store, level: 1 }, 0);
    store = parseStore(JSON.stringify(store), 'arithmetic');
    expect(renderToStaticMarkup(createElement(Rank, { history: store.history }))).toContain('<strong>Novice</strong>');
    const board = renderToStaticMarkup(createElement(Leaderboard, { title: 'Arithmetic', store }));
    expect(board).toContain('You · Novice');
    expect(board).toContain('Rank unavailable');
    expect(board).toContain('Average practice points">0</output>');
  });

  it('allows manual practice to earn a rank without changing the chosen level or earlier results', () => {
    const settings = { ...emptyStore(), automatic: false, level: 10 };
    const skipped = complete(settings, 0);
    const passed = complete(skipped, 10);
    expect(passed.level).toBe(10);
    expect(practiceRank(passed.history)).toBe('Legend');
    expect(practiceRank(passed.history.slice(1))).toBe('Beginner');
    const manual = complete({ ...settings, level: 3 }, 8);
    expect(manual.level).toBe(3);
    expect(practiceRank(manual.history)).toBe('Expert');
  });
});
