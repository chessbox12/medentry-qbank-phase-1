import type { ScoringProps, Score } from './model.js';

function random(seed: number) {
  let state = seed;
  const int = (max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * max);
  };
  function shuffle<T>(values: T[]) {
    const copy = [...values];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = int(i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
  return { int, shuffle };
}

const nouns = [
  'kites', 'rafts', 'trains', 'carts', 'canoes', 'boats', 'tents', 'ladders', 'desks',
  'beacons', 'badges', 'stripes', 'flags', 'ribbons', 'banners', 'lanterns', 'maps',
  'dogs', 'cats', 'rabbits', 'snails', 'foxes', 'bears', 'birds', 'frogs', 'insects',
];

type Relation = 'all' | 'none' | 'some' | 'exception';
type Clause = { kind: Relation; a: number; b: number };
function describe({ kind, a, b }: Clause, labels: string[]) {
  return (kind === 'all' ? 'All ' : kind === 'none' ? 'No ' : 'Some ') +
    labels[a] + (kind === 'exception' ? ' are not ' : ' are ') + labels[b];
}

// Every bit mask describes one possible membership region. All/no rules
// forbid regions. Existence and multiplicity are handled separately below.
// Each named class is nonempty, as stated in this exercise's instructions.
function testRegion({ kind, a, b }: Clause, region: number) {
  const first = Boolean(region & (1 << a));
  const second = Boolean(region & (1 << b));
  if (kind === 'all') return !first || second;
  if (kind === 'none') return !first || !second;
  return first && (kind === 'some' ? second : !second);
}

type Requirement = { label: string; regions: number[]; minimum: number };

// Each requirement can be met independently, with as many distinct items as
// needed. To disprove "at least two", try using a single shared item for all
// the requirements which cannot be satisfied outside the selected region.
function assessSome(claim: Clause, labels: string[], needs: Requirement[]) {
  const matching = needs.filter(w => w.regions.every(r => testRegion(claim, r)));
  const remainder = needs.some(w => w.regions.every(r =>
    (r & (1 << claim.a)) && !testRegion(claim, r)));
  const two = matching.some(w => w.minimum >= 2)
    || (matching.length > 0 && !matching[0].regions.some(r => matching.every(w => w.regions.includes(r))));
  const group = labels[claim.a];
  const property = (claim.kind === 'some' ? 'belong to ' : 'fall outside ') + labels[claim.b];
  const detail = !matching.length ? 'It is possible that none of the ' + group + ' ' + property + '.'
    : !two ? 'Just one of the ' + group + ' could meet the condition. “Some” requires at least two.'
    : !remainder ? 'All of the ' + group + ' could ' + property + '. “Some” requires at least one exception.'
    : 'At least two of the ' + group + ' must ' + property + ', and at least one other member must do the opposite.';
  return { answer: two && remainder ? 'Yes' : 'No', detail };
}

export function syllogism(seed: number, level: number, version?: 2 | 3) {
  const { int, shuffle } = random(seed);
  const count = level < 4 ? 3 : level < 8 ? 4 : 5;
  const labels = shuffle(nouns).slice(0, count);
  const regions = Array.from({ length: 2 ** count - 1 }, (_, i) => i + 1);
  const kinds: Relation[] = ['all', 'none', 'some', 'exception'];
  const rules: Clause[] = [];
  for (let i = 1; i < count; i++) {
    const flip = int(2);
    const kind = i === 1 || level < 3 ? (int(2) ? 'all' : 'none') : kinds[int(kinds.length)];
    rules.push({ kind, a: i - flip, b: i - 1 + flip });
  }
  if (version === 3 && level >= 3 && int(3) === 0) {
    // Guarantee a genuinely partial overlap in both directions. The middle
    // group provides at least two shared members. The disjoint subgroup
    // provides the exception required for the reverse conclusion.
    rules.splice(0, 2, { kind: 'all', a: 0, b: 1 },
      { kind: 'some', a: 2, b: 1 }, { kind: 'none', a: 0, b: 2 });
  }
  const universal = (rule: Clause) => rule.kind === 'all' || rule.kind === 'none';
  const allowed = regions.filter(r => rules.filter(universal).every(rule => testRegion(rule, r)));
  const requires = rules.filter(rule => !universal(rule));
  const witnesses: Requirement[] = [
    ...labels.map((label, i) => ({ label, minimum: 1, regions: allowed.filter(r => r & (1 << i)) })),
    ...requires.map(rule => ({ label: describe(rule, labels), minimum: version ? 2 : 1, regions: allowed.filter(r => testRegion(rule, r)) })),
  ];
  if (version) for (const rule of requires) {
    witnesses.push({ label: labels[rule.a], minimum: 1,
      regions: allowed.filter(r => (r & (1 << rule.a)) && !testRegion(rule, r)) });
  }
  const choices = [];
  const used = new Set<string>();
  for (let a = 0; a < count; a++) for (let b = 0; b < count; b++) {
    if (a === b) continue;
    for (const kind of kinds) {
      const claim = { kind, a, b };
      const text = describe(claim, labels);
      // The stricter quantifier is directional. B can be entirely inside A.
      const key = kind === 'none' || (!version && kind === 'some') ? kind + Math.min(a, b) + Math.max(a, b) : text;
      if (used.has(key) || rules.some(rule => describe(rule, labels) === text)) continue;
      used.add(key);
      if (version && !universal(claim)) {
        choices.push({ claim, text, ...assessSome(claim, labels, witnesses) });
        continue;
      }
      const counter = allowed.find(r => !testRegion(claim, r));
      const forced = witnesses.find(w => w.regions.every(r => testRegion(claim, r)));
      const yes = universal(claim) ? !counter : Boolean(forced);
      const detail = universal(claim)
        ? counter ? 'The premises allow an item in ' + labels[a] + (kind === 'none' ? ' and ' : ' but outside ') + labels[b] + '.'
          : 'The premises rule out every region that would contradict this statement.'
        : forced ? 'A required group (' + forced.label + ') guarantees at least one such item.'
          : 'Each required group can be represented without any item that satisfies this statement.';
      choices.push({ claim, text, answer: yes ? 'Yes' : 'No', detail });
    }
  }
  if (version) {
    // Even a fork of inclusions with no transitive conclusions yields a
    // useful question about the direction of "only". The first rule is
    // always universal. A No rule already yields its reversed conclusion.
    const first = rules[0];
    if (first.kind === 'all') {
      choices.push({ claim: first, text: 'Only ' + labels[first.b] + ' are ' + labels[first.a], answer: 'Yes',
        detail: 'The group after “only” contains the other group. This restates the first premise.' });
      // Include false “only” statements too, so the wording never gives away the answer.
      for (const q of choices.filter(q => q.claim.kind === 'all' && q.answer === 'No')) {
        if (int(2)) q.text = 'Only ' + labels[q.claim.b] + ' are ' + labels[q.claim.a];
      }
    }
  }
  const pool = shuffle(choices);
  const positive = (version === 3 && pool.find(q => q.claim.kind === 'some' && q.answer === 'Yes'))
    || pool.find(q => q.answer === 'Yes')!;
  const negative = pool.find(q => q.answer === 'No')!;
  const rest = pool.filter(q => q !== positive && q !== negative);
  const questions = shuffle([positive, negative, ...rest.slice(0, level >= 7 ? 3 : 1)]);
  return { labels, rules, allowed, premises: rules.map(rule => describe(rule, labels) + '.').join(' '), questions };
}

export function venn(seed: number, level: number) {
  const { int, shuffle } = random(seed);
  // Positions are interior points of the exact SVG shapes in DecisionExercise.
  const regions = level <= 3
    ? [[1, 93, 158], [2, 236, 87], [4, 307, 207], [6, 283, 135]]
    : level <= 6
      ? [[1, 94, 137], [2, 212, 80], [3, 157, 123], [4, 285, 207], [6, 248, 136]]
      : [[1, 108, 124], [2, 290, 124], [3, 200, 72], [4, 200, 270],
        [5, 141, 192], [6, 259, 192], [7, 200, 137]];
  const cells = regions.map(([mask, x, y]) => ({ mask, x, y, value: 1 + int(level * 3 + 15) }));
  const names = ['A', 'B', 'C'];
  const prompts = [];
  for (let i = 0; i < 3; i++) {
    const a = 1 << i;
    prompts.push({ text: names[i] + ' only', test: (r: number) => r === a });
    for (let j = i + 1; j < 3; j++) {
      const b = 1 << j;
      const pair = names[i] + ' and ' + names[j];
      prompts.push({ text: names[i] + ' or ' + names[j], test: (r: number) => r & (a | b) });
      prompts.push({ text: pair, test: (r: number) => (r & (a | b)) === (a | b) });
      if (level > 3) {
        prompts.push({ text: names[i] + ' but not ' + names[j], test: (r: number) => (r & (a | b)) === a });
        prompts.push({ text: 'Exactly one of ' + pair, test: (r: number) => Boolean(r & a) !== Boolean(r & b) });
      }
    }
  }
  if (level >= 7) prompts.push(
    { text: 'In at least two sets', test: (r: number) => (r & (r - 1)) !== 0 },
    { text: 'In exactly two sets', test: (r: number) => [3, 5, 6].includes(r) },
    { text: 'In only one set', test: (r: number) => [1, 2, 4].includes(r) },
  );
  const unique = new Set<string>();
  const questions = shuffle(prompts).flatMap(({ text, test }) => {
    const included = cells.filter(c => test(c.mask));
    const signature = included.map(c => c.mask).join();
    if (!signature || unique.has(signature)) return [];
    unique.add(signature);
    const answer = included.reduce((sum, cell) => sum + cell.value, 0);
    const options = new Set([answer]);
    for (const cell of shuffle(cells)) {
      if (options.size >= 5) break;
      options.add(answer + (included.includes(cell) ? -1 : 1) * cell.value);
    }
    for (let i = 1; options.size < 5; i++) options.add(answer + i);
    return [{ text, masks: included.map(c => c.mask), answer: String(answer),
      options: shuffle([...options].map(String)), detail: included.map(c => c.value).join(' + ') + ' = ' + answer }];
  }).slice(0, level < 7 ? 3 : 5);
  return { cells, questions };
}

export function scoreDecision({ id, seed, level, data, syllogismVersion }: ScoringProps): Score {
  const { questions } = id === 'syllogisms' ? syllogism(seed, level, syllogismVersion) : venn(seed, level);
  const correct = questions.filter((q, i) => data['answer' + i] === q.answer).length;
  return { correct, total: questions.length, explanation: id === 'syllogisms'
    ? 'A statement follows only when it holds in every arrangement allowed by the premises.'
    : 'Count each qualifying section once, including shared regions.' };
}
