import type { Puzzle, Step } from './types';
import { TOPICS } from './types';

export const EXAM_SIZE = 15;

/**
 * Explicit KNSB Stappenmethode skill-weight blueprint per 15-puzzle exam.
 * Each step sums to exactly 15 puzzles so every exam tests the core skills of that step.
 */
export const EXAM_BLUEPRINT: Record<Step, Record<string, number>> = {
  1: {
    mateIn1: 3,
    backRankMate1: 2,
    winningMaterial1: 3,
    fork1: 2,
    defenseMate1: 2,
    specialRules: 3,
  },
  2: {
    fork: 2,
    pin: 2,
    discoveredAttack: 2,
    mateIn2: 2,
    intermezzo: 1,
    eliminatingDefender: 2,
    defenseMate2: 2,
    rookMate: 2,
  },
  3: {
    discoveredAttack: 2,
    mateIn2: 2,
    skewer: 2,
    trappedPiece: 2,
    deflection: 2,
    defenseTactics3: 2,
    pawnEndgame3: 3,
  },
  4: {
    preparatoryMove: 3,
    interference: 2,
    clearance: 2,
    attraction: 2,
    blocking: 1,
    seventhRankQvsP: 2,
    defense4: 2,
    pawnStrategy4: 1,
  },
  5: {
    prepTactics5: 2,
    pawnBreakthrough5: 2,
    rookEndgame5: 3,
    rookVsPawn5: 2,
    positional5: 2,
    draws5: 2,
    defense5: 2,
  },
};

/**
 * Guaranteed sub-skill coverage inside a topic quota: each listed subtopic gets at least `min`
 * puzzles in every exam; remaining slots are filled from the whole topic pool.
 */
export const SUBTOPIC_QUOTAS: Record<string, Record<string, number>> = {
  specialRules: { castling: 1, enPassant: 1, stalemate: 1 },
  pawnEndgame3: { ruleOfSquare: 1, keySquares: 1 },
  seventhRankQvsP: { queenVsPawn: 1, seventhRank: 1 },
  prepTactics5: { prepDiscovered: 1, prepPin: 1 },
  pawnBreakthrough5: { breakthrough: 1, pawnRace: 1 },
  draws5: { wrongBishop: 1, stalemate: 0, insufficientMaterial: 0, perpetualCheck: 0 },
};

export function shuffle<T>(arr: T[], rnd: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Builds a 15-puzzle exam according to the step's KNSB skill-weight blueprint.
 * Recently seen puzzles are avoided when the topic pool allows it.
 */
export function buildExam(all: Puzzle[], step: Step, recent: string[], rnd: () => number = Math.random): Puzzle[] {
  const blueprint = EXAM_BLUEPRINT[step];
  const recentSet = new Set(recent);
  const chosen: Puzzle[] = [];

  for (const topic of TOPICS[step]) {
    const quota = blueprint[topic] ?? 0;
    if (quota <= 0) continue;
    const pool = all.filter((p) => p.step === step && p.topic === topic);
    const fresh = shuffle(pool.filter((p) => !recentSet.has(p.id)), rnd);
    const old = shuffle(pool.filter((p) => recentSet.has(p.id)), rnd);
    const ordered = [...fresh, ...old];
    const sub = SUBTOPIC_QUOTAS[topic];
    if (!sub) {
      chosen.push(...ordered.slice(0, quota));
      continue;
    }
    const picked: Puzzle[] = [];
    for (const [name, min] of Object.entries(sub)) {
      picked.push(...ordered.filter((p) => p.subtopic === name && !picked.includes(p)).slice(0, min));
    }
    for (const p of ordered) {
      if (picked.length >= quota) break;
      if (!picked.includes(p)) picked.push(p);
    }
    chosen.push(...shuffle(picked.slice(0, quota), rnd));
  }

  if (chosen.length < EXAM_SIZE) {
    const ids = new Set(chosen.map((p) => p.id));
    const rest = shuffle(all.filter((p) => p.step === step && !ids.has(p.id)), rnd);
    chosen.push(...rest.slice(0, EXAM_SIZE - chosen.length));
  }
  return shuffle(chosen, rnd);
}
