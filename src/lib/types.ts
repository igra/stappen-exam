export type Step = 1 | 2 | 3 | 4 | 5;
export const STEPS: Step[] = [1, 2, 3, 4, 5];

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
  /** Sub-skill inside a topic (e.g. castling / enPassant / stalemate) used for guaranteed exam sub-quotas. */
  subtopic?: string;
  /** Optional localized objective prompt (e.g. castling, en passant, stalemate, save draw). */
  promptKey?: string;
}

export const TOPICS: Record<Step, string[]> = {
  1: ['mateIn1', 'backRankMate1', 'winningMaterial1', 'fork1', 'defenseMate1', 'specialRules'],
  2: ['fork', 'pin', 'discoveredAttack', 'mateIn2', 'intermezzo', 'eliminatingDefender', 'defenseMate2', 'rookMate'],
  3: ['discoveredAttack', 'mateIn2', 'skewer', 'trappedPiece', 'deflection', 'defenseTactics3', 'pawnEndgame3'],
  4: ['preparatoryMove', 'interference', 'clearance', 'attraction', 'blocking', 'seventhRankQvsP', 'defense4', 'pawnStrategy4'],
  5: ['prepTactics5', 'pawnBreakthrough5', 'rookEndgame5', 'rookVsPawn5', 'positional5', 'draws5', 'defense5'],
};
