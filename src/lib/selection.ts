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
    attractionBlocking: 3,
    seventhRankQvsP: 3,
    defense4: 2,
  },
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
    chosen.push(...[...fresh, ...old].slice(0, quota));
  }

  if (chosen.length < EXAM_SIZE) {
    const ids = new Set(chosen.map((p) => p.id));
    const rest = shuffle(all.filter((p) => p.step === step && !ids.has(p.id)), rnd);
    chosen.push(...rest.slice(0, EXAM_SIZE - chosen.length));
  }
  return shuffle(chosen, rnd);
}
