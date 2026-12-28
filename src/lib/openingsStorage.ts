export interface OpeningsProgress {
  version: 1;
  /** Line IDs completed cleanly (0 mistakes, no hints) in Drill mode */
  completedLines: string[];
  /** Line IDs walked through in Study mode */
  studiedLines: string[];
}

const KEY = 'stappen-exam:openings:v1';

const EMPTY: OpeningsProgress = { version: 1, completedLines: [], studiedLines: [] };

/**
 * Legacy line ID remap table. All existing line IDs (including Fried Liver / Polerio
 * lines moved into Italian Game and former defense-vs-* lines) were retained verbatim,
 * so this map is currently identity-preserving and idempotent.
 */
const LINE_ID_MIGRATIONS: Record<string, string> = {};

function normalizeLineIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of ids) {
    if (typeof item !== 'string' || !item) continue;
    const mapped = LINE_ID_MIGRATIONS[item] ?? item;
    if (!seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

export function migrateOpeningsProgress(raw: unknown): OpeningsProgress {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY, completedLines: [], studiedLines: [] };
  }
  const parsed = raw as Partial<OpeningsProgress>;
  return {
    version: 1,
    completedLines: normalizeLineIds(parsed.completedLines),
    studiedLines: normalizeLineIds(parsed.studiedLines),
  };
}

export function loadOpeningsProgress(): OpeningsProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY, completedLines: [], studiedLines: [] };
    return migrateOpeningsProgress(JSON.parse(raw));
  } catch {
    return { ...EMPTY, completedLines: [], studiedLines: [] };
  }
}

export function saveOpeningsProgress(p: OpeningsProgress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch { /* ignore */ }
}

export function markLineCompleted(p: OpeningsProgress, lineId: string): OpeningsProgress {
  if (p.completedLines.includes(lineId)) return p;
  return { ...p, completedLines: [...p.completedLines, lineId] };
}

export function markLineStudied(p: OpeningsProgress, lineId: string): OpeningsProgress {
  if (p.studiedLines.includes(lineId)) return p;
  return { ...p, studiedLines: [...p.studiedLines, lineId] };
}
