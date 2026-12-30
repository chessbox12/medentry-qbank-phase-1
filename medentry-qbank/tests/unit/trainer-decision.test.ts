import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { scoreDecision, syllogism, venn } from '../../src/trainers/decision.js';
import { scoreRound, startRound } from '../../src/trainers/catalogue.js';
import { emptyStore, finishRound, parseStore } from '../../src/trainers/progress.js';

// Independent model checker for the displayed sentences. Count
// named individuals directly. Two copies of each permitted type suffice:
// no rule can distinguish a count of two from a larger count.
function statement(text: string) {
  const match = /^(All|No|Some|Only) (\w+) are (not )?(\w+)$/.exec(text);
  if (!match) throw Error(text);
  const [, quantifier, subject, negative, object] = match;
  const group = (item: string[]) => item.includes(quantifier === 'Only' ? object : subject);
  const fits = (item: string[]) => group(item) &&
    item.includes(quantifier === 'Only' ? subject : object) !== !!negative;
  const permits = (item: string[]) => quantifier === 'Some' || !group(item) || (quantifier === 'No' ? !fits(item) : fits(item));
  const holds = (population: string[][]) => quantifier === 'Some'
    ? population.filter(fits).length >= 2 && population.some(i => group(i) && !fits(i))
    : population.every(permits);
  return { group, fits, holds, permits, quantifier };
}

function checkStatements(labels: string[], premises: string, questions: { text: string; answer: string }[]) {
  const rules = premises.slice(0, -1).split('. ').map(statement);
  const types = labels.reduce<string[][]>((sets, label) => [...sets, ...sets.map(s => [...s, label])], [[]])
    .filter(i => i.length && rules.every(rule => rule.permits(i)));
  const all = types.concat(types);
  const valid = (population: string[][]) => labels.every(label => population.some(i => i.includes(label)))
    && rules.every(rule => rule.holds(population));
  expect(valid(all), premises).toBe(true);
  for (const q of questions) {
    const claim = statement(q.text);
    const samples = [all];
    if (claim.quantifier === 'Some') {
      // To violate "some", either every subject matches, or at most one does.
      // Keep all unrestricted individuals in each counterexample.
      samples.push(all.filter(i => !claim.group(i) || claim.fits(i)));
      const outside = all.filter(i => !claim.fits(i));
      samples.push(outside, ...types.filter(claim.fits).map(item => [...outside, item]));
    }
    const refuted = samples.some(items => valid(items) && !claim.holds(items));
    expect(q.answer, premises + ' ' + q.text).toBe(refuted ? 'No' : 'Yes');
  }
}

// Check the displayed prose directly. An independent satisfiability test
// constructs a separate item for every existence requirement, then propagates
// inclusions. It does not inspect the trainer's regions or its internal claims.
function consistent(labels: string[], statements: string[], negated?: string) {
  const includes = new Map(labels.map(label => [label, new Set([label])]));
  const disjoint: [string, string][] = [];
  const items: { groups: Set<string>; excluded?: string }[] = labels.map(label => ({ groups: new Set([label]) }));
  for (const line of [...statements, ...(negated ? [negated] : [])]) {
    const match = /^(All|No|Some) (\w+) are (not )?(\w+)$/.exec(line);
    if (!match) throw Error('Unexpected clause: ' + line);
    const [, quantifier, a, negative, b] = match;
    if (!includes.has(a) || !includes.has(b)) throw Error('Unknown group');
    const kind = negative ? 'Except' : quantifier;
    const rule = line === negated ? ({ All: 'Except', No: 'Some', Some: 'No', Except: 'All' })[kind] : kind;
    if (rule === 'All') includes.get(a)!.add(b);
    else if (rule === 'No') disjoint.push([a, b]);
    else if (rule === 'Some') items.push({ groups: new Set([a, b]) });
    else if (rule === 'Except') items.push({ groups: new Set([a]), excluded: b });
    else throw Error('Unsupported relation');
  }
  return items.every(({ groups, excluded }) => {
    // Iteration over a Set visits newly added members to the fixed point.
    for (const group of groups) for (const parent of includes.get(group)!) groups.add(parent);
    return !(excluded && groups.has(excluded)) && !disjoint.some(([a, b]) => groups.has(a) && groups.has(b));
  });
}

function shapeDistance(svg: string, x: number, y: number) {
  const attr = (name: string) => {
    const match = new RegExp(' ' + name + '="([^"]+)"').exec(svg);
    if (!match) throw Error('Missing SVG attribute ' + name);
    return match[1];
  };
  if (svg.startsWith('<circle')) return Math.hypot(x - Number(attr('cx')), y - Number(attr('cy'))) - Number(attr('r'));
  if (svg.startsWith('<rect')) {
    const dx = x - Number(attr('x'));
    const dy = y - Number(attr('y'));
    return Math.max(-dx, -dy, dx - Number(attr('width')), dy - Number(attr('height')));
  }
  const points = attr('points').split(' ').map(pair => pair.split(',').map(Number));
  // Each clockwise edge defines an interior half-plane in screen coordinates.
  return Math.max(...points.map(([a, b], i) => {
    const [c, d] = points[(i + 1) % points.length];
    return ((d - b) * (x - a) - (c - a) * (y - b)) / Math.hypot(d - b, c - a);
  }));
}

function satisfies(prompt: string, groups: string[]) {
  if (prompt === 'In only one set') return groups.length === 1;
  if (prompt === 'In exactly two sets') return groups.length === 2;
  if (prompt === 'In at least two sets') return groups.length >= 2;
  const names: string[] = prompt.match(/\b[ABC]\b/g) ?? [];
  const hits = names.filter(name => groups.includes(name)).length;
  if (prompt.endsWith(' only')) return groups.length === 1 && hits === 1;
  if (prompt.startsWith('Exactly one')) return hits === 1;
  if (prompt.includes(' but not ')) return groups.includes(names[0]) && !groups.includes(names[1]);
  if (prompt.includes(' and ')) return hits === 2;
  if (prompt.includes(' or ')) return hits >= 1;
  throw Error('Unexpected Venn question ' + prompt);
}

describe('Decision Making trainers', () => {
  it('checks the strict meaning of Some and the direction of Only across all difficulties', () => {
    const variation = new Set<string>();
    for (let level = 1; level <= 10; level++) for (let seed = 0; seed < 100; seed++) {
      const round = startRound('syllogisms', { ...emptyStore(), level }, seed, 1000);
      expect(round.syllogismVersion).toBe(3);
      const previous = syllogism(seed, level, 2);
      checkStatements(previous.labels, previous.premises, previous.questions);
      const { labels, questions, premises } = syllogism(seed, level, round.syllogismVersion);
      checkStatements(labels, premises, questions);
      expect(new Set(questions.map(q => q.answer))).toEqual(new Set(['Yes', 'No']));
      expect(new Set(questions.map(q => q.text)).size).toBe(questions.length);
      for (const q of questions) variation.add(q.text.split(' ')[0] + q.answer);
    }
    for (const type of ['SomeYes', 'SomeNo', 'OnlyYes', 'OnlyNo']) expect(variation).toContain(type);
  });

  it('keeps old syllogism drafts and history on the same rules and rejects foreign versions', () => {
    for (const version of [undefined, 2, 3] as const) {
      const store = { ...emptyStore(), level: 8 };
      const draft = { ...startRound('syllogisms', store, 121, 100), syllogismVersion: version };
      const { questions } = syllogism(draft.seed, draft.level, version);
      draft.data = Object.fromEntries(questions.map((q, i) => ['answer' + i, q.answer]));
      const restored = parseStore(JSON.stringify({ ...store, draft }), 'syllogisms');
      expect(restored.draft?.syllogismVersion).toBe(version);
      expect(scoreRound(restored.draft!).correct).toBe(questions.length);
      const completed = finishRound(restored, restored.draft!, scoreRound(restored.draft!), 200);
      const saved = parseStore(JSON.stringify(completed), 'syllogisms').history[0];
      expect(saved.syllogismVersion).toBe(version);
      expect(scoreRound(saved).correct).toBe(questions.length);
      expect(parseStore(JSON.stringify({ ...store, draft: { ...draft, syllogismVersion: 4 } }), 'syllogisms').draft).toBeUndefined();
    }
  });

  it('has satisfiable premises and exactly the conclusions proved by contradiction from the displayed rules', () => {
    for (let level = 1; level <= 10; level++) for (let seed = 0; seed < 80; seed++) {
      const { labels, questions, premises } = syllogism(seed, level);
      const statements = premises.slice(0, -1).split('. ');
      expect(consistent(labels, statements)).toBe(true);
      expect(new Set(questions.map(q => q.answer))).toEqual(new Set(['Yes', 'No']));
      expect(new Set(questions.map(q => q.text)).size).toBe(questions.length);
      for (const q of questions) {
        expect(statements).not.toContain(q.text);
        expect(q.answer).toBe(consistent(labels, statements, q.text) ? 'No' : 'Yes');
      }
    }
  });

  it('keeps every number and its review highlight inside the correct visible regions', async () => {
    const { DecisionExercise } = await import('../../src/trainers/' + 'DecisionExercise.tsx');
    for (let level = 1; level <= 10; level++) {
      const markup = renderToStaticMarkup(createElement(DecisionExercise, {
        id: 'venn-diagram', seed: 5, level, preview: true, review: false, data: {},
        elapsedMs: 0, limitMs: 90000, timer: null, calculator: null,
      }));
      const group: string[] = markup.match(/<(?:circle|rect|polygon) [^>]+>/g) ?? [];
      expect(group).toHaveLength(3);
      for (const { x, y, mask, value } of venn(5, level).cells) {
        expect(markup).toMatch(new RegExp(`<text [^>]*x="${x}" y="${y + 6}"[^>]*>${value}</text>`));
        const distances = group.map(svg => shapeDistance(svg, x, y));
        expect(distances.map(d => d < 0)).toEqual([1, 2, 4].map(bit => !!(mask & bit)));
        expect(Math.min(...distances.map(Math.abs)), `level ${level}, (${x}, ${y})`).toBeGreaterThan(17);
      }
    }
  });

  it('counts each qualifying region exactly once and presents five distinct choices', () => {
    for (let level = 1; level <= 10; level++) for (let seed = 0; seed < 60; seed++) {
      const { cells, questions } = venn(seed, level);
      expect(new Set(questions.map(q => q.masks.join(','))).size).toBe(questions.length);
      for (const q of questions) {
        const selected = cells.filter(cell => satisfies(q.text, ['A', 'B', 'C'].filter((_, i) => cell.mask & 2 ** i)));
        expect(q.masks).toEqual(selected.map(c => c.mask));
        expect(q.answer).toBe(String(selected.reduce((total, c) => total + c.value, 0)));
        expect(q.options).toContain(q.answer);
        expect(new Set(q.options).size).toBe(5);
      }
    }
  });

  it('replays decisions from their seed, ignoring skipped and out-of-range answers', () => {
    for (const id of ['syllogisms', 'venn-diagram'] as const) {
      const round = { id, seed: 23544, level: 8, elapsedMs: 2000, limitMs: 30000 };
      const generator = id === 'syllogisms' ? syllogism : venn;
      const { questions } = generator(round.seed, round.level);
      const data = Object.fromEntries(questions.map((q, i) => ['answer' + i, q.answer]));
      expect(scoreDecision({ ...round, data }).correct).toBe(questions.length);
      expect(scoreDecision({ ...round, data: { ...data, answer0: '', answer12: 'Yes' } }).correct).toBe(questions.length - 1);
    }
  });
});
