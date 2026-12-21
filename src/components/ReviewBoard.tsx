import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Chess } from 'chess.js';
import Board from './Board';
import type { Puzzle } from '../lib/types';
import { applyUci, moveToSan } from '../lib/puzzleEngine';
import { useI18n } from '../i18n/I18nContext';

interface Props {
  puzzle: Puzzle;
  wrongMove?: { from: string; to: string; promotion?: string };
  wrongFen?: string;
}

export default function ReviewBoard({ puzzle, wrongMove, wrongFen }: Props) {
  const { t } = useI18n();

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

  const lastPly = positions.length - 1;
  const atStart = !showMistake && ply === 0;
  const atEnd = !showMistake && ply >= lastPly;
  const first = () => { setShowMistake(false); setPlaying(false); setPly(0); };
  const prev = () => { setPlaying(false); if (showMistake) { setShowMistake(false); return; } setPly((p) => Math.max(0, p - 1)); };
  const next = () => { setPlaying(false); setShowMistake(false); setPly((p) => Math.min(lastPly, p + 1)); };
  const last = () => { setShowMistake(false); setPlaying(false); setPly(lastPly); };
  const togglePlay = () => {
    if (playing) { setPlaying(false); return; }
    setShowMistake(false);
    if (ply >= lastPly) setPly(0);
    setPlaying(true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
      else if (e.key === 'Home') { e.preventDefault(); first(); }
      else if (e.key === 'End') { e.preventDefault(); last(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const wrongSan = wrongMove && wrongFen ? moveToSan(wrongFen, wrongMove.from + wrongMove.to + (wrongMove.promotion ?? '')) : '';

  const mistakeHighlights: Record<string, string> = {};
  if (showMistake && wrongMove) {
    mistakeHighlights[wrongMove.from] = 'rgba(220, 38, 38, 0.45)';
    mistakeHighlights[wrongMove.to] = 'rgba(220, 38, 38, 0.45)';
  }

  const pos = showMistake && wrongFen ? { fen: (() => { const c = new Chess(wrongFen); applyUci(c, wrongMove!.from + wrongMove!.to + (wrongMove!.promotion ?? '')); return c.fen(); })(), last: { from: wrongMove!.from, to: wrongMove!.to } } : positions[ply];

  return (
    <div className="review-board">
      <Board fen={pos.fen} orientation="w" interactive={false} lastMove={pos.last} highlights={mistakeHighlights} />
      <div className="review-controls" role="toolbar">
        <IconBtn label={t('review_firstMove')} onClick={first} disabled={atStart}><path d="M6 5v14" /><path d="M18 6l-8 6 8 6z" fill="currentColor" /></IconBtn>
        <IconBtn label={t('review_prev')} onClick={prev} disabled={atStart}><path d="M15 6l-6 6 6 6" /></IconBtn>
        <IconBtn label={playing ? t('review_pause') : t('review_play')} onClick={togglePlay} primary>
          {playing ? <><path d="M9 5v14" /><path d="M15 5v14" /></> : <path d="M8 5l11 7-11 7z" fill="currentColor" />}
        </IconBtn>
        <IconBtn label={t('review_next')} onClick={next} disabled={atEnd}><path d="M9 6l6 6-6 6" /></IconBtn>
        <IconBtn label={t('review_lastMove')} onClick={last} disabled={atEnd}><path d="M18 5v14" /><path d="M6 6l8 6-8 6z" fill="currentColor" /></IconBtn>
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

function IconBtn({ label, onClick, disabled, primary, children }: { label: string; onClick: () => void; disabled?: boolean; primary?: boolean; children: ReactNode }) {
  return (
    <button type="button" className={`icon-btn ${primary ? 'icon-btn-primary' : ''}`} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
    </button>
  );
}
