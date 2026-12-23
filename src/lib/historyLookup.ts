import { Chess } from 'chess.js';
import type { Puzzle } from './types';
import type { ExamRecord, MissedDetail } from './storage';
import { applyUci } from './puzzleEngine';

export interface MissedReviewItem {
  puzzle: Puzzle;
  wrongMove?: { from: string; to: string; promotion?: string };
  wrongFen?: string;
}

export interface ReviewPositionState {
  fen: string;
  last: { from: string; to: string };
}

export interface ReviewTabsData {
  positions: ReviewPositionState[];
  missedPly: number;
  positionFen: string;
  solutionMove: { from: string; to: string };
  solutionFen: string;
  mistakeFen?: string;
}

/**
 * Resolves a saved exam's missed puzzles by ID against the active bank first,
 * falling back to retired puzzles (history-only lookup) so pre-update exams
 * keep their exact original position and solution.
 */
export function resolveMissedFromRecord(
  record: ExamRecord,
  activePuzzles: Puzzle[],
  retiredPuzzles: Puzzle[] = [],
): MissedReviewItem[] {
  const byId = new Map<string, Puzzle>();
  for (const p of retiredPuzzles) byId.set(p.id, p);
  for (const p of activePuzzles) byId.set(p.id, p);

  const details: MissedDetail[] =
    record.missedDetails ?? (record.missed ?? []).map((puzzleId) => ({ puzzleId }));
  const missed: MissedReviewItem[] = [];
  for (const d of details) {
    const puzzle = byId.get(d.puzzleId);
    if (puzzle) missed.push({ puzzle, wrongMove: d.wrongMove, wrongFen: d.wrongFen });
  }
  return missed;
}

/**
 * Computes the Position, Solution, and Your Move board states for a review item.
 * Shared by ReviewBoard and the history-compatibility regression test.
 */
export function computeReviewTabs(
  puzzle: Puzzle,
  wrongMove?: { from: string; to: string; promotion?: string },
  wrongFen?: string,
): ReviewTabsData {
  const c = new Chess(puzzle.fen);
  const setup = applyUci(c, puzzle.moves[0]);
  const positions: ReviewPositionState[] = [{ fen: c.fen(), last: { from: setup.from, to: setup.to } }];
  for (let i = 1; i < puzzle.moves.length; i++) {
    const m = applyUci(c, puzzle.moves[i]);
    positions.push({ fen: c.fen(), last: { from: m.from, to: m.to } });
  }

  let missedPly = 0;
  if (wrongFen) {
    const key = (f: string) => f.split(' ').slice(0, 4).join(' ');
    const k = positions.findIndex((p) => key(p.fen) === key(wrongFen));
    missedPly = k >= 0 && k < positions.length - 1 ? k : 0;
  }

  const sol = positions[missedPly + 1];
  let mistakeFen: string | undefined;
  if (wrongMove && wrongFen) {
    // Guard against corrupted localStorage records: never throw from review.
    try {
      const mc = new Chess(wrongFen);
      applyUci(mc, wrongMove.from + wrongMove.to + (wrongMove.promotion ?? ''));
      mistakeFen = mc.fen();
    } catch {
      mistakeFen = undefined;
    }
  }

  return {
    positions,
    missedPly,
    positionFen: positions[missedPly].fen,
    solutionMove: sol.last,
    solutionFen: sol.fen,
    mistakeFen,
  };
}
