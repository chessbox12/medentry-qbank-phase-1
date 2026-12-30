import type { TrainerId } from './trainers/model.js';

export const studyPrompts = ['How do I review a mock?', 'Help me practise inference', 'Calculate 15% of 240'] as const;
type Destination = { label: string; to: string };
type Answer = { text: string; links: Destination[] };

const qbank = '/ucat/qbank/';
const practice = { label: 'Open Practice', to: qbank + 'practice/subtest' };
const history = { label: 'Practice history', to: qbank + 'history' };
const full = { label: 'Full Mocks', to: qbank + 'full-exam-mocks' };
const fullHistory = { label: 'Full Mock history', to: history.to + '/full-exam' };
const subtestHistory = { label: 'Subtest history', to: history.to + '/subtest' };
const subtest = { label: 'Subtest Mocks', to: qbank + 'subtest-mocks' };
const allTrainers = { label: 'Skill Trainers', to: '/ucat/skill-trainers' };

function answer(text: string, ...links: Destination[]): Answer { return { text, links }; }
function trainer(id: TrainerId, label: string): Destination {
  return { label, to: allTrainers.to + '/' + id + '-trainer' };
}

const drills: [RegExp, TrainerId, string, string, string][] = [
  [/\b(infer\w*|draw conclusions?)\b/, 'inference', 'Inference',
    'Find the smallest set of sentences that supports the conclusion. Check each one by removing it. If the conclusion still follows, you may have selected more than you need.',
    'All staff working after six need a pass. Asha works until eight. She needs a pass. Someone else carrying a pass might finish at noon.'],
  [/\b(keywords?|scan\w*)\b/, 'keyword-scanning', 'Keyword Scanning',
    'Start with a distinctive name, number or phrase. Scan the text for every occurrence, then read the surrounding sentence for changes in meaning.',
    'For a target of “rail fares”, find the whole phrase. A sentence about “bus fares” shares a word but answers a different question.'],
  [/\b(speed read\w*|read\w* (speed|faster)|wpm)\b/, 'speed-reading', 'Speed Reading',
    'Read in short groups of words. At the end of a paragraph, recall the main claim and one supporting detail. Increase your pace once you can do both reliably.',
    'Try grouping “The committee / postponed the vote / until Friday”. Then recall who acted, what changed and when.'],
  [/\b(syllog\w*|quantifiers?|premises?)\b/, 'syllogisms', 'Syllogisms',
    'Draw the groups described in the premises. Try to build one arrangement where the conclusion fails. If it still obeys every premise, the conclusion does not have to follow.',
    'Only members can vote. Every voter must therefore be a member. A member who chooses to abstain shows why the reverse need not hold.'],
  [/\b(venn|intersections?|overlaps?)\b/, 'venn-diagram', 'Venn Diagram',
    'Fill the intersection first. Subtract that number from each group total before filling the single-group regions. Check that all regions, including neither, add to the population.',
    'Of 30 people, 14 run, 12 swim and 5 do both. That leaves 9 who only run and 7 who only swim. Together with the 5 in both, that makes 21, leaving 9 in neither.'],
  [/\b(keypad|calculator|numpad|number pad)\b/, 'numeric-keypad', 'Numeric Keypad',
    'Practise a short string accurately before speeding up. Check the operation sign and decimal point. Estimate the size of your result before accepting the display.',
    'For 18.5 × 4, estimate 20 × 4 = 80. The exact result is 74. A display of 740 suggests a misplaced decimal.'],
  [/\b(graphs?|tables?|charts?|data interpretation)\b/, 'graph-table', 'Graph Table',
    'Identify the period, row and units first. Select only the values you need. Estimate your result, then do the calculation and round once at the end.',
    'A table reports sales in thousands. A change from 4.2 to 5.1 is a difference of 0.9 thousand, or 900 sales.'],
  [/\b(arithmetic|mental math\w*|fractions?|multiplication)\b/, 'arithmetic', 'Arithmetic',
    'Break the calculation into easy parts. Check the order of magnitude before entering the answer.',
    'For 19 × 16, use 20 × 16 − 16. That gives 320 − 16 = 304.'],
];

// Fixed decimal places keep even the largest accepted product exact.
const scale = 1_000_000n;
function scaled(value: string) {
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  return BigInt(whole + fraction.padEnd(6, '0')) * (value.startsWith('-') ? -1n : 1n);
}

function decimal(n: bigint, d: bigint) {
  const sign = n !== 0n && (n < 0n) !== (d < 0n) ? '-' : '';
  const absN = n < 0n ? -n : n;
  const absD = d < 0n ? -d : d;
  const places = scale * scale;
  const exact = absN * places % absD === 0n;
  const value = (absN * places + absD / 2n) / absD;
  if (!exact && value === 0n) return ' ≈ ' + (Number(n) / Number(d)).toExponential(5);
  const fraction = (value % places).toString().padStart(12, '0').replace(/0+$/, '');
  return (exact ? ' = ' : ' ≈ ') + sign + (value / places).toString() + (fraction ? '.' + fraction : '');
}

function calculation(text: string): Answer | undefined {
  const expr = text.replace(/^(?:calculate|what is|what's|work out|solve)\s+/, '').replace(/[?=.!]+$/, '').trim();
  const ratio = /^(?:the |simplify )?ratio(?: of)? (\d{1,8})\s*(?:to|:)\s*(\d{1,8})$/.exec(expr);
  if (ratio) {
    const a = Number(ratio[1]), b = Number(ratio[2]);
    const link = trainer('graph-table', 'Graph Table');
    if (a === 0 && b === 0) return answer('A ratio of zero to zero is undefined.', link);
    let x = a, y = b;
    while (y) [x, y] = [y, x % y];
    return answer('Divide both quantities by ' + x + ' to get ' + a / x + ' to ' + b / x + '.', link);
  }
  const match = /^(-?\d{1,8}(?:\.\d{1,6})?)\s*(% *of|percent of|[+\-×x*/÷])\s*(-?\d{1,8}(?:\.\d{1,6})?)$/.exec(expr);
  if (!match) return;
  const [, left, operator, right] = match;
  const a = scaled(left), b = scaled(right);
  const link = trainer('arithmetic', 'Arithmetic');
  if ((operator === '/' || operator === '÷') && b === 0n) return answer('Division by zero is undefined. Check the denominator and try again.', link);
  const percent = operator.startsWith('%') || operator === 'percent of';
  const result = percent ? decimal(a * b, 100n * scale * scale)
    : operator === '+' ? decimal(a + b, scale) : operator === '-' ? decimal(a - b, scale)
    : operator === '/' || operator === '÷' ? decimal(a, b) : decimal(a * b, scale * scale);
  const working = percent ? left + '% of ' + right + ' = (' + left + ' ÷ 100) × ' + right : left + ' ' + operator + ' ' + right;
  return answer(working + result, link);
}

// A local lookup only. Inputs are never used as URLs or executed as expressions.
export function studyReply(message: string, previous = ''): Answer {
  const clean = (s: string) => s.slice(0, 2000).normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
  const input = clean(message);
  const calculated = calculation(input);
  if (calculated) return calculated;
  const example = /\b(example|illustrate|show me|explain further)\b/.test(input);
  const text = input.replace(/[-–]/g, ' ');
  const single = /\bsub ?tests?\b/.test(text);
  const mock = single || /\b(mocks?|rehearsals?|exams?|examinations?)\b/.test(text);
  const review = /\b(review\w*|retries|retry\w*|miss\w*|wrong|mistakes?|results?|history|incorrect|scores?)\b/.test(text);
  if (/\b(leaderboard|percentile|rank\w*|scaled score)\b/.test(text)) return answer('Practice results here come from this browser. A local score or training level cannot establish an official percentile or ANZ ranking.', allTrainers, history);
  if (mock && review) {
    if (single) return answer('Open a completed subtest rehearsal and choose Review. Review opens your saved answers. Retry creates a new set of questions you missed.', subtestHistory, subtest);
    return answer('Open Full Mock history and choose Review on the completed paper. To practise misses, open Full Mocks, choose Review on the rehearsal, then Retry and a section. The original score stays saved.', fullHistory, full);
  }
  if (/\b(bookmark\w*|notes?|library)\b/.test(text)) return answer('In a completed question review, save a bookmark or a note. Open My Library to return to the question later in this browser.', { label: 'Bookmarks', to: '/library/bookmarks' }, { label: 'Notes', to: '/library/notes' });
  if (/\b(resume|unfinished|in progress|continue|paused?)\b/.test(text)) return answer('For an unfinished set, open History and choose Continue. For a paused trainer, open the same trainer and choose Resume in this browser.', single ? subtestHistory : mock ? fullHistory : history, allTrainers);
  if (/\b(errors?|mistakes?) log\b/.test(text)) return answer('Open the Error Log to inspect mistakes recorded during review.', { label: 'Error Log', to: '/ucat/analytics/error-log' });
  if (/\b(trainer\w*|rounds?)\b/.test(text) && review) return answer('Open the trainer you used and choose Progress. Select a point on the graph or a saved attempt to see that round. Use the arrow keys to move between points.', allTrainers);
  if (review) return answer('Choose a completed set in History, open Review and select a question number to inspect it. To repeat missed questions, choose Retry incorrect while configuring Practice.', history, practice);
  if (mock) return answer('Choose a subtest for a focused rehearsal or a full mock for all four sections. In a full rehearsal, ending a section locks its answers. Use the rehearsal guide before starting.', subtest, full);
  if (/\b(level\w*|difficulty|time allowance)\b/.test(text)) return answer('Open a trainer and choose Level and timing. You can set the level yourself or use automatic progression. With automatic progression, reach at least 80% within the target time to advance.', allTrainers);
  const prior = example ? clean(previous).replace(/[-–]/g, ' ') : '';
  const drill = drills.find(([pattern]) => pattern.test(text))
    ?? drills.find(([pattern]) => pattern.test(prior));
  if (drill) return answer(example ? drill[4] : drill[3], trainer(drill[1], drill[2]));
  if (/\bratios?\b/.test(text)) return answer('Convert both amounts to the same unit, then divide both by their greatest common factor. For example, 12 to 18 simplifies to 2 to 3. Try “ratio of 12 to 18”.', trainer('graph-table', 'Graph Table'));
  if (/\bpercent\w*\b/.test(text) || text.includes('%')) return answer('To find a percentage change, divide the difference by the starting value and multiply by 100. A rise from 60 to 75 is 15 ÷ 60 × 100 = 25%. You can also enter a calculation such as 15% of 240.', trainer('graph-table', 'Graph Table'));
  if (/\b(vr|verbal reasoning|comprehension|true or false|tfct)\b/.test(text)) return answer('Read the claim carefully, locate the relevant sentence, then check the exact wording. If the passage supports neither the claim nor its opposite, choose Can’t Tell when that option is available.', trainer('inference', 'Inference'), trainer('keyword-scanning', 'Keyword Scanning'), practice);
  if (/\b(dm|decision making|logic)\b/.test(text)) return answer('Write each rule separately. Test whether the proposed conclusion must hold for every allowed arrangement. For overlapping groups, fill the shared region first.', trainer('syllogisms', 'Syllogisms'), trainer('venn-diagram', 'Venn Diagram'), practice);
  if (/\b(qr|quantitative reasoning|maths?)\b/.test(text)) return answer('Write down the units and estimate the answer before calculating. For each missed item, identify whether the error was in reading the data, choosing the operation or entering the numbers.', trainer('graph-table', 'Graph Table'), trainer('arithmetic', 'Arithmetic'), practice);
  if (/\b(sjt|situational judgement)\b/.test(text)) return answer('First check whether the question asks about importance or appropriateness. Judge each proposed action separately using the details given in the scenario.', practice);
  if (/\b(practi[cs]\w*|start|timed|untimed|timing|qbank|plan|schedule)\b/.test(text)) return answer('Select a subtest and a category in Practice. Try a short untimed set, review the missed questions, then repeat the same skill under a timer. Use History to compare attempts.', practice, history);
  return answer('I can explain a UCAT skill, calculate a simple expression or help you find a saved attempt. Try “Give me a Venn diagram example” or “How do I review a mock?”', allTrainers, practice);
}
