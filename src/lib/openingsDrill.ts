export type DrillResult = 'clean' | 'hint' | 'mistakes';

/** A drill line is mastered only with 0 mistakes and no hints. */
export function drillResult(mistakes: number, usedHint: boolean): DrillResult {
  if (mistakes > 0) return 'mistakes';
  return usedHint ? 'hint' : 'clean';
}

export function drillMarksCompleted(mistakes: number, usedHint: boolean): boolean {
  return drillResult(mistakes, usedHint) === 'clean';
}

export function drillResultKey(result: DrillResult): 'openings_doneClean' | 'openings_doneWithHint' | 'openings_doneWithMistakes' {
  if (result === 'clean') return 'openings_doneClean';
  if (result === 'hint') return 'openings_doneWithHint';
  return 'openings_doneWithMistakes';
}
