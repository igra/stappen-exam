export type Step = 1 | 2 | 3 | 4;
export const STEPS: Step[] = [1, 2, 3, 4];

export interface Puzzle {
  id: string;
  step: Step;
  topic: string;
  /** Lichess FEN *before* the opponent's setup move (moves[0]). */
  fen: string;
  /** UCI moves: moves[0] = opponent setup, then player / opponent alternating. */
  moves: string[];
  rating: number;
  themes: string[];
}

export const TOPICS: Record<Step, string[]> = {
  1: ['mateIn1', 'hangingPiece', 'fork', 'backRankMate', 'oneMove'],
  2: ['fork', 'pin', 'discoveredAttack', 'mateIn2', 'capturingDefender', 'intermezzo'],
  3: ['skewer', 'discoveredAttack', 'deflection', 'trappedPiece', 'endgame', 'mateIn2'],
  4: ['interference', 'clearance', 'sacrifice', 'rookEndgame', 'mateIn3', 'defensiveMove'],
};
