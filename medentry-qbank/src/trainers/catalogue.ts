import type { TrainerId, ScoringProps } from './model.js';
import { scoreDecision } from './decision.js';
import { readingDurationMs, scoreVerbal } from './verbal.js';
import { graphCount, scoreQuantitative } from './quantitative.js';
import type { Round, TrainerStore } from './progress.js';

export const catalogue: Record<TrainerId, [string, number, string, string]> = {
  inference: ['Inference', 270,
    'Select two sentences that support each conclusion. Select a sentence again to remove it. Move through the three questions, then submit to see the evidence.',
    'Find the conclusion first. One sentence often gives a cause and the other shows its effect. Check that both are necessary.'],
  'keyword-scanning': ['Keyword Scanning', 30,
    'Find every occurrence of the listed words or phrases, including plurals. Select a word again to undo. A wrong selection costs one match.',
    'Start with distinctive names and numbers. Check both ends of a phrase, then scan the rest of the paragraph for another occurrence.'],
  'speed-reading': ['Speed Reading', 60,
    'Read each clear group of words as it moves through the passage. When the passage clears, answer four questions. The timer counts up during the questions.',
    'Keep your gaze near the centre of each group. Follow changes of topic and remember what the author says about each one.'],
  syllogisms: ['Syllogisms', 120,
    'Decide if each statement must follow from the premises. Every named group contains at least one member. Some means at least one. Choose No if a statement is merely possible.',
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
  return Math.round(catalogue[id][1] * pace * factor) * 1000;
}

export function startRound(id: TrainerId, store: TrainerStore, seed: number, started: number): Round {
  const { level, pace } = store;
  const base = targetMs(id, level, pace);
  const limitMs = id === 'speed-reading' ? base + readingDurationMs(seed, level)
    : id === 'graph-table' ? base * 2 * graphCount(level) : base;
  return { id, seed, started, level, pace, limitMs, elapsedMs: 0, data: {} };
}

export function scoreRound(round: ScoringProps) {
  switch (round.id) {
    case 'inference': case 'speed-reading': case 'keyword-scanning': return scoreVerbal(round);
    case 'venn-diagram': case 'syllogisms': return scoreDecision(round);
    default: return scoreQuantitative(round);
  }
}

export function timerValue(round: Round) {
  const { id, limitMs, elapsedMs, data } = round;
  if (id === 'speed-reading') return { label: 'Time', value: elapsedMs - (limitMs - targetMs(id, round.level, round.pace)), up: true };
  if (id === 'graph-table') {
    const time = data.locked === '1' && Number.isFinite(Number(data.stepEnd)) ? Number(data.stepEnd) : elapsedMs;
    const diff = Math.max(0, time - (Number(data.stepStart) || 0));
    return { label: 'Time', value: Math.max(0, targetMs(id, round.level, round.pace) - diff), up: false };
  }
  const overtime = elapsedMs > limitMs;
  return { label: overtime ? 'Additional Time' : 'Time', value: Math.abs(elapsedMs - limitMs), up: overtime };
}
