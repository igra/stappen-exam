import type { Step } from './types';

export interface MissedDetail {
  puzzleId: string;
  wrongMove?: { from: string; to: string; promotion?: string };
  wrongFen?: string;
}

export interface ExamRecord {
  id: string;
  step: Step;
  date: string; // ISO
  correct: number;
  total: number;
  passed: boolean;
  timed: boolean;
  durationSec: number;
  byTopic: Record<string, { correct: number; total: number }>;
  missed: string[]; // puzzle ids
  missedDetails?: MissedDetail[];
}

export interface TopicStat {
  attempts: number;
  correct: number;
}

export interface Progress {
  version: 1;
  exams: ExamRecord[];
  /** key = `${step}:${topic}` */
  topics: Record<string, TopicStat>;
  /** recently seen puzzle ids per step (most recent last) */
  recent: Record<string, string[]>;
  practiceSolved: string[];
}

const KEY = 'stappen-exam:progress:v1';

const empty = (): Progress => ({ version: 1, exams: [], topics: {}, recent: {}, practiceSolved: [] });

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const p = JSON.parse(raw) as Progress;
    if (!p || p.version !== 1) return empty();
    return { ...empty(), ...p };
  } catch {
    return empty();
  }
}

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable (private mode) — ignore */
  }
}

export const topicKey = (step: Step, topic: string) => `${step}:${topic}`;

export function recordTopicResult(p: Progress, step: Step, topic: string, correct: boolean): Progress {
  const k = topicKey(step, topic);
  const prev = p.topics[k] ?? { attempts: 0, correct: 0 };
  return { ...p, topics: { ...p.topics, [k]: { attempts: prev.attempts + 1, correct: prev.correct + (correct ? 1 : 0) } } };
}

export function recordExam(p: Progress, rec: ExamRecord): Progress {
  let next: Progress = { ...p, exams: [rec, ...p.exams].slice(0, 200) };
  for (const [topic, s] of Object.entries(rec.byTopic)) {
    const k = topicKey(rec.step, topic);
    const prev = next.topics[k] ?? { attempts: 0, correct: 0 };
    next = { ...next, topics: { ...next.topics, [k]: { attempts: prev.attempts + s.total, correct: prev.correct + s.correct } } };
  }
  return next;
}

export function markSeen(p: Progress, step: Step, ids: string[]): Progress {
  const prev = p.recent[String(step)] ?? [];
  const merged = [...prev.filter((x) => !ids.includes(x)), ...ids].slice(-45);
  return { ...p, recent: { ...p.recent, [String(step)]: merged } };
}

export function bestExam(p: Progress, step: Step): ExamRecord | null {
  let best: ExamRecord | null = null;
  for (const e of p.exams) {
    if (e.step !== step) continue;
    if (!best || e.correct / e.total > best.correct / best.total) best = e;
  }
  return best;
}

export function examsForStep(p: Progress, step: Step): ExamRecord[] {
  return p.exams.filter((e) => e.step === step);
}

/** Topics of a step whose cumulative accuracy is below 80% (min. 2 attempts). */
export function weakTopics(p: Progress, step: Step, topics: string[]): string[] {
  return topics.filter((t) => {
    const s = p.topics[topicKey(step, t)];
    return s && s.attempts >= 2 && s.correct / s.attempts < 0.8;
  });
}

export const PASS_RATIO = 0.8;
