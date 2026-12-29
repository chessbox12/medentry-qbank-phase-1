import type { ResponseValue, Score, Section } from '../src/types.js';
import { questionById, responseScore } from './question-source.js';

export function scoreAttempt(idsBySection: Record<Section, string[]>, responses: Record<string, ResponseValue>): Score {
  const score: Score = { earned: 0, possible: 0, unanswered: 0, correct: 0, partial: 0, incorrect: 0, bySection: {} };
  for (const section of Object.keys(idsBySection) as Section[]) {
    const ids = idsBySection[section] || [];
    if (!ids.length) continue;
    let sectionEarned = 0;
    for (const id of ids) {
      const question = questionById(id);
      if (!question) continue;
      const result = responseScore(question.correct, responses[id]);
      score.earned += result.earned;
      score.possible += result.possible;
      sectionEarned += result.earned;
      score[result.state] += 1;
    }
    score.bySection[section] = { earned: sectionEarned, possible: ids.length };
  }
  score.earned = Number(score.earned.toFixed(2));
  return score;
}
