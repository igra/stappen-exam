export interface OpeningsProgress {
  version: 1;
  /** Line IDs completed cleanly (0 mistakes, no hints) in Drill mode */
  completedLines: string[];
  /** Line IDs walked through in Study mode */
  studiedLines: string[];
}

const KEY = 'stappen-exam:openings:v1';

const EMPTY: OpeningsProgress = { version: 1, completedLines: [], studiedLines: [] };

export function loadOpeningsProgress(): OpeningsProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY, completedLines: [], studiedLines: [] };
    const parsed = JSON.parse(raw) as Partial<OpeningsProgress>;
    return {
      version: 1,
      completedLines: Array.isArray(parsed.completedLines) ? parsed.completedLines.filter((x): x is string => typeof x === 'string') : [],
      studiedLines: Array.isArray(parsed.studiedLines) ? parsed.studiedLines.filter((x): x is string => typeof x === 'string') : [],
    };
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
