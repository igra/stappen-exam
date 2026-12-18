import type { Puzzle, Step } from './types';
import { TOPICS } from './types';

export const EXAM_SIZE = 15;

export function shuffle<T>(arr: T[], rnd: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Balanced exam: EXAM_SIZE puzzles spread evenly over all topics of the step.
 * Puzzles seen recently are avoided when the topic pool allows it.
 */
export function buildExam(all: Puzzle[], step: Step, recent: string[], rnd: () => number = Math.random): Puzzle[] {
  const topics = TOPICS[step];
  const base = Math.floor(EXAM_SIZE / topics.length);
  let extra = EXAM_SIZE - base * topics.length;
  const order = shuffle(topics, rnd);
  const quota: Record<string, number> = {};
  for (const t of topics) quota[t] = base;
  for (const t of order) if (extra-- > 0) quota[t]++;

  const recentSet = new Set(recent);
  const chosen: Puzzle[] = [];
  for (const t of topics) {
    const pool = all.filter((p) => p.step === step && p.topic === t);
    const fresh = shuffle(pool.filter((p) => !recentSet.has(p.id)), rnd);
    const old = shuffle(pool.filter((p) => recentSet.has(p.id)), rnd);
    chosen.push(...[...fresh, ...old].slice(0, quota[t]));
  }
  // top up if some topic pool was too small
  if (chosen.length < EXAM_SIZE) {
    const ids = new Set(chosen.map((p) => p.id));
    const rest = shuffle(all.filter((p) => p.step === step && !ids.has(p.id)), rnd);
    chosen.push(...rest.slice(0, EXAM_SIZE - chosen.length));
  }
  return shuffle(chosen, rnd);
}
