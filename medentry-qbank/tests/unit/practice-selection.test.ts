import { describe, expect, it } from 'vitest';
import { activePracticeIds, completePassageGroups, leastSeenFirst, passageUnitQuestionCounts, rankCompletePassages, reachablePassageQuestionCounts, selectExactPassageQuestions, validateDmCategories } from '../../server/practice-selection.js';

it('retains adaptive VR order after excluding incomplete passages and prioritises unseen units', () => {
  const group = (prefix: string) => [1, 2, 3, 4].map(n => prefix + n);
  const light = group('a'), hardest = group('b'), medium = group('c'), other = group('d');
  const source = [...medium, ...other, ...light, ...hardest];
  const lookup = (id: string) => ({
    id, groupId: id[0], category: id[0] === 'd' ? 'TFCT' : 'Reading',
    load: id[0] === 'a' ? 5 : id[0] === 'c' ? 10 : 15,
  });
  const ranked = rankCompletePassages(source, source, 'stretch', lookup);
  expect(ranked).toEqual([...hardest, ...other, ...medium, ...light]);
  expect(rankCompletePassages(source, source, 'lighter', lookup)).toEqual([...light, ...other, ...medium, ...hardest]);
  expect(rankCompletePassages(source, source, 'standard', lookup)).toEqual(source);
  expect(rankCompletePassages(source, source.filter(id => id !== 'b3'), 'stretch', lookup))
    .toEqual([...medium, ...other, ...light]);
  const reordered = leastSeenFirst(ranked, [['b2']], id => lookup(id).groupId);
  expect(reordered).toEqual([...other, ...medium, ...light, ...hardest]);
  const reading = reordered.filter(id => lookup(id).category === 'Reading');
  expect(selectExactPassageQuestions(completePassageGroups(reordered, reading, lookup), 4)).toEqual(medium);
});

it('keeps four-item VR passages atomic for every overlap of reservations and prior exposures', () => {
  const loads = [2, 12, 6, 6]; // Include an equal-load tie to exercise bank order.
  const groups = loads.map((_, i) => [0, 1, 2, 3].map(j => i + '-' + j));
  const source = groups.flat();
  const lookup = (id: string) => ({
    id, groupId: id[0], category: 'Reading', load: loads[Number(id[0])],
  });
  const member = (mask: number, i: number) => Number(Boolean(mask & (1 << i)));
  for (let reserved = 0; reserved < 16; reserved++) {
    const available = groups.flatMap((unit, i) => member(reserved, i) ? unit.filter((_, j) => j !== i) : unit);
    for (const level of [undefined, 'standard', 'lighter', 'stretch'] as const) {
      const ranked = rankCompletePassages(source, available, level, lookup);
      const direction = level === 'stretch' ? -1 : level === 'lighter' ? 1 : 0;
      // The fixture path uses the ranking directly. The imported path also
      // prioritises lower exposure, even for a one-question retry.
      for (const seen of [null, ...Array.from({ length: 16 }, (_, mask) => mask)]) {
        const exposure = (i: number) => member(seen ?? 0, i);
        const history = groups.filter((_, i) => exposure(i)).map(unit => [unit[1]]);
        const ids = seen === null ? ranked : leastSeenFirst(ranked, history, id => lookup(id).groupId);
        const eligible = loads.map((_, i) => i).filter(i => !member(reserved, i));
        const expected = eligible.sort((a, b) =>
          exposure(a) - exposure(b) || direction * (loads[a] - loads[b]) || a - b
        ).flatMap(i => groups[i]);
        expect(ids).toEqual(expected);
        const units = completePassageGroups(ids, ids, lookup);
        for (let n = 4; n <= expected.length; n += 4) {
          expect(selectExactPassageQuestions(units, n)).toEqual(expected.slice(0, n));
        }
      }
    }
  }
});

it('accepts each legal DM subset and All, never a stale or repeated label', () => {
  const bank = ['a', 'b', 'c', 'd', 'e', 'f'];
  for (let mask = 0; mask < 64; mask++) {
    const selected = bank.filter((_, index) => mask & (1 << index)).reverse();
    const validate = () => validateDmCategories(selected, bank);
    if (selected.length === 5) expect(validate).toThrow('1-4');
    else expect(validate).not.toThrow();
  }
  expect(() => validateDmCategories(['a', 'a'], bank)).toThrow('distinct');
  expect(() => validateDmCategories(['b', 'retired'], bank)).toThrow('available');
});

it('uses only active provider IDs for retries and never widens an empty selection', () => {
  const current = ['approved-one', 'approved-two'];
  expect(activePracticeIds(current)).toEqual(current);
  expect(activePracticeIds(current, [])).toEqual([]);
  expect(activePracticeIds(current, ['approved-two', 'approved-one', 'approved-two'])).toEqual(['approved-two', 'approved-one']);
  for (const retired of ['fx-vr-01', 'fx-dm-01', 'fx-qr-01']) {
    expect(() => activePracticeIds(current, [retired])).toThrow(/no longer available/);
    expect(() => activePracticeIds(current, [retired, current[0]])).toThrow(/no longer available/);
  }
});

const questions = new Map([
  ['a1', { id: 'a1', groupId: 'passage-a' }],
  ['a2', { id: 'a2', groupId: 'passage-a' }],
  ['a3', { id: 'a3', groupId: 'passage-a' }],
  ['b1', { id: 'b1', groupId: 'passage-b' }],
  ['b2', { id: 'b2', groupId: 'passage-b' }],
  ['c1', { id: 'c1', groupId: 'passage-c' }],
  ['c2', { id: 'c2', groupId: 'passage-c' }],
  ['ungrouped', { id: 'ungrouped' }],
]);
const ids = [...questions.keys()];
const lookup = (id: string) => questions.get(id);

describe('Practice passage selection', () => {
  it('excludes partial and ungrouped passages without expanding a category filter', () => {
    expect(completePassageGroups(ids, ['a1', 'a2', 'b1', 'b2', 'ungrouped'], lookup)).toEqual([
      ['b1', 'b2'],
    ]);
  });

  it('merges repeated group IDs in source order without counting duplicate section IDs', () => {
    expect(completePassageGroups(
      ['a1', 'b1', 'a1', 'a2', 'b2', 'a3'],
      ['a1', 'a2', 'a3', 'b1', 'b2'],
      lookup,
    )).toEqual([
      ['a1', 'a2', 'a3'],
      ['b1', 'b2'],
    ]);
  });

  it('keeps category scopes passage-atomic and ignores mismatched lookup records', () => {
    const mismatchedLookup = (id: string) => id === 'a2' ? { id: 'other-id', groupId: 'passage-a' } : lookup(id);
    expect(completePassageGroups(ids, ['a1', 'a2', 'a3', 'c1', 'c2'], mismatchedLookup)).toEqual([
      ['c1', 'c2'],
    ]);
    expect(completePassageGroups(ids, ['a1', 'a2', 'c1', 'c2'], lookup)).toEqual([
      ['c1', 'c2'],
    ]);
  });

  it('retains the earliest available combination and source order on large synthetic collections', () => {
    const groups = Array.from({ length: 1536 }, (_, i) => Array.from({ length: 4 }, (_, j) => 'q-' + i + '-' + j));
    expect(reachablePassageQuestionCounts(groups)).toEqual(groups.map((_, i) => 4 * (i + 1)));
    expect(selectExactPassageQuestions(groups, 6112)).toEqual(groups.slice(0, 1528).flat());
    expect(selectExactPassageQuestions(groups, 6113)).toBeNull();
    expect(selectExactPassageQuestions(groups, Number.MAX_SAFE_INTEGER)).toBeNull();
    expect(selectExactPassageQuestions([['a'], ['b', 'c'], ['d', 'e', 'f']], 3)).toEqual(['a', 'b', 'c']);
  });

  it('finds a stable whole-passage combination for an exact requested count', () => {
    const groups = completePassageGroups(ids, ids, lookup);
    expect(selectExactPassageQuestions(groups, 5)).toEqual(['a1', 'a2', 'a3', 'b1', 'b2']);
    expect(selectExactPassageQuestions(groups, 6)).toBeNull();
    expect(selectExactPassageQuestions(groups, 1)).toBeNull();
  });

  it('returns an empty exact selection only for an explicit zero request', () => {
    expect(selectExactPassageQuestions([['a1', 'a2']], 0)).toEqual([]);
  });

  it('fails closed for invalid counts and malformed or overlapping groups', () => {
    const invalidGroups = [
      [[]],
      [['']],
      [['a1', 'a1']],
      [['a1'], ['a1']],
    ];
    for (const groups of invalidGroups) {
      expect(selectExactPassageQuestions(groups, 1)).toBeNull();
      expect(reachablePassageQuestionCounts(groups)).toEqual([]);
      expect(passageUnitQuestionCounts(groups)).toEqual([]);
    }
    for (const requested of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(selectExactPassageQuestions([['a1']], requested)).toBeNull();
    }
    expect(selectExactPassageQuestions([], 0)).toEqual([]);
    expect(selectExactPassageQuestions([], 1)).toBeNull();
  });

  it('publishes exact reachable counts separately from ordered unit totals', () => {
    const groups = [['a1', 'a2', 'a3'], ['b1', 'b2'], ['c1', 'c2']];
    expect(reachablePassageQuestionCounts(groups)).toEqual([2, 3, 4, 5, 7]);
    expect(passageUnitQuestionCounts(groups)).toEqual([3, 5, 7]);
  });

  it('matches a brute-force oracle for every small synthetic group-size combination', () => {
    const sizeSets: number[][] = [[]];
    for (let length = 1; length <= 5; length += 1) {
      const build = (prefix: number[]) => {
        if (prefix.length === length) {
          sizeSets.push(prefix);
          return;
        }
        for (let size = 1; size <= 4; size += 1) build([...prefix, size]);
      };
      build([]);
    }

    for (const sizes of sizeSets) {
      const groups = sizes.map((size, groupIndex) => Array.from(
        { length: size },
        (_, questionIndex) => `g${groupIndex}-q${questionIndex}`,
      ));
      const total = sizes.reduce((sum, size) => sum + size, 0);
      const expected = new Set<number>();
      for (let mask = 1; mask < 2 ** sizes.length; mask += 1) {
        let count = 0;
        for (let index = 0; index < sizes.length; index += 1) {
          if (mask & (1 << index)) count += sizes[index];
        }
        expected.add(count);
      }

      expect(reachablePassageQuestionCounts(groups)).toEqual([...expected].sort((left, right) => left - right));
      expect(passageUnitQuestionCounts(groups)).toEqual(sizes.map((_, index) => sizes.slice(0, index + 1).reduce((sum, size) => sum + size, 0)));

      for (let requested = 0; requested <= total + 1; requested += 1) {
        const selected = selectExactPassageQuestions(groups, requested);
        const reachable = requested === 0 || expected.has(requested);
        expect(selected === null).toBe(!reachable);
        if (selected) {
          expect(selected).toHaveLength(requested);
          expect(new Set(selected).size).toBe(selected.length);
          const selectedGroups = groups.filter((group) => selected.includes(group[0]));
          expect(selected).toEqual(selectedGroups.flat());
        }
      }
    }
  }, 120_000);
});
