import type { Color } from 'chess.js';
import type { Lang } from '../i18n/translations';
import openingsData from '../data/openings.json';

export type OpeningCategory = 'opening' | 'trap';
export type OpeningMode = 'study' | 'drill';
export type LocalizedText = Record<Lang, string>;

export interface OpeningMove {
  san: string;
  why?: LocalizedText;
}

export interface OpeningLine {
  id: string;
  title: LocalizedText;
  moves: OpeningMove[];
}

export interface Opening {
  id: string;
  category: OpeningCategory;
  title: LocalizedText;
  previewMoves: string;
  previewFen: string;
  /** Playable repertoires by color; main openings include both 'w' and 'b', traps include their applicable side(s). */
  sides: Partial<Record<Color, OpeningLine[]>>;
}

export function getOpeningSides(opening: Opening): Color[] {
  const res: Color[] = [];
  if (opening.sides.w && opening.sides.w.length > 0) res.push('w');
  if (opening.sides.b && opening.sides.b.length > 0) res.push('b');
  return res;
}

export function getOpeningLines(opening: Opening, side: Color): OpeningLine[] {
  return opening.sides[side] ?? [];
}

export function getAllOpeningLines(opening: Opening): OpeningLine[] {
  return [...(opening.sides.w ?? []), ...(opening.sides.b ?? [])];
}

export const OPENINGS = openingsData as Opening[];
