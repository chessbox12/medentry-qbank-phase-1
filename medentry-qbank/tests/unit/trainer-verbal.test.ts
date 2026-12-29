import { describe, expect, it } from 'vitest';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Answers, ExerciseProps, ScoringProps } from '../../src/trainers/model.js';
import {
  exactEvidence, inferenceRound, keywordRound, keywordScore, readingDurationMs, readingFrame, readingPace,
  readingRound, scoreVerbal, selection, toggleSelection,
} from '../../src/trainers/verbal.js';

function score(id: ScoringProps['id'], seed: number, level: number, data: Answers) {
  return scoreVerbal({ id, level, seed, data, elapsedMs: 4_000, limitMs: 30_000 });
}

// Render the real React component through Vite without booting an app server.
// The project’s Node TypeScript build does not include JSX entry points.
const exercisePath = '../../src/trainers/VerbalExercise.tsx';
async function render(id: ScoringProps['id'], options: Partial<ExerciseProps> = {}) {
  const { VerbalExercise } = await import(exercisePath) as { VerbalExercise: ComponentType<ExerciseProps> };
  return renderToStaticMarkup(createElement(VerbalExercise, {
    id, seed: 9, level: 1, data: {}, elapsedMs: 0, limitMs: 60_000, review: false, preview: false,
    update: () => {}, finish: () => {}, timer: 'test-clock', calculator: null, ...options,
  }));
}

describe('Verbal trainer presentation', () => {
  it('keeps the timer and questions hidden until the last reading frame has elapsed', async () => {
    const reading = await render('speed-reading');
    expect(reading.match(/tr-reading-current/g)).toHaveLength(3);
    expect(reading).not.toContain('test-clock');
    expect(reading).not.toContain('radiogroup');
    const elapsedMs = readingDurationMs(9, 1);
    const quiz = await render('speed-reading', { elapsedMs });
    expect(quiz).toContain('test-clock');
    expect(quiz.match(/type="radio"/g)).toHaveLength(4);
    expect(quiz).not.toContain('tr-reading-blur');
    const review = await render('speed-reading', { review: true });
    expect(review).toContain('is-evidence');
    expect(review).toContain('Skipped');
    expect(review).not.toContain('test-clock');
  });

  it('shows evidence only on review, with every correct or missed selection identified', async () => {
    const { questions } = inferenceRound(9, 1);
    const data = { 'question-0': questions[0].answers.join(',') };
    const active = await render('inference', { data });
    expect(active.match(/is-selected/g)).toHaveLength(2);
    expect(active).not.toContain('is-correct');
    const reviewed = await render('inference', { data, review: true });
    expect(reviewed.match(/is-correct/g)).toHaveLength(2);
    expect(reviewed).toContain(questions[0].reason);
    const round = keywordRound(9, 1);
    const missed = round.targets.reduce((total, target) => total + target.positions.length * target.size, 0);
    expect((await render('keyword-scanning', { review: true })).match(/is-missed/g)).toHaveLength(missed);
  });
});

describe('Inference Trainer', () => {
  it('generates distinct, linked pairs of evidence and requires both sentences, in either order', () => {
    const prompts = new Set<string>();
    for (let seed = 0; seed < 120; seed++) {
      const level = seed % 10 + 1;
      const { questions, sentences, paragraphBreak } = inferenceRound(seed, level);
      expect(questions).toHaveLength(3);
      expect(new Set(questions.flatMap(question => question.answers)).size).toBe(6);
      const data: Answers = {};
      questions.forEach(({ prompt, reason, answers }, index) => {
        const [first, second] = answers;
        expect(first).toBeGreaterThan(0);
        expect(first).toBeLessThan(paragraphBreak);
        expect(second).toBeGreaterThanOrEqual(paragraphBreak);
        expect(second).toBeLessThan(sentences.length);
        expect(reason.length).toBeGreaterThan(16);
        expect(exactEvidence([first], answers)).toBe(false);
        expect(exactEvidence([first, first], answers)).toBe(false);
        expect(exactEvidence([first, second, 0], answers)).toBe(false);
        prompts.add(prompt);
        data[`question-${index}`] = `${second},${first}`;
      });
      expect(score('inference', seed, level, data)).toMatchObject({ correct: 3, total: 3 });
      expect(score('inference', seed, level, { ...data, 'question-0': '0' }).correct).toBe(2);
    }
    expect(prompts.size).toBeGreaterThan(80);
  });

  it('handles removing a previous selection, the two-sentence limit and malformed saved indices', () => {
    expect(toggleSelection([0, 1], 2, 2)).toEqual([0, 1]);
    expect(toggleSelection([0, 1], 0, 2)).toEqual([1]);
    expect(toggleSelection([1], 0, 2)).toEqual([1, 0]);
    expect(selection({ found: '0,,1,1,foo,-3,2.4' }, 'found')).toEqual([0, 1]);
    expect(selection({ found: '' }, 'found')).toEqual([]);
  });

  it('introduces paraphrased prompts and targeted distractors across higher levels', () => {
    for (let seed = 0; seed < 12; seed++) {
      const base = inferenceRound(seed, 4);
      for (let level = 5; level <= 7; level++) {
        const challenge = inferenceRound(seed, level);
        expect(challenge.sentences).toEqual(base.sentences);
        expect(challenge.questions.filter((question, i) => question.prompt !== base.questions[i].prompt)).toHaveLength(level - 4);
      }
      for (let level = 8; level <= 10; level++) {
        const advanced = inferenceRound(seed, level);
        expect(advanced.sentences).toHaveLength(base.sentences.length + level - 7);
        expect(advanced.sentences).toEqual(expect.arrayContaining(base.sentences));
      }
    }
  });
});

describe('Keyword Scanning Trainer', () => {
  it('lengthens the same passage at each new target count', () => {
    for (let seed = 0; seed < 40; seed++) {
      const lengths = [1, 4, 7, 10].map(level => keywordRound(seed, level).words.length);
      for (let i = 1; i < lengths.length; i++) expect(lengths[i]).toBeGreaterThan(lengths[i - 1] + 15);
    }
  });
  it('matches entire terms and their plurals, never overlaps targets or omits repeated occurrences', () => {
    const keywords = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const level = seed % 10 + 1;
      const round = keywordRound(seed, level);
      const { words, targets } = round;
      expect(targets).toHaveLength(3 + Math.floor((level - 1) / 3));
      expect(targets.some(target => target.size >= 2)).toBe(true);
      const occupied = new Set<number>();
      for (const { label, size, positions } of targets) {
        keywords.add(label);
        expect(positions.length).toBeGreaterThan(0);
        const plural = label.endsWith('boundary') ? 'boundaries' : /(?:ch|ss)$/.test(label) ? label + 'es' : label + 's';
        const matched = words.flatMap((_, i) => {
          const part = words.slice(i, i + size).join(' ').toLowerCase().replace(/[^a-z ]/g, '');
          return part === label || part === plural ? [i] : [];
        });
        expect(positions).toEqual(matched);
        for (const i of positions) {
          for (let j = i; j < i + size; j++) {
            expect(occupied.has(j)).toBe(false);
            occupied.add(j);
          }
        }
      }
      const all = targets.flatMap(target => target.positions);
      const wrong = words.findIndex((_, index) => !occupied.has(index));
      expect(score('keyword-scanning', seed, level, { found: all.join(',') })).toMatchObject({ correct: all.length, total: all.length });
      expect(keywordScore(round, [...all, wrong]).correct).toBe(all.length - 1);
      expect(keywordScore(round, [wrong]).correct).toBe(0);
    }
    expect(keywords.size).toBeGreaterThan(65);
  });
});

describe('Speed Reading Trainer', () => {
  it('uses the elapsed clock, gives the final partial chunk its actual duration and resumes without drift', () => {
    expect(readingFrame(8, 1, 999)).toMatchObject({ first: 0, end: 3 });
    expect(readingFrame(8, 1, 1_000)).toMatchObject({ first: 3, end: 6 });
    expect(readingFrame(8, 1, 2_500)).toMatchObject({ first: 6, end: 8 });
    expect(readingFrame(8, 1, 2_667).progress).toBe(1);
    for (let level = 1; level <= 10; level++) {
      const { words } = readingRound(level);
      const { wpm, chunkSize } = readingPace(level);
      const duration = readingDurationMs(level, level);
      expect(duration).toBe(Math.ceil(words.length * 60_000 / wpm));
      expect(readingFrame(words.length, level, duration - 1).progress).toBeLessThan(1);
      expect(readingFrame(words.length, level, duration).progress).toBe(1);
      const replay = readingFrame(words.length, level, 5_000);
      expect(replay.end - replay.first).toBe(chunkSize);
      expect(readingFrame(words.length, level, 5_000)).toEqual(replay);
    }
  });

  it('regenerates the same passage, four unique questions and answer order when resuming from a saved seed', () => {
    const passages = new Set<string>();
    for (let seed = 0; seed < 120; seed++) {
      const round = readingRound(seed);
      expect(readingRound(seed)).toEqual(round);
      const { paragraphs, questions, words } = round;
      expect(words.join(' ')).toBe(paragraphs.join(' '));
      passages.add(words.join(' '));
      expect(new Set(questions.map(item => item.prompt)).size).toBe(4);
      const data: Answers = {};
      questions.forEach(({ choices, answer, evidence }, index) => {
        expect(new Set(choices).size).toBe(4);
        expect(choices).toContain(answer);
        expect(paragraphs[evidence]).toBeTruthy();
        data[`question-${index}`] = answer;
      });
      expect(score('speed-reading', seed, 1, data)).toMatchObject({ correct: 4, total: 4 });
      expect(score('speed-reading', seed, 1, { ...data, 'question-2': '' }).correct).toBe(3);
      expect(score('speed-reading', seed, 1, {}).correct).toBe(0);
    }
    expect(passages.size).toBeGreaterThan(70);
  });
});
