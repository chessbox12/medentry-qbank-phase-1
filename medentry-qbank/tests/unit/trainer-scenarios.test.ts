import { describe, expect, it } from 'vitest';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { clockStopped, scoreRound, startRound } from '../../src/trainers/catalogue.js';
import { syllogism, venn } from '../../src/trainers/decision.js';
import { stages } from '../../src/trainers/levels.js';
import { trainerIds, type Answers, type ExerciseProps, type TrainerId } from '../../src/trainers/model.js';
import { emptyStore, finishRound, parseStore, practiceRank } from '../../src/trainers/progress.js';
import { equations, graphRound, keypadSequence } from '../../src/trainers/quantitative.js';
import { inferenceItems, inferenceRound, keywordRound, readingRound } from '../../src/trainers/verbal.js';

// Build answers from the exercises rather than passing a synthetic total to
// finishRound. Each checkpoint is one answer short of full marks.
function exercise(id: TrainerId, seed: number, level: number, reportId?: string) {
  function steps(content: unknown, entries: Answers[]) {
    const cursor = id === 'inference' || id === 'speed-reading' ? 'position' : 'index';
    const merge = (parts: Answers[]): Answers => Object.assign({ [cursor]: String(entries.length - 1) }, ...parts);
    return { content, total: entries.length, partial: merge(entries.slice(0, -1)), full: merge(entries) };
  }
  switch (id) {
    case 'inference': {
      const questions = inferenceItems(seed, level, 3);
      return steps(questions.map(q => q.sentences), questions.map((q, i) => ({ ['question-' + i]: q.answers.join(',') })));
    }
    case 'keyword-scanning': {
      const { targets } = keywordRound(seed, level, reportId);
      const matches = targets.flatMap(t => t.positions);
      return { content: targets, total: matches.length,
        partial: { found: matches.slice(0, -1).join(',') }, full: { found: matches.join(',') } };
    }
    case 'speed-reading': {
      const { paragraphs, questions } = readingRound(seed, reportId);
      return steps(paragraphs, questions.map((q, i) => ({ ['question-' + i]: q.answer })));
    }
    case 'syllogisms':
    case 'venn-diagram': {
      const board = id === 'syllogisms' ? syllogism(seed, level, 3) : venn(seed, level);
      return steps('cells' in board ? board.cells : board.premises,
        board.questions.map((q, i) => ({ ['answer' + i]: q.answer })));
    }
    case 'arithmetic': {
      const items = equations(seed, level);
      return steps(items.map(q => q.formula), items.map((q, i) => ({ ['answer' + i]: String(q.answer) })));
    }
    case 'graph-table': {
      const { questions, values } = graphRound(seed, level);
      const result = steps(values, questions.map((q, i) => ({
        ['answer' + i]: q.answer, ['cells' + i]: q.cells.join(','), ['checked' + i]: '1',
      })));
      // The final selection is already checked. Resume at the calculation.
      const key = 'cells' + result.partial.index;
      result.partial[key] = result.full[key];
      result.partial.step = '2';
      result.full.step = '1';
      return result;
    }
    case 'numeric-keypad': {
      const sequence = keypadSequence(seed, level);
      return { content: sequence, total: sequence.length,
        partial: { keys: [...sequence.slice(0, -1)].join(',') }, full: { keys: [...sequence].join(',') } };
    }
  }
}

describe('Trainer session scenarios', () => {
  it.each(trainerIds)('%s excludes unverifiable scores and preserves the original record on the next save', id => {
    const state = emptyStore();
    const round = startRound(id, state, 137, 1000);
    round.data = exercise(id, round.seed, round.level, round.reportId).full;
    const perfect = finishRound(state, round, scoreRound(round), 1100).history[0];
    expect(perfect.points).toBe(250);
    const damaged = { ...perfect, data: {} };
    const next = startRound(id, state, 138, 2000);
    const blank = finishRound(state, next, scoreRound(next), 2100).history[0];
    const draft = startRound(id, state, 139, 3000);
    const restored = parseStore(JSON.stringify({ ...state, history: [blank, damaged], draft }), id);
    expect(restored.history).toEqual([blank]);
    expect(practiceRank(restored.history)).toBe('Beginner');
    expect(restored.draft).toEqual(draft);
    const saved = finishRound(restored, draft, scoreRound(draft), 3100);
    const reloaded = parseStore(JSON.stringify(saved), id);
    expect(reloaded.unverifiedHistory).toEqual([damaged]);
    expect(reloaded.history).toHaveLength(2);
    // A damaged duplicate must never suppress the valid copy.
    expect(parseStore(JSON.stringify({ history: [damaged, perfect] }), id).history).toEqual([perfect]);
  });

  it('quarantines malformed keypad drafts and results even when the remaining keys would earn full marks', () => {
    const id = 'numeric-keypad';
    const state = emptyStore();
    const round = startRound(id, state, 137, 1000);
    const keys = [...keypadSequence(round.seed, round.level)].join(',');
    round.data.keys = keys;
    const perfect = finishRound(state, round, scoreRound(round), 1100).history[0];
    expect(perfect.points).toBe(250);
    for (const invalid of ['BROKEN,' + keys, ',' + keys, keys.replace(',', ',,'), keys + ',', keys + ',CLEAR', keys + ',=']) {
      const data = { keys: invalid };
      const draft = { ...round, started: 2000, data };
      const damaged = { ...perfect, data };
      const recovered = parseStore(JSON.stringify({ ...state, draft, history: [damaged] }), id);
      expect(recovered.draft).toBeUndefined();
      expect(recovered.history).toEqual([]);
      expect(practiceRank(recovered.history)).toBe('Beginner');
      expect(clockStopped(draft)).toBe(false);
      expect(scoreRound(draft).correct).toBe(0);
      const saved = finishRound(recovered, round, scoreRound(round), 1100);
      const reloaded = parseStore(JSON.stringify(saved), id);
      expect(reloaded.unverifiedDrafts).toEqual([draft]);
      expect(reloaded.unverifiedHistory).toEqual([damaged]);
      expect(reloaded.history).toEqual([perfect]);
    }
  });

  it('restores untouched, interrupted and complete keypad streams with real mistakes counted exactly once', () => {
    const id = 'numeric-keypad';
    const state = { ...emptyStore(), level: 10 };
    const round = startRound(id, state, 137, 1000);
    const target = keypadSequence(round.seed, round.level);
    const mistakes = ['=', 'CLEAR_ENTRY', 'CLEAR', 'M —', '+'];
    const noMatches: Answers[] = [{}, { keys: '' }, { keys: mistakes.join(',') }];
    for (const data of noMatches) {
      const draft = { ...round, data };
      expect(parseStore(JSON.stringify({ ...state, draft }), id).draft).toEqual(draft);
      expect(clockStopped(draft)).toBe(false);
    }
    for (let position = 1; position <= target.length; position++) {
      const keys = [...mistakes, ...target.slice(0, position)].join(',');
      const draft = { ...round, data: { keys } };
      const restored = parseStore(JSON.stringify({ ...state, draft }), id);
      expect(restored.draft).toEqual(draft);
      expect(clockStopped(restored.draft!)).toBe(position === target.length);
      const score = scoreRound(restored.draft!);
      expect(score).toMatchObject({ correct: position, total: target.length + mistakes.length });
      if (position === target.length) {
        const saved = finishRound(restored, restored.draft!, score, 1100);
        expect(parseStore(JSON.stringify(saved), id).history).toEqual(saved.history);
      }
    }
  });

  it('keeps unversioned Inference drafts and results tied to their original evidence', () => {
    for (const { difficulty } of stages) {
      const state = { ...emptyStore(), level: difficulty };
      const draft = startRound('inference', state, 1024 + difficulty, 10_000);
      expect(draft.inferenceVersion).toBe(3);
      delete draft.inferenceVersion;
      const { questions } = inferenceRound(draft.seed, difficulty);
      draft.data = Object.fromEntries(questions.map((q, i) => ['question-' + i, q.answers.join(',')]));
      const restored = parseStore(JSON.stringify({ ...state, draft }), 'inference');
      const score = scoreRound(restored.draft!);
      expect(score).toMatchObject({ correct: 3, total: 3 });
      const finished = finishRound(restored, restored.draft!, score, 11_000);
      const saved = parseStore(JSON.stringify(finished), 'inference').history[0];
      expect(saved.inferenceVersion).toBeUndefined();
      expect(scoreRound(saved)).toEqual(score);
    }
  });

  it.each(trainerIds)('%s varies the exercise itself across ordinary and boundary seeds', id => {
    const seeds = [0, 1, 2, 3, 4, 5, 6, 7, 0x7fffffff, 0x80000000, 0xfffffffe, 0xffffffff];
    for (const { difficulty } of stages) {
      const boards = new Set(seeds.map(seed => JSON.stringify(exercise(id, seed, difficulty).content)));
      // Permit an occasional collision in finite pools, but catch a constant
      // passage with merely shuffled answer choices or a repeated short cycle.
      expect(boards.size).toBeGreaterThanOrEqual(10);
    }
  });

  it.each(trainerIds)('%s resumes one answer short, then credits the final answer and promotes once', id => {
    for (const [i, { difficulty }] of stages.entries()) for (const pace of [1, 1.5, 2] as const) {
      const state = { ...emptyStore(), level: difficulty, pace };
      const round = startRound(id, state, 0xffffffff - i, 10_000);
      const { total, partial, full } = exercise(id, round.seed, difficulty, round.reportId);
      const draft = { ...round, data: partial, elapsedMs: round.limitMs - 1 };
      const restored = parseStore(JSON.stringify({ ...state, draft }), id);
      expect(restored.draft).toEqual(draft);
      expect(scoreRound(restored.draft!)).toMatchObject({ total, correct: total - 1 });
      const final = { ...restored.draft!, data: full, elapsedMs: round.limitMs };
      const score = scoreRound(final);
      expect(score).toMatchObject({ total, correct: total });
      const completed = finishRound(restored, final, score, round.started + round.limitMs);
      const reopened = parseStore(JSON.stringify(completed), id);
      expect(reopened.level).toBe(stages[i + 1]?.difficulty ?? difficulty);
      expect(reopened.history[0].points).toBe(250);
      expect(scoreRound(reopened.history[0])).toEqual(score);
      expect(finishRound(reopened, final, score, round.started + round.limitMs + 1)).toBe(reopened);
    }
  });

  it.each(['speed-reading', 'keyword-scanning'] as const)('%s rotates topics even under repeated seeds and preserves the saved work', id => {
    let state = emptyStore();
    const played: string[] = [];
    for (let i = 0; i < 24; i++) {
      const round = startRound(id, state, 123, 1_000_000 * (i + 1));
      expect(round.reportId).toBeTruthy();
      expect(played.slice(-8)).not.toContain(round.reportId);
      played.push(round.reportId!);
      const restarted = startRound(id, { ...state, draft: round }, 123, round.started + 1);
      expect(restarted.reportId).not.toBe(round.reportId);
      const { total, full } = exercise(id, round.seed, round.level, round.reportId);
      const draft = { ...round, data: full, elapsedMs: round.limitMs };
      const saved = parseStore(JSON.stringify({ ...state, draft }), id);
      expect(saved.draft).toEqual(draft);
      const score = scoreRound(saved.draft!);
      expect(score).toMatchObject({ total, correct: total });
      state = finishRound(saved, draft, score, draft.started + draft.elapsedMs);
    }
    expect(new Set(played.slice(0, 12)).size).toBe(12);
    const restored = parseStore(JSON.stringify(state), id);
    expect(restored.history.map(r => r.reportId)).toEqual(played.reverse());
    const invalid = { ...restored.history[0], reportId: 'unknown' };
    const recovered = parseStore(JSON.stringify({ history: [invalid, restored.history[1]], draft: invalid }), id);
    expect(recovered.draft).toBeUndefined();
    expect(recovered.unverifiedHistory).toEqual([invalid]);
    expect(recovered.history).toEqual([restored.history[1]]);
  });

  it('restores either word of a saved phrase as one visible, scored match', async () => {
    const path = '../../src/trainers/VerbalExercise.tsx';
    const { VerbalExercise } = await import(path) as { VerbalExercise: ComponentType<ExerciseProps> };
    const state = emptyStore();
    const draft = startRound('keyword-scanning', state, 123, 1000);
    const { words, targets, starts } = keywordRound(draft.seed, draft.level, draft.reportId);
    const phrase = targets.find(target => target.size > 1)!;
    const first = phrase.positions[0];
    const all = targets.flatMap(target => target.positions);
    const other = all.filter(i => i !== first);
    const matchedWords = targets.reduce((sum, target) => sum + target.size * target.positions.length, 0);
    const wrong = words.findIndex((_, i) => !starts.has(i));
    const restore = (positions: number[]) => {
      const saved = { ...state, draft: { ...draft, data: { found: positions.join(',') } } };
      return parseStore(JSON.stringify(saved), draft.id).draft!;
    };
    for (const indices of [[first + 1], [first, first + 1], [first + 1, first]]) {
      const restored = restore([...other, ...indices]);
      expect(scoreRound(restored)).toMatchObject({ correct: all.length, total: all.length });
      const markup = renderToStaticMarkup(createElement(VerbalExercise, {
        ...restored, review: true, preview: false, timer: null, calculator: null, update: () => {}, finish: () => {},
      }));
      expect(markup.match(/is-correct/g)).toHaveLength(matchedWords);
      expect(markup).not.toMatch(/is-missed|is-incorrect/);
      expect(scoreRound(restore([...other, ...indices, wrong])).correct).toBe(all.length - 1);
    }
  });

  it('never converts a missing or damaged graph selection into cell zero', () => {
    const round = startRound('graph-table', emptyStore(), 16, 1000);
    const q = graphRound(round.seed, round.level).questions[0];
    expect(q.cells).toContain(0);
    const grade = (token: string) => scoreRound({ ...round, data: {
      answer0: q.answer, checked0: '1', cells0: q.cells.map(i => i === 0 ? token : String(i)).join(','),
    } }).correct;
    expect(grade('0')).toBe(1);
    for (const token of ['', ' ', '-0', '0e0', '0x0', '0,0', '0,999']) expect(grade(token)).toBe(0);
  });
});
