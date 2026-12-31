import { initial, keys, press, type Key } from './calculator.js';
import type { Answers, Score, ScoringProps } from './model.js';

// Each round is reconstructed from its seed on reload and in the answer review.
function generator(seed: number) {
  let state = seed;
  return (min: number, max: number) => {
    state = (state + 0x9e3779b9) | 0;
    let value = Math.imul(state ^ state >>> 16, 0x21f0aaad);
    value = Math.imul(value ^ value >>> 15, 0x735a2d97);
    return min + Math.floor(((value ^ value >>> 15) >>> 0) / 4294967296 * (max - min + 1));
  };
}

export function equations(seed: number, level: number) {
  const int = generator(seed);
  const questions: { formula: string; answer: number }[] = [];
  const ceiling = 12 + 8 * level;
  // Vary the order while including each operation available at the level.
  const operators = level < 3 ? ['+', '−'] : level < 5 ? ['+', '−', '×'] : ['+', '−', '×', '÷'];
  const start = int(0, operators.length - 1);
  while (questions.length < 10) {
    const op = operators[(start + questions.length) % operators.length];
    const a = int(2, ceiling);
    const b = int(2, level < 2 ? 9 : ceiling);
    const factor = int(2, level + 3);
    const multiplier = int(2, 4 + 2 * level);
    // Construct the dividend from a known quotient. All answers are whole,
    // non-negative numbers and subtraction never requires a sign on mobile.
    const [left, right, answer] = op === '÷' ? [factor * multiplier, factor, multiplier]
      : op === '×' ? [multiplier, factor, factor * multiplier]
      : op === '−' ? [Math.max(a, b), Math.min(a, b), Math.abs(a - b)]
      : [a, b, a + b];
    const formula = `${left} ${op} ${right}`;
    if (!questions.some(q => q.formula === formula)) questions.push({ formula, answer });
  }
  return questions;
}

export function keypadSequence(seed: number, level: number) {
  const int = generator(seed);
  const operators = level < 3 ? ['+', '-'] : level < 5 ? ['+', '-', '×'] : ['+', '-', '×', '÷'];
  const start = int(0, operators.length - 1);
  const terms = 4 + Math.floor((level - 1) / 2);
  let sequence = '';
  for (let index = 0; index < terms; index++) {
    if (index) sequence += operators[(index + start) % operators.length];
    const length = 2 + index % 2 + Math.floor((level - 1) / 3);
    sequence += int(10 ** (length - 1), 10 ** length - 1);
    if (level >= 4 && index % 3 === 1) sequence += '.' + int(0, 9);
  }
  return sequence + '=';
}

export function keypadProgress(target: string, data: Answers) {
  let position = 0;
  let errors = 0;
  let calculator = initial;
  const misses = new Set<number>();
  const presses = data.keys ? data.keys.split(',') : [];
  for (const code of presses) {
    const key = code as Key;
    // The keypad stops accepting input at completion. Dropping extra or
    // unknown tokens could turn a damaged save into a perfect attempt.
    if (position === target.length || (key !== 'CLEAR_ENTRY' && !keys.some(k => k === key))) {
      return { valid: false, position: 0, errors: 0, calculator: initial, misses: new Set<number>(), accuracy: 0 };
    }
    if (key === target[position]) {
      calculator = press(calculator, key);
      position++;
    } else {
      misses.add(position);
      errors++;
    }
  }
  const accuracy = position ? Math.round(100 * position / (position + errors)) : 0;
  return { valid: true, position, errors, calculator, misses, accuracy };
}

const contexts = [
  ['tickets sold', 'Cinema', 'Apollo', 'Grand', 'Lyric', 'Regal', 'Vista'],
  ['bikes hired', 'Station', 'Market', 'Pier', 'Quay', 'Bridge', 'Park'],
  ['books borrowed', 'Library', 'Bayside', 'Central', 'Hills', 'Valley', 'West'],
  ['meals served', 'Café', 'Amber', 'Birch', 'Cedar', 'Maple', 'Oak'],
  ['parcels delivered', 'Depot', 'Airport', 'East', 'Harbour', 'North', 'South'],
];
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface DataQuestion {
  prompt: string;
  cells: number[];
  answer: string;
  options: string[];
  working: string;
}

export function graphCount(level: number) {
  return level < 4 ? 2 : level < 7 ? 3 : 4;
}

function ratio(a: number, b: number): string {
  let x = a;
  let y = b;
  while (y) [x, y] = [y, x % y];
  return `${a / x}:${b / x}`;
}

export function graphRound(seed: number, level: number) {
  const int = generator(seed);
  const [metric, category, ...rows] = contexts[int(0, contexts.length - 1)];
  const chart = int(0, 1) === 1;
  const width = chart ? 2 : 6;
  const month = int(0, months.length - width);
  const columns = months.slice(month, month + width);
  const values = Array.from({ length: rows.length * width }, () => int(10, 24 + level * 12) * (level > 4 ? 5 : 1));
  const first = int(0, rows.length - 1);
  const second = (first + int(1, rows.length - 1)) % rows.length;
  const col = int(0, width - 1);
  const other = (col + int(1, width - 1)) % width;
  const left = first * width + col;
  const right = second * width + col;
  const next = first * width + other;
  const a = values[left];
  const b = values[right];
  const c = values[next];
  const row = rows[first];
  const pair = `${row} and ${rows[second]}`;
  const period = `${columns[col]} and ${columns[other]}`;
  const last = second * width + other;
  const d = values[last];
  const mean = Math.round((a + b + c + d) / 4);
  const difference = Math.abs(a - c);
  const percent = Math.round(a * 100 / (a + c));
  const source = [
    {
      prompt: `What was the total number of ${metric} at ${pair} in ${columns[col]}?`,
      cells: [left, right], answer: String(a + b), working: `${a} + ${b} = ${a + b}`,
      alternatives: [a + c, a + d, c + d, b + c, b + d, Math.abs(a - b)].map(String),
    },
    {
      prompt: `What was the absolute difference in the number of ${metric} at ${row} between ${period}?`,
      cells: [left, next], answer: String(difference),
      working: `${Math.max(a, c)} − ${Math.min(a, c)} = ${difference}`,
      alternatives: [a + c, Math.abs(a - b), Math.abs(c - d), Math.abs(b - d)].map(String),
    },
    {
      prompt: `What was the ratio of ${metric} at ${row} to those at ${rows[second]} in ${columns[other]}?`,
      cells: [next, last], answer: ratio(c, d), working: `${c}:${d} = ${ratio(c, d)} in simplest form`,
      alternatives: [ratio(d, c), ratio(a, b), ratio(a, c), ratio(d, b), ratio(c, b),
        ...Array.from({ length: 5 }, (_, i) => ratio(c + i + 1, d))],
    },
    {
      prompt: `Across ${pair} in ${period}, what was the mean number of ${metric} per site per month? Round to the nearest whole number.`,
      cells: [left, right, next, last], answer: String(mean),
      working: `(${a} + ${b} + ${c} + ${d}) ÷ 4 ≈ ${mean}`,
      alternatives: [a + b, a + c, c + d, b + d].map(n => String(Math.round(n / 2))),
    },
    {
      prompt: `Of the ${metric} at ${row} during ${period} combined, what percentage were in ${columns[col]}? Round to the nearest whole percent.`,
      cells: [left, next], answer: percent + '%', working: `${a} ÷ (${a} + ${c}) × 100 ≈ ${percent}%`,
      alternatives: [100 - percent, Math.round(a * 100 / (a + b)), Math.round(b * 100 / (b + d))].map(p => p + '%'),
    },
  ];
  function shuffle<T>(items: T[]) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = int(0, i);
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
  const available = level < 4 ? 3 : level < 7 ? 4 : 5;
  const questions: DataQuestion[] = shuffle(source.slice(0, available)).slice(0, graphCount(level)).map(({ alternatives, ...q }) => {
    // Different locations can have identical values. Supply nearby fallback
    // choices so the five displayed answers remain distinct even on ties.
    const options = new Set([q.answer, ...alternatives]);
    const percentage = q.answer.endsWith('%');
    const value = parseInt(q.answer, 10);
    for (let delta = 1; options.size < 5; delta++) {
      options.add(String(percentage && value > 50 ? value - delta : value + delta) + (percentage ? '%' : ''));
    }
    return { ...q, options: shuffle([...options].slice(0, 5)) };
  });
  const caption = `The ${chart ? 'graph' : 'table'} shows the number of ${metric} each month at five locations.`;
  return { chart, caption, category, rows, columns, values, questions };
}

export function selectedCells(data: Answers, index: number, count = 30) {
  const chosen = data['cells' + index];
  // Number('') and Number(' ') are both zero. A broken list must never
  // create a selection in the top left corner or an invisible extra cell.
  if (!chosen || chosen.length > count * 3 || !/^(?:0|[1-9]\d?)(?:,(?:0|[1-9]\d?))*$/.test(chosen)) return [];
  const cells = chosen.split(',').map(Number);
  return cells.every(cell => cell < count) && new Set(cells).size === cells.length ? cells : [];
}

export function matchesCells(question: DataQuestion, cells: number[]) {
  return question.cells.length === cells.length && question.cells.every(cell => cells.includes(cell));
}

// Reconstruct the current step from this exact grid before resuming the
// clock. Keep previous questions and elapsed time when a selection is damaged.
export function restoreGraphStep<T extends ScoringProps>(round: T): T {
  if (round.id !== 'graph-table') return round;
  const { data } = round;
  const { questions, values } = graphRound(round.seed, round.level);
  const index = Number(data.index ?? 0);
  const question = questions[index];
  const cells = selectedCells(data, index, values.length);
  const calculation = question && data.step === '2' && matchesCells(question, cells);
  const checked = data['checked' + index] === '1';
  const answer = data['answer' + index];
  const locked = data.locked === '1';
  if (question && (!data['cells' + index] || cells.length)
    && (data.step !== '2' || calculation) && checked === locked
    && (!locked || (calculation && answer)) && (!answer || (calculation && question.options.includes(answer)))) return round;
  const current = question ? index : 0;
  return { ...round, data: {
    ...data, index: String(current), step: '1', locked: '', stepEnd: '',
    ['cells' + current]: '', ['checked' + current]: '', ['answer' + current]: '',
    error: 'This selection could not be restored. Select the relevant data again.',
  } };
}

export function correctNumber(answer: number, entry?: string) {
  return entry !== undefined && /^\d+$/.test(entry) && Number(entry) === answer;
}

export function graphCorrect(question: DataQuestion, data: Answers, index: number) {
  return data['checked' + index] === '1'
    && matchesCells(question, selectedCells(data, index)) && data['answer' + index] === question.answer;
}

export function scoreQuantitative({ id, level, seed, data }: ScoringProps): Score {
  if (id === 'numeric-keypad') {
    const target = keypadSequence(seed, level);
    const { position, errors, accuracy } = keypadProgress(target, data);
    return {
      correct: position, total: target.length + errors,
      explanation: `${position} of ${target.length} keys entered with ${accuracy}% typing accuracy. Each wrong key adds one attempt to the score, including any corrections.`,
    };
  }
  if (id === 'arithmetic') {
    const items = equations(seed, level);
    const correct = items.filter((item, index) => correctNumber(item.answer, data['answer' + index])).length;
    return { correct, total: items.length, explanation: `${correct} of ${items.length} equations solved.` };
  }
  const { questions } = graphRound(seed, level);
  const correct = questions.filter((q, i) => graphCorrect(q, data, i)).length;
  return { correct, total: questions.length, explanation: `${correct} of ${questions.length} questions answered with the correct data and calculation.` };
}
