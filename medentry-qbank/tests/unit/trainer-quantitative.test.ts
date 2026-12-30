import { describe, expect, it } from 'vitest';
import { initial, keyboardKey, press, type Key } from '../../src/trainers/calculator.js';
import type { Answers, ScoringProps } from '../../src/trainers/model.js';
import {
  correctNumber, equations, graphCorrect, graphCount, graphRound, keypadProgress, keypadSequence,
  matchesCells, restoreGraphStep, scoreQuantitative, selectedCells,
} from '../../src/trainers/quantitative.js';

const settings = { elapsedMs: 6500, limitMs: 17000, seed: 523, level: 2 };
function score(id: ScoringProps['id'], data: Answers, level = settings.level) {
  return scoreQuantitative({ ...settings, id, level, data });
}

describe('Graph and table checkpoint recovery', () => {
  it('repairs damaged selections without resetting valid work or disclosing a solution', () => {
    const kinds = new Set<number>();
    for (let seed = 0; seed < 32; seed++) {
      const { questions, values } = graphRound(seed, 1);
      kinds.add(values.length);
      const q = questions[1];
      const data = { index: '1', step: '2', cells1: q.cells.join(','), checked1: '1',
        answer1: q.options[1], locked: '1', stepEnd: '6500', answer0: questions[0].answer };
      const round = { ...settings, id: 'graph-table' as const, seed, level: 1, data };
      expect(restoreGraphStep(round)).toBe(round);
      expect(selectedCells({ cells1: String(values.length) }, 1, values.length)).toEqual([]);
      for (const damage of [{ cells1: '1,' }, { cells1: '0,0' }, { cells1: String(values.length) },
        { answer1: 'unknown' }, { checked1: '' }, { cells1: '' }, { step: '1' }]) {
        const restored = restoreGraphStep({ ...round, data: { ...data, ...damage } });
        expect(restored).toMatchObject({ elapsedMs: 6500, seed, data: { step: '1', index: '1',
          cells1: '', answer1: '', checked1: '', locked: '', stepEnd: '', answer0: data.answer0 } });
        expect(restoreGraphStep(restored)).toBe(restored);
      }
    }
    expect(kinds).toEqual(new Set([10, 30]));
  });
});

describe('Arithmetic Trainer', () => {
  it('constructs ten different, integer-answer equations per round at all ten levels', () => {
    for (let level = 1; level <= 10; level++) {
      const formulas = new Set<string>();
      for (let seed = 0; seed < 24; seed++) {
        const set = equations(seed, level);
        expect(new Set(set.map(question => question.formula)).size).toBe(10);
        for (const { formula, answer } of set) {
          formulas.add(formula);
          const [left, op, right] = formula.split(' ');
          const a = Number(left);
          const b = Number(right);
          const expected = { '+': a + b, '−': a - b, '×': a * b, '÷': a / b }[op];
          expect(answer).toBe(expected);
          expect(answer).toBeGreaterThanOrEqual(0);
          expect(Number.isInteger(answer)).toBe(true);
        }
      }
      expect(formulas.size).toBeGreaterThan(90);
    }
  });

  it('replays from saved inputs, including skips and literal zero', () => {
    const data = Object.fromEntries(equations(settings.seed, settings.level).map(({ answer }, i) => ['answer' + i, String(answer)]));
    expect(score('arithmetic', data)).toMatchObject({ correct: 10, total: 10 });
    expect(score('arithmetic', { ...data, answer2: '', answer5: '10000' })).toMatchObject({ correct: 8 });
    expect(correctNumber(0, '0')).toBe(true);
    expect(correctNumber(0, '')).toBe(false);
    expect(correctNumber(0, ' ')).toBe(false);
    expect(correctNumber(7, '007')).toBe(true);
    expect(correctNumber(7, '7.0')).toBe(false);
  });
});

describe('Numeric Keypad Trainer', () => {
  it('accepts physical number-pad keys using the same operations as the QBank calculator', () => {
    const keys = ['3', '.', '4', '*', '2', 'Enter'].map(keyboardKey);
    expect(keys).toEqual(['3', '.', '4', '×', '2', '=']);
    expect((keys as Key[]).reduce(press, initial).display).toBe('6.8');
    expect(keyboardKey('/')).toBe('÷');
    expect(keyboardKey('Tab')).toBeUndefined();
  });

  it('increases length and complexity, with a valid calculator sequence for each level', () => {
    for (let level = 1; level <= 10; level++) {
      const commands = new Set<string>();
      for (let seed = 0; seed < 24; seed++) {
        const sequence = keypadSequence(seed, level);
        commands.add(sequence);
        expect(sequence).toMatch(/^\d+(?:[+×÷-]\d+(?:\.\d+)?)+=$/);
        const round = keypadProgress(sequence, { keys: [...sequence].join(',') });
        expect(round.accuracy).toBe(100);
        expect(round.position).toBe(sequence.length);
        expect(round.calculator.display).not.toBe('Error');
      }
      expect(commands.size).toBe(24);
    }
    expect(keypadSequence(10, 10)).toContain('÷');
    expect(keypadSequence(10, 10).length).toBeGreaterThan(keypadSequence(10, 1).length);
  });

  it('counts misses once, requires corrections, and never rewards untyped keys', () => {
    const target = keypadSequence(settings.seed, settings.level);
    const keys = [...target].join(',');
    const attempt = { keys: '+,' + keys };
    expect(keypadProgress(target, { keys: '+' }).position).toBe(0);
    expect(keypadProgress(target, attempt).calculator).toEqual(keypadProgress(target, { keys }).calculator);
    expect(score('numeric-keypad', { keys: target[0] })).toMatchObject({ correct: 1, total: target.length });
    expect(score('numeric-keypad', { keys })).toMatchObject({ correct: target.length, total: target.length });
    expect(score('numeric-keypad', attempt)).toMatchObject({ correct: target.length, total: target.length + 1 });
  });
});

describe('Graph / Table Trainer', () => {
  it('derives exactly one correct option from visible data for each question, including ratio and rounding', () => {
    const views = new Set<boolean>();
    for (let level = 1; level <= 10; level++) {
      for (let seed = 0; seed < 50; seed++) {
        const round = graphRound(seed, level);
        views.add(round.chart);
        expect(round.questions).toHaveLength(graphCount(level));
        expect(round.values.length).toBe(round.rows.length * round.columns.length);
        for (const question of round.questions) {
          const { prompt, cells, options, answer } = question;
          expect(new Set(options).size).toBe(5);
          expect(options).toContain(answer);
          expect(new Set(cells).size).toBe(cells.length);
          const values = cells.map(i => round.values[i]);
          const [a, b] = values;
          const total = values.reduce((sum, v) => sum + v, 0);
          if (prompt.includes('ratio')) {
            const [num, den] = answer.split(':').map(Number);
            expect(num * b).toBe(den * a);
            expect(options.filter(x => {
              const [m, n] = x.split(':').map(Number);
              return m * b === n * a;
            })).toHaveLength(1);
          } else if (prompt.includes('difference')) expect(Number(answer)).toBe(Math.abs(a - b));
          else if (prompt.includes('mean')) expect(Number(answer)).toBe(Math.round(total / values.length));
          else if (prompt.includes('percentage')) expect(answer).toBe(Math.round(a * 100 / total) + '%');
          else expect(Number(answer)).toBe(total);
        }
      }
    }
    expect(views.size).toBe(2);
  });

  it('requires the exact relevant cells in any order, followed by a confirmed answer', () => {
    const { questions } = graphRound(settings.seed, settings.level);
    const q = questions[0];
    const data = { cells0: [...q.cells].reverse().join(','), answer0: q.answer };
    expect(matchesCells(q, q.cells.slice(1))).toBe(false);
    expect(matchesCells(q, [...q.cells, q.cells[0]])).toBe(false);
    expect(graphCorrect(q, data, 0)).toBe(false);
    expect(score('graph-table', { ...data, checked0: '1' })).toMatchObject({ correct: 1, total: 2 });
    expect(score('graph-table', { ...data, checked0: '1', cells0: '' }).correct).toBe(0);
    expect(score('graph-table', { ...data, checked0: '1', answer0: 'wrong' }).correct).toBe(0);
  });
});
