import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import Board from './Board';
import type { Puzzle } from '../lib/types';
import { applyUci } from '../lib/puzzleEngine';
import { useI18n } from '../i18n/I18nContext';

interface Props {
  puzzle: Puzzle;
  wrongMove?: { from: string; to: string; promotion?: string };
  wrongFen?: string;
  heading: string;
  topic: string;
  onBack: () => void;
}

type Tab = 'position' | 'mistake' | 'solution';

export default function ReviewBoard({ puzzle, wrongMove, wrongFen, heading, topic, onBack }: Props) {
  const { t } = useI18n();

  // positions: 0 = after setup move, k = after k solution plies
  const positions = useMemo(() => {
    const c = new Chess(puzzle.fen);
    const setup = applyUci(c, puzzle.moves[0]);
    const list = [{ fen: c.fen(), last: { from: setup.from, to: setup.to } }];
    for (let i = 1; i < puzzle.moves.length; i++) {
      const m = applyUci(c, puzzle.moves[i]);
      list.push({ fen: c.fen(), last: { from: m.from, to: m.to } });
    }
    return list;
  }, [puzzle]);

  const missedPly = useMemo(() => {
    if (!wrongFen) return 0;
    const key = (f: string) => f.split(' ').slice(0, 4).join(' ');
    const k = positions.findIndex((p) => key(p.fen) === key(wrongFen));
    return k >= 0 && k < positions.length - 1 ? k : 0;
  }, [positions, wrongFen]);

  const hasMistake = !!(wrongMove && wrongFen);
  const solTotal = positions.length - 1 - missedPly;
  const [tab, setTab] = useState<Tab>('position');
  const [solStep, setSolStep] = useState(1);
  useEffect(() => { setTab('position'); setSolStep(1); }, [puzzle]);

  const turn = useMemo(() => new Chess(positions[missedPly].fen).turn(), [positions, missedPly]);

  let fen = positions[missedPly].fen;
  let last: { from: string; to: string } | undefined = positions[missedPly].last;
  const highlights: Record<string, string> = {};
  const arrows: { from: string; to: string; color: string }[] = [];
  if (tab === 'mistake' && hasMistake) {
    const c = new Chess(wrongFen!);
    applyUci(c, wrongMove!.from + wrongMove!.to + (wrongMove!.promotion ?? ''));
    fen = c.fen(); last = undefined;
    highlights[wrongMove!.from] = 'rgba(220, 38, 38, 0.32)';
    highlights[wrongMove!.to] = 'rgba(220, 38, 38, 0.32)';
    arrows.push({ from: wrongMove!.from, to: wrongMove!.to, color: 'rgba(220, 38, 38, 0.85)' });
  } else if (tab === 'solution') {
    const p = positions[missedPly + solStep];
    fen = p.fen; last = undefined;
    highlights[p.last.from] = 'rgba(22, 163, 74, 0.32)';
    highlights[p.last.to] = 'rgba(22, 163, 74, 0.32)';
    arrows.push({ from: p.last.from, to: p.last.to, color: 'rgba(22, 163, 74, 0.85)' });
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'position', label: t('review_tabPosition') },
    { id: 'solution', label: t('review_solutionMove') },
    ...(hasMistake ? [{ id: 'mistake' as Tab, label: t('review_yourMistake') }] : []),
  ];

  return (
    <div className="review-board">
      <div className="review-head">
        <div className="review-head-text">
          <div className="review-head-title">{heading}</div>
          <div className="review-head-sub">{topic} · {turn === 'w' ? t('review_whiteToMove') : t('review_blackToMove')}</div>
        </div>
        <button type="button" className="link-btn" onClick={onBack}>← {t('review_back')}</button>
      </div>
      <Board fen={fen} orientation="w" interactive={false} lastMove={last} highlights={highlights} arrows={arrows} />
      <div className="review-seg" role="tablist" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((tb) => (
          <button key={tb.id} type="button" role="tab" aria-selected={tab === tb.id}
            className={`seg-${tb.id} ${tab === tb.id ? 'active' : ''}`}
            onClick={() => { setTab(tb.id); if (tb.id === 'solution') setSolStep(1); }}>{tb.label}</button>
        ))}
      </div>
      {tab === 'solution' && solTotal > 1 && (
        <div className="review-stepper">
          <button type="button" className="step-arrow" aria-label="←" disabled={solStep === 1} onClick={() => setSolStep((s) => s - 1)}>←</button>
          <span>{t('review_stepOf', { n: solStep, total: solTotal })}</span>
          <button type="button" className="step-arrow" aria-label="→" disabled={solStep === solTotal} onClick={() => setSolStep((s) => s + 1)}>→</button>
        </div>
      )}
    </div>
  );
}
