// Old drafts and reviews store the generator difficulty, which also controls
// their exact answers. Keep that data stable and translate at the UI boundary.
export const stages = [
  { name: 'Beginner', difficulty: 1 },
  { name: 'Novice', difficulty: 2 },
  { name: 'Graduate', difficulty: 3 },
  { name: 'Expert', difficulty: 5 },
  { name: 'Master', difficulty: 7 },
  { name: 'Grand Master', difficulty: 8 },
  { name: 'Legend', difficulty: 10 },
] as const;

export function displayLevel(difficulty: number) {
  return Math.max(1, stages.filter(stage => stage.difficulty <= difficulty).length);
}

export function advanceDifficulty(difficulty: number) {
  return stages[displayLevel(difficulty)]?.difficulty ?? stages[stages.length - 1].difficulty;
}
