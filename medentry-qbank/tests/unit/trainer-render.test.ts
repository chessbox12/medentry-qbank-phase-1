import { createElement as element } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trainerIds, type TrainerId } from '../../src/trainers/model.js';
import { stages } from '../../src/trainers/levels.js';
import { emptyStore, finishRound, parseStore, storeKey } from '../../src/trainers/progress.js';
import { scoreRound, startRound } from '../../src/trainers/catalogue.js';

// Render the real route, boards and feedback even on hosts where the browser
// runner cannot bind a port. Browser tests separately cover layout and events.
async function components(id: TrainerId) {
  const path = '../../src/trainers/';
  if (id === 'syllogisms' || id === 'venn-diagram') return (await import(path + 'DecisionExercise.tsx')).DecisionExercise;
  if (id === 'inference' || id === 'keyword-scanning' || id === 'speed-reading') return (await import(path + 'VerbalExercise.tsx')).VerbalExercise;
  return (await import(path + 'QuantitativeExercise.tsx')).QuantitativeExercise;
}

afterEach(() => vi.unstubAllGlobals());

describe('Trainer views', () => {
  it.each(trainerIds)('shows %s mean points over at most ten latest completed attempts', async id => {
    const { Leaderboard } = await import('../../src/trainers/' + 'ResultsPanel.tsx');
    let store = emptyStore();
    const score = () => render(element(Leaderboard, { title: 'Practice', store })).match(/<output[^>]*>([^<]*)<\/output>/)?.[1];
    expect(score()).toEqual('N/A');
    for (let i = 0; i < 12; i++) {
      const round = startRound(id, store, 100 + i, 1000 + i);
      store = finishRound(store, round, { correct: i, total: 20, explanation: '' }, 5000 - i);
      const window = store.history.slice(0, 10);
      const expected = window.reduce((sum, r) => sum + r.points, 0) / window.length;
      expect(Number(score())).toBeCloseTo(expected, 1);
    }
    const before = score();
    store.draft = startRound(id, store, 500, 7000);
    expect(score()).toBe(before);
  });

  it.each(trainerIds)('renders %s setup, recovery and pause from the stored draft', async id => {
    const { default: Trainer } = await import('../../src/pages/' + 'Trainer.tsx');
    const page = () => render(element(MemoryRouter, { initialEntries: ['/ucat/skill-trainers/' + id + '-trainer'] },
      element(Routes, null, element(Route, { path: '/ucat/skill-trainers/:trainer', element: element(Trainer) }))));
    let raw: string | null = null;
    vi.stubGlobal('localStorage', { getItem: (name: string) => name === storeKey(id) ? raw : null });
    const initial = page();
    expect(initial).toContain('data-trainer="' + id + '"');
    expect(initial).toContain('Level and timing');
    expect(initial).toContain('START');
    raw = '{bad';
    expect(page()).toContain('could not save or restore progress');
    const store = emptyStore();
    raw = JSON.stringify({ ...store, draft: { ...startRound(id, store, 12345, 1000), elapsedMs: -1 } });
    const damaged = page();
    expect(damaged).toContain('A saved round couldn’t be resumed');
    expect(damaged).toContain('START');
    expect(damaged).not.toContain('RESUME');
    raw = JSON.stringify({ ...store, draft: startRound(id, store, 12345, 1000) });
    const paused = page();
    expect(paused).toContain('RESUME');
    expect(paused).toContain('Exit and save');
    expect(paused).not.toContain('role="timer"');
  });

  it.each(trainerIds)('renders %s active boards, feedback and restored results at each level and pace', async id => {
    const Board = await components(id);
    const { ResultsPanel } = await import('../../src/trainers/' + 'ResultsPanel.tsx');
    for (const { difficulty } of stages) for (const pace of [1, 1.5, 2] as const) {
      const store = { ...emptyStore(), pace, level: difficulty };
      const round = startRound(id, store, 13047 + difficulty, 1000);
      const props = { preview: false, calculator: null, update: vi.fn(), finish: vi.fn() };
      const active = render(element(Board, { ...round, ...props, review: false, timer: 'Active timer' }));
      expect(active).toContain('tr-');
      const finished = finishRound(store, round, scoreRound(round), 2000);
      const { history } = parseStore(JSON.stringify(finished), id);
      const [result] = history;
      expect(scoreRound(result)).toEqual(scoreRound(round));
      const review = render(element(Board, { ...result, ...props, review: true, timer: null }));
      const summary = render(element(ResultsPanel, { history, result, retry: vi.fn() }));
      expect(summary).toContain('TRY AGAIN');
      expect(review).not.toEqual(active);
      expect(review + active + summary).not.toMatch(/\b(?:NaN|Infinity|undefined)\b/);
    }
  });
});
