import { Chess } from 'chess.js';
import type { Color } from 'chess.js';
import type { Puzzle } from './types';
import type { BoardMove } from '../components/Board';

export const uciOf = (m: BoardMove) => m.from + m.to + (m.promotion ?? '');
export const parseUci = (u: string): BoardMove => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

export function applyUci(chess: Chess, u: string) {
  return chess.move(parseUci(u));
}

/** Position after the opponent's setup move. */
export function startPosition(p: Puzzle): { fen: string; lastMove: { from: string; to: string } } {
  const c = new Chess(p.fen);
  const m = applyUci(c, p.moves[0]);
  return { fen: c.fen(), lastMove: { from: m.from, to: m.to } };
}

export function playerColor(p: Puzzle): Color {
  return new Chess(p.fen).turn() === 'w' ? 'b' : 'w';
}

/**
 * Is the player's move acceptable as the solution move at solution index `idx`?
 * Accepts the stored move, or any alternative move that delivers checkmate
 * (only if legal).
 */
export function judgeMove(fen: string, expected: string, played: BoardMove): { legal: boolean; correct: boolean; fenAfter: string; san: string } {
  const c = new Chess(fen);
  let mv;
  try {
    mv = c.move({ from: played.from, to: played.to, promotion: played.promotion });
  } catch {
    return { legal: false, correct: false, fenAfter: fen, san: '' };
  }
  const u = uciOf(played);
  const same = u === expected || (!played.promotion && expected === u + 'q' && mv.promotion === 'q');
  const correct = same || c.isCheckmate();
  return { legal: true, correct, fenAfter: c.fen(), san: mv.san };
}

/** SAN list of the solution line (player moves only indices odd). */
export function solutionSans(p: Puzzle): { san: string; fen: string; from: string; to: string; player: boolean }[] {
  const c = new Chess(p.fen);
  const out = [];
  for (let i = 0; i < p.moves.length; i++) {
    const m = applyUci(c, p.moves[i]);
    out.push({ san: m.san, fen: c.fen(), from: m.from, to: m.to, player: i % 2 === 1 });
  }
  return out;
}

export function moveToSan(fen: string, u: string): string {
  try {
    return new Chess(fen).move(parseUci(u)).san;
  } catch {
    return u;
  }
}
