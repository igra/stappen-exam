import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import Board, { type Arrow } from './Board';
import type { Puzzle } from '../lib/types';
import { applyUci, moveToSan, parseUci } from '../lib/puzzleEngine';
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

  const missedPly = useMemo(() => {
    if (!wrongFen) return 0;
    const key = (f: string) => f.split(' ').slice(0, 4).join(' ');
    const k = positions.findIndex((p) => key(p.fen) === key(wrongFen));
    return k >= 0 && k < positions.length - 1 ? k : 0;
  }, [positions, wrongFen]);

  const [ply, setPly] = useState(missedPly);
  const [showMistake, setShowMistake] = useState(false);

  useEffect(() => { setPly(missedPly); setShowMistake(false); }, [puzzle, missedPly]);

  const compare = !showMistake && ply === missedPly;
  const arrows: Arrow[] = [];
  if (compare) {
    if (wrongMove) arrows.push({ from: wrongMove.from, to: wrongMove.to, color: 'rgba(220, 38, 38, 0.85)' });
    const exp = puzzle.moves[missedPly + 1];
    if (exp) { const m = parseUci(exp); arrows.push({ from: m.from, to: m.to, color: 'rgba(22, 163, 74, 0.85)' }); }
  }

  const playerTurn = useMemo(() => new Chess(positions[0].fen).turn(), [positions]);

  const wrongSan = wrongMove && wrongFen ? moveToSan(wrongFen, wrongMove.from + wrongMove.to + (wrongMove.promotion ?? '')) : '';

  const mistakeHighlights: Record<string, string> = {};
  if (showMistake && wrongMove) {
    mistakeHighlights[wrongMove.from] = 'rgba(220, 38, 38, 0.45)';
    mistakeHighlights[wrongMove.to] = 'rgba(220, 38, 38, 0.45)';
  }

  const pos = showMistake && wrongFen ? { fen: (() => { const c = new Chess(wrongFen); applyUci(c, wrongMove!.from + wrongMove!.to + (wrongMove!.promotion ?? '')); return c.fen(); })(), last: { from: wrongMove!.from, to: wrongMove!.to } } : positions[ply];

  return (
    <div className="review-board">
      <div className="review-turn">
        <span className={`turn-dot ${playerTurn === 'w' ? 'white' : 'black'}`} aria-hidden="true" />
        {t('review_viewOnly')} · {playerTurn === 'w' ? t('review_whiteToMove') : t('review_blackToMove')}
      </div>
      <Board fen={pos.fen} orientation="w" interactive={false} lastMove={pos.last} highlights={mistakeHighlights} arrows={arrows} />
      <div className="review-bar">
        {wrongMove && (
          <button type="button" className={`line-move wrong ${showMistake ? 'current' : ''}`}
            onClick={() => { setPly(missedPly); setShowMistake((v) => !v); }}>
            <span className="legend-dot red" aria-hidden="true" />{t('review_yourMistake')}: {wrongSan}
          </button>
        )}
        <span className="line-label"><span className="legend-dot green" aria-hidden="true" />{t('review_solutionMove')}:</span>
        {positions.slice(1).map((p, i) => {
          const active = !showMistake && ply === i + 1 && ply !== missedPly;
          return (
            <button key={i} type="button" className={`line-move ${(i + 1) % 2 === 1 ? 'player-move' : 'opp-move'} ${active ? 'current' : ''}`}
              onClick={() => { setShowMistake(false); setPly(active ? missedPly : i + 1); }}>{p.san}</button>
          );
        })}
      </div>
    </div>
  );
}
