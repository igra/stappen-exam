import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import Board from './Board';
import type { Puzzle } from '../lib/types';
import { applyUci, moveToSan, playerColor } from '../lib/puzzleEngine';
import { useI18n } from '../i18n/I18nContext';

interface Props {
  puzzle: Puzzle;
  wrongMove?: { from: string; to: string; promotion?: string };
  wrongFen?: string;
}

export default function ReviewBoard({ puzzle, wrongMove, wrongFen }: Props) {
  const { t } = useI18n();
  const orientation = playerColor(puzzle);

  // positions: 0 = after setup move, k = after k solution plies
  const positions = useMemo(() => {
    const c = new Chess(puzzle.fen);
    const setup = applyUci(c, puzzle.moves[0]);
    const list = [{ fen: c.fen(), last: { from: setup.from, to: setup.to }, san: '' }];
    for (let i = 1; i < puzzle.moves.length; i++) {
      const m = applyUci(c, puzzle.moves[i]);
      list.push({ fen: c.fen(), last: { from: m.from, to: m.to }, san: m.san });
    }
    return list;
  }, [puzzle]);

  const [ply, setPly] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showMistake, setShowMistake] = useState(false);

  useEffect(() => { setPly(0); setPlaying(false); setShowMistake(false); }, [puzzle]);

  useEffect(() => {
    if (!playing) return;
    if (ply >= positions.length - 1) { setPlaying(false); return; }
    const id = window.setTimeout(() => setPly((p) => p + 1), 900);
    return () => clearTimeout(id);
  }, [playing, ply, positions.length]);

  const wrongSan = wrongMove && wrongFen ? moveToSan(wrongFen, wrongMove.from + wrongMove.to + (wrongMove.promotion ?? '')) : '';

  const mistakeHighlights: Record<string, string> = {};
  if (showMistake && wrongMove) {
    mistakeHighlights[wrongMove.from] = 'rgba(220, 38, 38, 0.45)';
    mistakeHighlights[wrongMove.to] = 'rgba(220, 38, 38, 0.45)';
  }

  const pos = showMistake && wrongFen ? { fen: (() => { const c = new Chess(wrongFen); applyUci(c, wrongMove!.from + wrongMove!.to + (wrongMove!.promotion ?? '')); return c.fen(); })(), last: { from: wrongMove!.from, to: wrongMove!.to } } : positions[ply];

  return (
    <div className="review-board">
      <Board fen={pos.fen} orientation={orientation} interactive={false} lastMove={pos.last} highlights={mistakeHighlights} />
      <div className="review-controls">
        <button type="button" className="btn btn-secondary" onClick={() => { setShowMistake(false); setPlaying(false); setPly(0); }} disabled={!showMistake && ply === 0}>⏮</button>
        <button type="button" className="btn btn-secondary" onClick={() => { setShowMistake(false); setPlaying(false); setPly((p) => Math.max(0, p - 1)); }} disabled={showMistake ? false : ply === 0}>◀ {t('review_prev')}</button>
        <button type="button" className="btn btn-secondary" onClick={() => { setShowMistake(false); setPly((p) => Math.min(positions.length - 1, p + 1)); }} disabled={!showMistake && ply >= positions.length - 1}>{t('review_next')} ▶</button>
        <button type="button" className="btn btn-secondary" onClick={() => { setShowMistake(false); setPly(0); setPlaying(true); }}>▶ {t('review_autoplay')}</button>
      </div>
      <div className="review-status">
        {showMistake ? `${t('review_yourMistake')}: ${wrongSan}` : ply === 0 ? t('review_start') : t('review_moveOf', { n: ply, total: positions.length - 1 })}
      </div>
      <div className="line">
        <span className="line-label">{t('review_solutionMove')}:</span>
        {positions.slice(1).map((p, i) => (
          <button key={i} type="button" className={`line-move ${(i + 1) % 2 === 1 ? 'player-move' : 'opp-move'} ${!showMistake && ply === i + 1 ? 'current' : ''}`}
            onClick={() => { setShowMistake(false); setPlaying(false); setPly(i + 1); }}>{p.san}</button>
        ))}
      </div>
      {wrongMove && (
        <div className="line">
          <button type="button" className={`line-move wrong ${showMistake ? 'current' : ''}`} onClick={() => { setPlaying(false); setShowMistake(true); }}>
            {t('review_yourMistake')}: {wrongSan}
          </button>
        </div>
      )}
    </div>
  );
}
