import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import Board from './Board';
import type { Arrow, BoardMove } from './Board';
import type { Puzzle } from '../lib/types';
import { applyUci, judgeMove, parseUci, startPosition, uciOf } from '../lib/puzzleEngine';
import { useI18n } from '../i18n/I18nContext';
import { topicKey } from '../i18n/translations';
import type { TKey } from '../i18n/translations';

export interface PuzzleOutcome {
  correct: boolean;
  /** the wrong move played by the user (exam) or last wrong attempt */
  wrongMove?: BoardMove;
  /** fen before the wrong move */
  wrongFen?: string;
  /** solution index of the move the player missed */
  missedIndex?: number;
  usedHelp?: boolean;
}

type Phase = 'setup' | 'player' | 'opponent' | 'solved' | 'failed' | 'revealed';

interface Props {
  puzzle: Puzzle;
  mode: 'exam' | 'practice';
  onFinished: (o: PuzzleOutcome) => void;
  /** practice: go to next puzzle (rendered in the same row as the tools) */
  onNext?: () => void;
  nextLabel?: string;
}

const SETUP_DELAY = 350;
const REPLY_DELAY = 450;

export default function PuzzleRunner({ puzzle, mode, onFinished, onNext, nextLabel }: Props) {
  const { t } = useI18n();
  const start = useMemo(() => startPosition(puzzle), [puzzle]);

  const gameRef = useRef<Chess>(new Chess(puzzle.fen));
  const [fen, setFen] = useState(puzzle.fen);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [idx, setIdx] = useState(0); // index of next move in puzzle.moves
  const [phase, setPhase] = useState<Phase>('setup');
  const [hint, setHint] = useState(0);
  const [wrongFlash, setWrongFlash] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [usedHelp, setUsedHelp] = useState(false);
  const [wrongInfo, setWrongInfo] = useState<{ move: BoardMove; fen: string; index: number } | null>(null);
  const [, setRevealPly] = useState(0); // for solution walkthrough
  const timers = useRef<number[]>([]);
  const finishedRef = useRef(false);

  const clearTimers = () => { timers.current.forEach((x) => clearTimeout(x)); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  // initialise / reset
  const reset = useCallback(() => {
    clearTimers();
    finishedRef.current = false;
    const c = new Chess(puzzle.fen);
    gameRef.current = c;
    setFen(c.fen());
    setLastMove(null);
    setIdx(0);
    setPhase('setup');
    setHint(0);
    setMistakes(0);
    setUsedHelp(false);
    setWrongInfo(null);
    setWrongFlash(false);
    setRevealPly(0);
    later(() => {
      const m = applyUci(c, puzzle.moves[0]);
      setFen(c.fen());
      setLastMove({ from: m.from, to: m.to });
      setIdx(1);
      setPhase('player');
    }, SETUP_DELAY);
  }, [puzzle]);

  useEffect(() => {
    reset();
    return clearTimers;
  }, [reset]);

  const finish = (o: PuzzleOutcome) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinished(o);
  };

  const onMove = (m: BoardMove) => {
    if (phase !== 'player') return;
    const c = gameRef.current;
    const before = c.fen();
    const expected = puzzle.moves[idx];
    const j = judgeMove(before, expected, m);
    if (!j.legal) return;
    if (j.correct) {
      applyUci(c, uciOf(m));
      setFen(c.fen());
      setLastMove({ from: m.from, to: m.to });
      setHint(0);
      const next = idx + 1;
      if (next >= puzzle.moves.length || c.isCheckmate()) {
        setPhase('solved');
        if (mode === 'practice') finish({ correct: mistakes === 0 && !usedHelp, usedHelp: usedHelp || mistakes > 0 });
        else finish({ correct: true });
        return;
      }
      // opponent reply
      setIdx(next);
      setPhase('opponent');
      later(() => {
        const r = applyUci(c, puzzle.moves[next]);
        setFen(c.fen());
        setLastMove({ from: r.from, to: r.to });
        const after = next + 1;
        setIdx(after);
        if (after >= puzzle.moves.length) {
          setPhase('solved');
          if (mode === 'practice') finish({ correct: mistakes === 0 && !usedHelp, usedHelp: usedHelp || mistakes > 0 });
          else finish({ correct: true });
        } else {
          setPhase('player');
        }
      }, REPLY_DELAY);
    } else {
      if (mode === 'exam') {
        // show the wrong move on the board, then mark failed
        applyUci(c, uciOf(m));
        setFen(c.fen());
        setLastMove({ from: m.from, to: m.to });
        setWrongInfo({ move: m, fen: before, index: idx });
        setPhase('failed');
        finish({ correct: false, wrongMove: m, wrongFen: before, missedIndex: idx });
      } else {
        setMistakes((x) => x + 1);
        setWrongFlash(true);
        later(() => setWrongFlash(false), 1400);
      }
    }
  };

  const showSolution = () => {
    clearTimers();
    setUsedHelp(true);
    // rebuild from the start position and play the line
    const c = new Chess(start.fen);
    gameRef.current = c;
    setFen(c.fen());
    setLastMove(start.lastMove);
    setPhase('revealed');
    setRevealPly(0);
    const line = puzzle.moves.slice(1);
    line.forEach((u, i) => {
      later(() => {
        const mv = applyUci(c, u);
        setFen(c.fen());
        setLastMove({ from: mv.from, to: mv.to });
        setRevealPly(i + 1);
      }, 700 * (i + 1));
    });
    finish({ correct: false, usedHelp: true });
  };

  const nextHint = () => {
    setHint((h) => Math.min(2, h + 1));
    setUsedHelp(true);
  };

  const expectedMove = puzzle.moves[Math.min(idx, puzzle.moves.length - 1)];
  const highlights: Record<string, string> = {};
  const arrows: Arrow[] = [];
  if (mode === 'practice' && phase === 'player' && expectedMove) {
    const e = parseUci(expectedMove);
    if (hint >= 1) highlights[e.from] = 'rgba(37, 99, 235, 0.45)';
    if (hint >= 2) {
      highlights[e.to] = 'rgba(37, 99, 235, 0.35)';
      arrows.push({ from: e.from, to: e.to, color: 'rgba(37, 99, 235, 0.85)' });
    }
  }
  if (phase === 'failed' && wrongInfo) {
    highlights[wrongInfo.move.from] = 'rgba(220, 38, 38, 0.45)';
    highlights[wrongInfo.move.to] = 'rgba(220, 38, 38, 0.45)';
  }
  if (phase === 'solved' && lastMove) {
    highlights[lastMove.to] = 'rgba(22, 163, 74, 0.35)';
  }

  const promptKey = mode === 'practice'
    ? puzzle.promptKey
    : puzzle.promptKey === 'prompt_forceStalemate' || puzzle.promptKey === 'prompt_saveDraw'
      ? 'prompt_saveDraw'
      : undefined;
  const sideToMove = new Chess(fen).turn();
  let status: { text: string; cls: string };
  if (phase === 'setup' || phase === 'opponent') status = { text: t('play_opponentMoving'), cls: 'status-wait' };
  else if (phase === 'solved') status = { text: mode === 'practice' && (mistakes > 0 || usedHelp) ? t('play_practiceSolvedWithHelp') : t('play_solved'), cls: 'status-good' };
  else if (phase === 'failed') status = { text: t('play_incorrect'), cls: 'status-bad' };
  else if (phase === 'revealed') status = { text: t('play_solutionShown'), cls: 'status-info' };
  else if (wrongFlash) status = { text: t('play_tryAgain'), cls: 'status-bad' };
  else status = { text: sideToMove === 'w' ? t('play_whiteToMove') : t('play_blackToMove'), cls: sideToMove === 'w' ? 'status-turn turn-white' : 'status-turn turn-black' };

  if (mode === 'practice') {
    const tools = phase === 'solved' || phase === 'revealed' ? (
      <div className="practice-tools">
        <div className="practice-done-row">
          {(phase === 'revealed' || mistakes > 0 || usedHelp) && (
            <button type="button" className="btn btn-secondary" onClick={reset}>{t('play_retry')}</button>
          )}
          {onNext && <button type="button" className="btn btn-primary" onClick={onNext}>{nextLabel} →</button>}
        </div>
      </div>
    ) : (
      <div className="practice-tools">
        {hint >= 1 && phase === 'player' && <div className="hint-topic">{t('play_hintTopic', { topic: t(topicKey(puzzle.step, puzzle.topic)) })}</div>}
        <div className="tool-row practice-solve-row">
          <button type="button" className="btn btn-secondary practice-hint-btn" onClick={nextHint} disabled={phase !== 'player' || hint >= 2}>
            💡 {t('play_hint')}{hint > 0 ? ` (${hint}/2)` : ''}
          </button>
          <button type="button" className="btn btn-secondary" onClick={showSolution} disabled={phase !== 'player'}>
            {t('play_showSolution')}
          </button>
          {onNext && <button type="button" className="btn btn-secondary" onClick={onNext} title={nextLabel}>{t('play_skipShort')} →</button>}
        </div>
      </div>
    );

    return (
      <div className={`runner runner-practice${promptKey ? ' has-prompt' : ''}`} data-puzzle-id={puzzle.id}>
        <div className="practice-board-col">
          <Board fen={fen} orientation="w" interactive={phase === 'player'} lastMove={lastMove}
            highlights={highlights} arrows={arrows} onMove={onMove} />
        </div>
        <div className="practice-side">
          {promptKey && <div className="puzzle-prompt">{t(promptKey as TKey)}</div>}
          <div className={`turn-banner ${status.cls}`} aria-live="polite">
            {phase === 'solved' && <span className="status-icon status-icon-good" aria-hidden="true">✓</span>}
            {status.text}
          </div>
          {tools}
        </div>
      </div>
    );
  }

  return (
    <div className="runner" data-puzzle-id={puzzle.id}>
      {promptKey && <div className="puzzle-prompt">{t(promptKey as TKey)}</div>}
      <div className={`turn-banner ${status.cls}`} aria-live="polite">
        {phase === 'solved' && <span className="status-icon status-icon-good" aria-hidden="true">✓</span>}
        {status.text}
      </div>
      <Board fen={fen} orientation="w" interactive={phase === 'player'} lastMove={lastMove}
        highlights={highlights} arrows={arrows} onMove={onMove} />
    </div>
  );
}
