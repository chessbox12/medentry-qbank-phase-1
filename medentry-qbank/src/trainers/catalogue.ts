import type { TrainerId, ScoringProps } from './model.js';
import { scoreDecision } from './decision.js';
import { nextReport, readingDurationMs, scoreVerbal } from './verbal.js';
import { graphCount, keypadProgress, keypadSequence, scoreQuantitative } from './quantitative.js';
import type { Round, TrainerStore } from './progress.js';

export const catalogue: Record<TrainerId, [string, number, string, string]> = {
  inference: ['Inference', 270,
    'Choose the requested number of sentences in each passage. For one sentence, tap another to change your choice. For two, tap a selection again to remove it. You can move on with an incomplete answer. Only a complete, correct answer earns a mark.',
    'Read the question first. Look for a detail that would be hard to explain unless the conclusion were true. For example, a queue outside a sold-out theatre suggests demand exceeded capacity. When you need two sentences, try pairing a general rule with a specific case. Check whether removing either sentence breaks the argument.'],
  'keyword-scanning': ['Keyword Scanning', 30,
    'Find every occurrence of the listed words or phrases, including plurals. Select a word again to undo. A wrong selection costs one match.',
    'Start with distinctive names and numbers. Check both ends of a phrase, then scan the rest of the paragraph for another occurrence.'],
  'speed-reading': ['Speed Reading', 60,
    'Read each clear group of words as it moves through the passage. When the passage clears, answer four questions. The timer counts up during the questions.',
    'Keep your gaze near the centre of each group. Follow changes of topic and remember what the author says about each one.'],
  syllogisms: ['Syllogisms', 120,
    'Choose Yes only if the statement must follow. Each named group has at least one member. “Some” means more than one but fewer than all. “Only A are B” means every B belongs to A. Choose No if the statement is merely possible.',
    'Try drawing a counterexample. If all desks are flags, a flag could still be outside the group of desks. Ignore what the words mean in everyday life.'],
  'venn-diagram': ['Venn Diagram', 90,
    'Use the shape key to identify each set. Add the numbers in the requested sections. “Or” includes the overlap. Pick one answer and continue to see the worked solutions at the end.',
    'Trace each shape before adding. For “A and B”, include the part shared with C too, unless the question says otherwise.'],
  arithmetic: ['Arithmetic', 50,
    'Solve ten calculations mentally. Type your answer to advance automatically. Correct a mistyped digit or skip to move on. A skipped question earns no mark.',
    'Round an awkward number, then compensate. To add 39, add 40 and subtract 1. Use the same idea in reverse for subtraction.'],
  'graph-table': ['Graph Table', 30,
    'Select the required cells or bars. Click again to deselect. Check your selection, then calculate the answer and choose an option. Each step has its own time target.',
    'Start with the units and the heading. For a percentage change, divide the difference by the starting value.'],
  'numeric-keypad': ['Numeric Keypad', 17,
    'Enter the displayed sequence using the calculator or your keyboard. Press Enter for equals. Follow the highlighted key and submit when finished. Each incorrect key affects accuracy.',
    'Rest your middle finger on the raised mark on 5. Use the keypad for the operators too. Aim for accurate sequences before increasing speed.'],
};

export function targetMs(id: TrainerId, level: number, pace: number) {
  const factor = ['graph-table', 'numeric-keypad', 'keyword-scanning'].includes(id) ? 1 - (level - 1) * 0.04 : 1;
  // Scale the whole seconds shown under Standard. An odd number of seconds
  // with 50% extra gets the remaining half-second rounded up.
  const standardSeconds = Math.round(catalogue[id][1] * factor);
  return Math.ceil(standardSeconds * pace) * 1000;
}

export function startRound(id: TrainerId, store: TrainerStore, seed: number, started: number): Round {
  const { level, pace } = store;
  const base = targetMs(id, level, pace);
  const reportId = id === 'speed-reading' || id === 'keyword-scanning' ? nextReport(seed, store.history, store.draft) : undefined;
  const limitMs = id === 'speed-reading' ? base + readingDurationMs(seed, level, reportId)
    : id === 'graph-table' ? base * 2 * graphCount(level) : base;
  const round: Round = { id, seed, started, level, pace, limitMs, elapsedMs: 0, data: {} };
  if (reportId) round.reportId = reportId;
  if (id === 'inference') round.inferenceVersion = 3;
  if (id === 'syllogisms') round.syllogismVersion = 3;
  return round;
}

export function scoreRound(round: ScoringProps) {
  switch (round.id) {
    case 'inference': case 'speed-reading': case 'keyword-scanning': return scoreVerbal(round);
    case 'venn-diagram': case 'syllogisms': return scoreDecision(round);
    default: return scoreQuantitative(round);
  }
}

// Recompute from the same sequence after a reload. A separate persisted
// completion flag could leave an unfinished keypad exercise untimed.
export function clockStopped(round: Round) {
  if (round.id === 'graph-table') return round.data.locked === '1';
  if (round.id !== 'numeric-keypad') return false;
  const sequence = keypadSequence(round.seed, round.level);
  return keypadProgress(sequence, round.data).position === sequence.length;
}

export function responseTimeMs(round: Round) {
  if (round.id !== 'speed-reading') return round.elapsedMs;
  const reading = round.limitMs - targetMs(round.id, round.level, round.pace);
  return Math.max(0, round.elapsedMs - Math.max(0, reading));
}

export function timerValue(round: Round) {
  const { id, limitMs, elapsedMs, data } = round;
  if (id === 'speed-reading') return { label: 'Time', value: responseTimeMs(round), up: true };
  let remaining = limitMs - elapsedMs;
  if (id === 'graph-table') {
    const time = data.locked === '1' && Number.isFinite(Number(data.stepEnd)) ? Number(data.stepEnd) : elapsedMs;
    const diff = Math.max(0, time - (Number(data.stepStart) || 0));
    // Keep the step timer aligned with the saved scoring deadline on resume.
    remaining = limitMs / (2 * graphCount(round.level)) - diff;
  }
  const overtime = remaining < 0;
  return { label: overtime ? 'Additional Time' : 'Time', value: Math.abs(remaining), up: overtime };
}
