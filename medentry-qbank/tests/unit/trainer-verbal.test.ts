import { describe, expect, it } from 'vitest';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Answers, ExerciseProps, ScoringProps } from '../../src/trainers/model.js';
import { scoreRound, startRound } from '../../src/trainers/catalogue.js';
import { emptyStore, parseStore } from '../../src/trainers/progress.js';
import {
  evidenceSelection, exactEvidence, inferenceItems, inferenceRound, keywordRound, keywordScore, readingDurationMs, readingFrame, readingPace,
  readingRound, readingScrollDelta, scoreVerbal, selectEvidence, selection, toggleSelection,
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
  it('uses three distinct reproducible passages and scores each against its own evidence', () => {
    const clues = new Set<string>();
    for (let seed = 0; seed < 150; seed++) {
      const level = seed % 10 + 1;
      const round = startRound('inference', { ...emptyStore(), level }, seed, 1000);
      const items = inferenceItems(seed, level, round.inferenceVersion);
      expect(round.inferenceVersion).toBe(3);
      expect(items).toEqual(inferenceItems(seed, level, 3));
      expect(items.map(q => q.answers.length)).toEqual([1, 2, 2]);
      expect(new Set(items.map(q => q.sentences[0])).size).toBe(3);
      clues.add(items[0].prompt);
      const data: Answers = {};
      items.forEach(({ answers, sentences, breaks }, i) => {
        expect(sentences).toHaveLength((i === 1 ? 16 : 17) + Math.max(0, level - 7));
        expect(new Set(sentences).size).toBe(sentences.length);
        expect(breaks).toHaveLength(4);
        expect(breaks.every((end, k) => end > (breaks[k - 1] ?? 0) && end < sentences.length)).toBe(true);
        expect(answers.every(a => a > 0 && a < sentences.length)).toBe(true);
        if (i) {
          const paragraph = (index: number) => breaks.filter(b => b <= index).length;
          expect(paragraph(answers[0])).not.toBe(paragraph(answers[1]));
        }
        data['question-' + i] = [...answers].reverse().join(',');
      });
      expect(scoreRound({ ...round, data })).toMatchObject({ correct: 3, total: 3 });
      expect(scoreRound({ ...round, data: { ...data,
        'question-1': String(items[1].answers[0]), 'question-2': '',
      } })).toMatchObject({ correct: 1, total: 3 });
      expect(scoreRound(round).correct).toBe(0);
    }
    expect(clues.size).toBeGreaterThanOrEqual(20);
  });

  it('uses every non-opening slot for single clues without favouring a fixed sentence', () => {
    for (const level of [1, 2, 3, 5, 7, 8, 10]) {
      const counts = Array<number>(16 + Math.max(0, level - 7)).fill(0);
      for (let seed = 0; seed < 512; seed++) {
        const [first] = inferenceItems(seed, level, 3);
        counts[first.answers[0] - 1]++;
      }
      const average = 512 / counts.length;
      expect(Math.min(...counts)).toBeGreaterThan(average / 3);
      expect(Math.max(...counts)).toBeLessThan(average * 2);
    }
  });

  it('keeps the same lead, evidence, paragraphs and linked passages when redistributing single clues', () => {
    for (let seed = 0; seed < 40; seed++) {
      const level = seed % 10 + 1;
      const [original, ...originalPairs] = inferenceItems(seed, level, 2);
      const [current, ...pairs] = inferenceItems(seed, level, 3);
      expect(current.sentences[0]).toBe(original.sentences[0]);
      expect(current.sentences[current.answers[0]]).toBe(original.sentences[original.answers[0]]);
      expect(current.breaks).toEqual(original.breaks);
      expect(current.prompt).toBe(original.prompt);
      expect(current.reason).toBe(original.reason);
      expect([...current.sentences].sort()).toEqual([...original.sentences].sort());
      expect(pairs).toEqual(originalPairs);
    }
  });

  it('keeps version 2 and 3 answer keys stable across reloads in both paragraph orders', () => {
    const samples = [
      { seed: 0, level: 1, original: 16, current: 1, pairs: [[4, 12], [5, 13]] },
      { seed: 9, level: 1, original: 4, current: 6, pairs: [[4, 13], [8, 13]] },
      { seed: 0, level: 2, original: 4, current: 9, pairs: [[10, 6], [7, 13]] },
      { seed: 2, level: 10, original: 13, current: 8, pairs: [[13, 5], [8, 14]] },
    ];
    for (const { seed, level, original, current, pairs } of samples) {
      const round = startRound('inference', { ...emptyStore(), level }, seed, 1000);
      for (const inferenceVersion of [2, 3]) {
        const answers = [[inferenceVersion === 2 ? original : current], ...pairs];
        const data = Object.fromEntries(answers.map((a, i) => ['question-' + i, a.join(',')]));
        const draft = { ...round, data, inferenceVersion };
        const saved = parseStore(JSON.stringify({ draft, history: [] }), 'inference').draft!;
        expect(saved.inferenceVersion).toBe(inferenceVersion);
        expect(inferenceItems(seed, level, saved.inferenceVersion).map(q => q.answers)).toEqual(answers);
        expect(scoreRound(saved)).toMatchObject({ correct: 3, total: 3 });
      }
    }
  });

  it('replaces a single choice, keeps a repeated click and allows removing either half of a pair', () => {
    expect(selectEvidence([1], 3, 1)).toEqual([3]);
    expect(selectEvidence([3], 3, 1)).toEqual([3]);
    expect(selectEvidence([1, 2], 3, 2)).toEqual([1, 2]);
    expect(selectEvidence([1, 2], 2, 2)).toEqual([1]);
    expect(selectEvidence([1, 2], 1, 2)).toEqual([2]);
  });

  it('renders a restored partial answer, an empty final prompt and the keyed single-sentence review', async () => {
    const round = startRound('inference', emptyStore(), 9, 1000);
    const [first, second, third] = inferenceItems(round.seed, round.level, round.inferenceVersion);
    const data = { 'question-0': String(first.answers[0]), 'question-1': String(second.answers[0]), position: '1' };
    const raw = JSON.stringify({ history: [], draft: { ...round, data, elapsedMs: 12000 } });
    const draft = parseStore(raw, 'inference').draft!;
    const current = await render('inference', draft);
    expect(current).toContain('1 of 2 sentences selected');
    expect(current).toContain(second.sentences[0]);
    expect(current).not.toContain(first.sentences[0]);
    expect(current.match(/is-selected/g)).toHaveLength(1);
    expect(current).not.toContain('<button class="tr-outline" disabled');
    const last = await render('inference', { ...draft, data: { ...data, position: '2' } });
    expect(last).toContain(third.sentences[0]);
    expect(last).toContain('0 of 2 sentences selected');
    expect(last).toContain('<button class="tr-outline">FINISH');
    const review = await render('inference', { ...draft, review: true });
    expect(review).toContain('Select 1 sentence.');
    expect(review).toContain('Evidence in sentence ' + (first.answers[0] + 1));
    expect(review.match(/is-correct/g)).toHaveLength(1);
    expect(review).toContain(first.reason);
  });

  it('keeps historic answer positions and the old completion requirement for unversioned drafts', async () => {
    expect(inferenceItems(9, 1).map(q => q.answers)).toEqual([[3, 6], [4, 7], [1, 5]]);
    expect(inferenceItems(142, 10).map(q => q.answers)).toEqual([[2, 8], [3, 9], [1, 6]]);
    const old = await render('inference', { data: { 'question-0': '3' } });
    expect(old).toContain('Select 2 sentences.');
    expect(old).toContain('<button class="tr-outline" disabled');
    const draft = startRound('inference', emptyStore(), 9, 1000);
    const raw = JSON.stringify({ history: [], draft: { ...draft, inferenceVersion: 4 } });
    expect(parseStore(raw, 'inference').draft).toBeUndefined();
  });

  it('never awards a mark or highlights a valid subset of a corrupted selection', async () => {
    const round = startRound('inference', emptyStore(), 9, 1000);
    const [first, second] = inferenceItems(round.seed, round.level, round.inferenceVersion);
    const one = String(first.answers[0]);
    for (const invalid of [one + ',99', one + ',0', one + ',' + one, one + ',', '0' + one, 'x,' + one]) {
      const data = { 'question-0': invalid, 'question-1': second.answers.join(',') + ',99' };
      expect(scoreRound({ ...round, data }).correct).toBe(0);
      const active = await render('inference', { ...round, data });
      expect(active).not.toContain('is-selected');
    }
  });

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
    const damaged = { 'question-0': '0,,1,1,foo,-3,2.4' };
    expect(evidenceSelection(damaged, 'question-0', 16, 2)).toEqual([0, 1]);
    expect(evidenceSelection(damaged, 'question-0', 16, 2, 2)).toEqual([]);
    expect(evidenceSelection(damaged, 'question-0', 16, 2, 3)).toEqual([]);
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
  it('rejects a damaged selection as a whole in saved scores and highlighted words', async () => {
    const round = startRound('keyword-scanning', emptyStore(), 27, 1000);
    delete round.reportId; // Original saved seed, before topics rotated.
    // Both words of “last row” may have been saved for one match.
    for (const found of ['82,158,2', '82,158,3', '82,158,2,3', '3,2,158,82']) {
      expect(scoreRound({ ...round, data: { found } })).toMatchObject({ correct: 3, total: 3 });
    }
    for (const suffix of [',999', ',82', ',', ',x', ',-1', ',01', ',1.5']) {
      const draft = { ...round, data: { found: '82,158,2' + suffix } };
      expect(scoreRound(draft)).toMatchObject({ correct: 0, total: 3 });
      const active = await render('keyword-scanning', draft);
      expect(active).not.toContain('is-selected');
      const review = await render('keyword-scanning', { ...draft, review: true });
      expect(review.match(/is-missed/g)).toHaveLength(4);
      expect(review).not.toContain('is-correct');
    }
  });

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
  it('keeps a full group visible across wrapped lines and paragraph gaps without moving an already visible group', () => {
    expect(readingScrollDelta(244, 30, 142)).toBe(0);
    // The first word at 150px used to pass the bottom-margin check even
    // though the final word after a paragraph break was outside the pane.
    expect(readingScrollDelta(244, 150, 251)).toBeGreaterThan(0);
    for (const height of [152, 244, 316, 524]) {
      for (const groupHeight of [21, 75, 129, height]) {
        for (const top of [-220, -10, 0, 50, 140, 320, 790]) {
          const bottom = top + groupHeight;
          const delta = readingScrollDelta(height, top, bottom);
          expect(top - delta).toBeGreaterThanOrEqual(0);
          expect(bottom - delta).toBeLessThanOrEqual(height);
          expect(readingScrollDelta(height, top - delta, bottom - delta)).toBe(0);
        }
      }
    }
  });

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
