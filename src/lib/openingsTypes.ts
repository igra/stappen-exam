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
  side: Color;
  category: OpeningCategory;
  title: LocalizedText;
  previewMoves: string;
  previewFen: string;
  lines: OpeningLine[];
}

export const OPENINGS = openingsData as Opening[];
