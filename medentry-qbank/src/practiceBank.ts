import { legacyQuestions, questions } from '../server/fixtures.js';
import { readingRound } from './trainers/verbal.js';
import { graphRound } from './trainers/quantitative.js';
import { syllogism } from './trainers/decision.js';
import { assumptions, earlierAssumptions, quantitativeTopics } from './practiceTopics.js';
import { judgementQuestions } from './practiceJudgement.js';
import type { ReviewQuestion, Section } from './types.js';

// Original exercises only. Keep every version's IDs, seeds and answer order
// stable so a browser can resume a set after a deployment.
function options(labels: string[], answer: string) {
  const options = labels.map((text, index) => ({ id: 'ABCDE'[index], text }));
  return { options, correct: options.find(o => o.text === answer)!.id };
}

function comprehension(seed: number): ReviewQuestion[] {
  const { paragraphs, questions } = readingRound(seed);
  const groupId = 'reading-v1-' + seed;
  return questions.map((q, index) => ({
    section: 'VR', id: groupId + '-' + index, groupId, category: 'Reading Comprehension',
    stimulus: paragraphs.join('\n\n'), renderer: 'single', prompt: q.prompt, ...options(q.choices, q.answer),
    explanation: 'The answer is “' + q.answer + '”. Paragraph ' + (q.evidence + 1) + ' gives the evidence.\n\n' + paragraphs[q.evidence],
  }));
}

type Verdict = 'True' | 'False' | "Can't Tell";
const statements: [string, [string, Verdict, string][]][] = [
  ['When the West Quay ferry stopped running on Sundays, the council offered free seats on a minibus to passengers with monthly ferry tickets. All other passengers could buy a seat for $4. The minibus ran hourly from the railway station to the quay, a journey of 18 minutes. On weekdays the usual ferry service continued.\n\nIn May the council announced that the trial would end in July. A survey of passengers on the first two Sundays found that nearly half would have walked had the bus been unavailable. No passengers who travelled later in the trial were surveyed.', [
    ['Every minibus passenger had to pay $4.', 'False', 'Monthly ticket holders were offered free seats.'],
    ['The weekday ferry timetable was changed for the trial.', 'False', 'The usual weekday service continued.'],
    ['Responses were gathered on two Sundays.', 'True', 'Only passengers on the first two Sundays were surveyed.'],
    ['More people travelled in June than in May.', "Can't Tell", 'The dates of the announcement and the trial give no monthly passenger totals.'],
  ]],
  ['At a textile archive, light-sensitive fabrics are exhibited for no more than six weeks in any calendar year. The remainder of the time they are stored in darkness. A red banner made in 1911 was displayed throughout February this year and again for the first seven days of March. It is the only light-sensitive item that has appeared in both exhibitions.\n\nVisitors can inspect detailed photographs of the fabrics at any time during opening hours. The photographs were taken before conservation work began, so several show damage that has since been repaired.', [
    ['The banner was exhibited for at least 35 days this year.', 'True', 'February has at least 28 days. Add the seven days in March.'],
    ['The photographs show the fabrics after conservation.', 'False', 'Photography preceded the conservation work.'],
    ['The banner was made for a parade.', "Can't Tell", 'Its date is given, but its purpose is not.'],
    ['Some damage shown in the photographs is no longer present.', 'True', 'The last sentence says several images show damage since repaired.'],
  ]],
  ['The organisers of a night race issue each entrant with a lamp. Entrants may bring their own lamps too, although only the issued lamp may be used on the final stretch. Last year the course began in the town square and ended at the observatory. Fog forced officials to shorten the route by three kilometres without moving either endpoint.\n\nThe organisers published finish times for 180 runners. Another 12 finished after the timing equipment had been packed away and were listed without a time. Four entrants withdrew before the start.', [
    ['Runners could use a personal lamp on the final stretch.', 'False', 'Only the issued lamp was permitted there.'],
    ['The shortened route ended at the observatory.', 'True', 'Neither endpoint moved.'],
    ['Every finisher received a published time.', 'False', 'Twelve finishers were listed without times.'],
    ['Fog caused four entrants to withdraw.', "Can't Tell", 'The passage explains the route change, but gives no reason for the withdrawals.'],
  ]],
  ['Each autumn, the orchard sells its apples in two grades. Fruit with surface blemishes is sent for pressing even when its flavour is excellent. Of the fruit harvested last year, three fifths was sold fresh and the rest was pressed. The orchard sold all its juice through a single cooperative, which also handled juice from neighbouring farms.\n\nThis year the manager plans to open a farm shop. If the shop opens before harvest, a portion of the juice will be kept for direct sale. The cooperative has already agreed to the change.', [
    ['The shop will open before harvest.', "Can't Tell", 'The plan is conditional and no opening date has been confirmed.'],
    ['Last year 40% of the harvested fruit was pressed.', 'True', 'Two fifths remained after three fifths was sold fresh.'],
    ['The cooperative sold juice exclusively from this orchard.', 'False', 'It also handled juice from nearby farms.'],
    ['Pressed apples have a poorer flavour than fresh apples.', "Can't Tell", 'Appearance affects grading. There is no overall taste comparison.'],
  ]],
  ['An exhibition of maps occupies two rooms above a bookshop. The first room contains original maps lent by four families. The second contains only modern reproductions. Each map is accompanied by a recording in which a resident describes a journey through the area shown. Three residents each contributed two recordings and all other contributors made one apiece.\n\nEntry was initially by appointment. From September onward, groups of fewer than six may enter without booking on Saturdays. The appointment rule still applies on every other opening day.', [
    ['There are original maps in both rooms.', 'False', 'Only reproductions are displayed in the second room.'],
    ['At least six recordings were made.', 'True', 'Three contributors made two recordings each.'],
    ['All four lending families live above the bookshop.', "Can't Tell", 'The exhibition is upstairs. The families’ addresses are not given.'],
    ['A group of five may visit without booking on a Saturday in October.', 'True', 'Five is fewer than six and October falls after the rule change.'],
  ]],
];

function trueFalse([stimulus, items]: typeof statements[number], n: number): ReviewQuestion[] {
  const groupId = 'evidence-v1-' + n;
  return items.map(([prompt, correct, explanation], i) => ({
    id: groupId + '-' + i, groupId, section: 'VR', category: 'T/F/CT', renderer: 'tfct',
    stimulus, prompt, correct, explanation, options: ['True', 'False', "Can't Tell"].map(text => ({ id: text, text })),
  }));
}

function quantities(seed: number): ReviewQuestion[] {
  const round = graphRound(1093 * seed, 7 + seed % 3);
  const { rows, columns, values } = round;
  const table = { caption: round.caption.replace('graph', 'table'), columns: [round.category, ...columns],
    rows: rows.map((name, i) => [name, ...values.slice(i * columns.length, (i + 1) * columns.length).map(String)]) };
  const groupId = 'data-v1-' + seed;
  return round.questions.map((q, i) => ({
    id: groupId + '-' + i, groupId, section: 'QR', renderer: 'table', table,
    category: q.answer.includes(':') ? 'Ratios' : q.answer.endsWith('%') ? 'Percentages' : 'Tables',
    prompt: q.prompt, ...options(q.options, q.answer), explanation: q.working,
  }));
}

function reasoning(n: number): ReviewQuestion[] {
  const { premises, questions } = syllogism(379 * n, 7 + n % 3, 2);
  const id = 'logic-v1-' + n;
  const deduction: ReviewQuestion = {
    section: 'DM', id, renderer: 'yesno', category: 'Syllogisms',
    stimulus: 'Every named group exists. “Some” means at least two but not all.\n\n' + premises,
    prompt: 'Does each conclusion necessarily follow from these statements?',
    statements: questions.map((q, i) => ({ id: 's' + i, text: q.text + '.' })),
    correct: Object.fromEntries(questions.map((q, i) => ['s' + i, q.answer])),
    statementExplanations: Object.fromEntries(questions.map((q, i) => ['s' + i, q.detail])),
    explanation: 'A conclusion follows only if it holds for every arrangement allowed by the premises.',
  };
  const choose = (correct: string, ...other: string[]) => {
    const labels = other.slice();
    labels.splice((n * 7 + Math.floor(n / 3) + correct.length + other[0].length) % 4, 0, correct);
    return options(labels, correct);
  };
  const red = n + 2, blue = n % 5 + 3, total = red + blue;
  const both = 2 * n + 1, a = both + 12 + n, b = both + 17, neither = n + 4;
  const union = a + b - both;
  const people = ['Ari', 'Bo', 'Cal', 'Dee', 'Eli', 'Fran', 'Gus', 'Hana', 'Ivy', 'Jay', 'Kim', 'Lou', 'Mo', 'Nia', 'Oli', 'Pia'];
  const [first, second, third, fourth] = people.slice(n - 1);
  const order = (...names: string[]) => names.join(', ');
  const yes = [n % 2 === 0, true, false, n % 2 !== 0, false];
  const smaller = Math.min(a, b);
  return [deduction, {
    id: id + '-prob', section: 'DM', category: 'Probability', renderer: 'single',
    prompt: 'A jar contains ' + red + ' red and ' + blue + ' blue counters. Two are drawn at random without replacement. What is the probability that both are red?',
    ...choose(red * (red - 1) + '/' + total * (total - 1), red * red + '/' + total ** 2, red + '/' + total, red * (red - 1) + '/' + total ** 2),
    explanation: 'Multiply the chance of a red counter on the first draw by the conditional chance on the second. ' + red + '/' + total + ' × ' + (red - 1) + '/' + (total - 1) + ' = ' + red * (red - 1) + '/' + total * (total - 1) + '.',
  }, {
    id: id + '-venn', section: 'DM', category: 'Venn Diagrams', renderer: 'single',
    prompt: 'Of ' + (union + neither) + ' students, ' + a + ' study art, ' + b + ' study biology and ' + neither + ' study neither. How many study both?',
    ...choose(String(both), String(both - 1), String(union), String(both + neither + 1)),
    explanation: 'The union has ' + union + ' students. Adding the two subject totals counts the overlap twice, so subtract the union. ' + a + ' + ' + b + ' − ' + union + ' = ' + both + '.',
  }, {
    id: id + '-order', section: 'DM', category: 'Logical Puzzles', renderer: 'single',
    prompt: first + ' presents before ' + second + '. ' + fourth + ' presents after ' + third + '. ' + second + ' presents after ' + third + '. Which order is possible?',
    ...choose(order(third, first, fourth, second), order(second, first, third, fourth), order(first, fourth, third, second), order(first, second, third, fourth)),
    explanation: 'Both ' + first + ' and ' + third + ' must precede ' + second + ', and ' + third + ' must precede ' + fourth + '. Only one sequence satisfies all three conditions.',
  }, {
    id: id + '-info', section: 'DM', category: 'Interpreting Information', renderer: 'yesno',
    stimulus: 'A centre issued ' + a + ' day passes and ' + b + ' evening passes. Exactly ' + both + ' people received one of each. Nobody received two of the same type.',
    prompt: 'Which conclusions follow from the register?',
    statements: ['More than ' + (union + (yes[0] ? -1 : 1)) + ' people received a pass.', 'Exactly ' + (a - both) + ' people received only a day pass.',
      'Fewer than ' + both + ' people received both types.', 'At least ' + (smaller + (yes[3] ? 0 : 1)) + ' passes of each type were issued.',
      'Exactly ' + (a + b) + ' different people received passes.'].map((text, i) => ({ id: 's' + i, text })),
    correct: Object.fromEntries(yes.map((v, i) => ['s' + i, v ? 'Yes' : 'No'])),
    explanation: 'The number of different recipients is ' + a + ' + ' + b + ' − ' + both + ' = ' + union + '. Subtract the overlap from each total to find those with only one type.',
  }];
}

const extra = [
  ...judgementQuestions,
  ...[1, 2, 4, 7, 9, 14].flatMap(comprehension),
  ...statements.flatMap(trueFalse),
  // Distribute new topics throughout All, keeping the original questions,
  // identifiers and four-question data sets intact.
  ...Array.from({ length: 17 }, (_, i) => [
    ...quantities(i + 1), ...(i % 2 ? quantitativeTopics[(i - 1) / 2] : []),
  ]).flat(),
  ...Array.from({ length: 13 }, (_, i) => [
    ...reasoning(i + 1), ...assumptions.slice(i, i + 1),
  ]).flat(),
];
const bank = new Map([...questions, ...extra].map(q => [q.id, q]));
const legacy = new Map([...legacyQuestions, ...earlierAssumptions].map(q => [q.id, q]));
export const activePracticeQuestion = (id: string) => bank.get(id);
export const practiceQuestion = (id: string) => activePracticeQuestion(id) ?? legacy.get(id);
// Keep the original five SJT items available to saved and rehearsal retries.
// New SJT sets draw exclusively from complete five-question scenarios.
export const retryableIds = (section: Section) => [...bank.values()].filter(q => q.section === section).map(q => q.id);
export const practiceIds = (section: Section) => section === 'SJT' ? judgementQuestions.map(q => q.id) : retryableIds(section);
