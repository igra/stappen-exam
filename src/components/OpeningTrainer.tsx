import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import Board from './Board';
import type { Arrow, BoardMove } from './Board';
import { useI18n } from '../i18n/I18nContext';
import type { Opening, OpeningMode } from '../lib/openingsTypes';
import type { OpeningsProgress } from '../lib/openingsStorage';
import { drillMarksCompleted, drillResult, drillResultKey } from '../lib/openingsDrill';

interface Props {
  opening: Opening;
  initialMode: OpeningMode;
  initialLineIndex: number;
  progress: OpeningsProgress;
  onBack: () => void;
  onLineCompleted: (lineId: string) => void;
  onLineStudied: (lineId: string) => void;
}

type Phase = 'opponent' | 'player' | 'done';
type Feedback = { kind: 'ok'; moveLabel: string } | { kind: 'wrong' } | null;

const OPPONENT_DELAY = 380;

function formatMoveLabel(index: number, san: string): string {
  const num = Math.floor(index / 2) + 1;
  return index % 2 === 0 ? `${num}. ${san}` : `${num}... ${san}`;
}

export default function OpeningTrainer({
  opening,
  initialMode,
  initialLineIndex,
  progress,
  onBack,
  onLineCompleted,
  onLineStudied,
}: Props) {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<OpeningMode>(initialMode);
  const [lineIdx, setLineIdx] = useState<number>(() =>
    Math.min(Math.max(0, initialLineIndex), opening.lines.length - 1),
  );

  const line = opening.lines[lineIdx] ?? opening.lines[0];
  const completedSet = useMemo(() => new Set(progress.completedLines), [progress.completedLines]);

  const onLineCompletedRef = useRef(onLineCompleted);
  const onLineStudiedRef = useRef(onLineStudied);
  onLineCompletedRef.current = onLineCompleted;
  onLineStudiedRef.current = onLineStudied;

  const gameRef = useRef<Chess>(new Chess());
  const [fen, setFen] = useState<string>(() => new Chess().fen());
  const [ply, setPly] = useState<number>(0);
  const [phase, setPhase] = useState<Phase>('player');
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [usedHint, setUsedHint] = useState<boolean>(false);
  const [mistakes, setMistakes] = useState<number>(0);
  const [feedback, setFeedback] = useState<Feedback>(null);
  // Study move navigation: true while the learner is parked on an opponent-to-move position via Prev/Next/strip.
  const [manualBrowse, setManualBrowse] = useState<boolean>(false);

  const timers = useRef<number[]>([]);
  const clearTimers = () => {
    timers.current.forEach((id) => clearTimeout(id));
    timers.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const finishLine = useCallback((curMode: OpeningMode, curMistakes: number, curUsedHint: boolean, lineId: string) => {
    setPhase('done');
    setShowHint(false);
    if (curMode === 'study') {
      onLineStudiedRef.current(lineId);
    } else if (drillMarksCompleted(curMistakes, curUsedHint)) {
      onLineCompletedRef.current(lineId);
    }
  }, []);

  const playOpponentIfNeeded = useCallback((chess: Chess, nextPly: number, curMode: OpeningMode, curMistakes: number, curUsedHint: boolean) => {
    if (nextPly >= line.moves.length) {
      finishLine(curMode, curMistakes, curUsedHint, line.id);
      return;
    }
    if (chess.turn() !== opening.side) {
      setPhase('opponent');
      later(() => {
        const expected = line.moves[nextPly];
        const mv = chess.move(expected.san);
        if (!mv) return;
        setFen(chess.fen());
        setLastMove({ from: mv.from, to: mv.to });
        const afterPly = nextPly + 1;
        setPly(afterPly);
        if (afterPly >= line.moves.length) {
          finishLine(curMode, curMistakes, curUsedHint, line.id);
        } else {
          setPhase('player');
        }
      }, OPPONENT_DELAY);
    } else {
      setPhase('player');
    }
  }, [finishLine, line, opening.side]);

  const resetLine = useCallback((targetMode: OpeningMode = mode) => {
    clearTimers();
    const c = new Chess();
    gameRef.current = c;
    setFen(c.fen());
    setPly(0);
    setLastMove(null);
    setShowHint(false);
    setUsedHint(false);
    setMistakes(0);
    setFeedback(null);
    setManualBrowse(false);
    playOpponentIfNeeded(c, 0, targetMode, 0, false);
  }, [mode, playOpponentIfNeeded]);

  useEffect(() => {
    resetLine(mode);
    return clearTimers;
  }, [line.id, mode, resetLine]);

  // ---- Study move navigation (both sides, every half-move of the chosen line) ----
  const goToPly = useCallback((target: number) => {
    if (mode !== 'study') return;
    // Manual stepping always wins over a pending opponent auto-reply.
    clearTimers();
    const target_ = Math.max(0, Math.min(line.moves.length, target));
    const c = new Chess();
    let last: { from: string; to: string } | null = null;
    for (let i = 0; i < target_; i++) {
      const mv = c.move(line.moves[i].san);
      if (mv) last = { from: mv.from, to: mv.to };
    }
    gameRef.current = c;
    setFen(c.fen());
    setPly(target_);
    setLastMove(last);
    setShowHint(false);
    setFeedback(null);
    if (target_ >= line.moves.length) {
      setManualBrowse(false);
      finishLine('study', mistakes, usedHint, line.id);
    } else if (c.turn() !== opening.side) {
      // Stay on the opponent-to-move position; no auto-reply until the learner plays or restarts.
      setPhase('opponent');
      setManualBrowse(true);
    } else {
      setManualBrowse(false);
      setPhase('player');
    }
  }, [mode, line, opening.side, finishLine, mistakes, usedHint]);

  const expectedMoveDetail = useMemo(() => {
    if (phase !== 'player' || ply >= line.moves.length) return null;
    const tmp = new Chess(fen);
    try {
      const m = tmp.move(line.moves[ply].san);
      return m ? { from: m.from, to: m.to, san: m.san } : null;
    } catch {
      return null;
    }
  }, [fen, line.moves, phase, ply]);

  const onMove = (bm: BoardMove) => {
    if (phase !== 'player' || ply >= line.moves.length) return;
    const c = gameRef.current;
    const expected = line.moves[ply];

    const probe = new Chess(c.fen());
    let played;
    try {
      played = probe.move({ from: bm.from, to: bm.to, promotion: bm.promotion ?? 'q' });
    } catch {
      return;
    }
    if (!played) return;

    const expProbe = new Chess(c.fen());
    const expMove = expProbe.move(expected.san);
    const isMatch = !!expMove && played.from === expMove.from && played.to === expMove.to && (played.promotion ?? '') === (expMove.promotion ?? '');

    if (!isMatch) {
      setMistakes((n) => n + 1);
      setFeedback({ kind: 'wrong' });
      return;
    }

    const mv = c.move(expected.san);
    if (!mv) return;
    setFen(c.fen());
    setLastMove({ from: mv.from, to: mv.to });
    setShowHint(false);
    setFeedback({ kind: 'ok', moveLabel: formatMoveLabel(ply, mv.san) });

    const nextPly = ply + 1;
    setPly(nextPly);
    playOpponentIfNeeded(c, nextPly, mode, mistakes, usedHint);
  };

  // Always derive active "Why this move" from the last played player move so language switches update immediately
  // Study: the idea of the upcoming learner move, shown before/while making it.
  const upcomingWhyText = useMemo(() => {
    if (phase !== 'player' || ply >= line.moves.length) return null;
    const why = line.moves[ply]?.why;
    return why ? { moveNum: formatMoveLabel(ply, line.moves[ply].san), text: why[lang] } : null;
  }, [lang, line.moves, phase, ply]);

  // Manual browse on an opponent-to-move ply: explain the learner move that led to this position.
  const browsedWhyText = useMemo(() => {
    if (mode !== 'study' || !manualBrowse || phase !== 'opponent' || ply === 0) return null;
    const i = ply - 1;
    const why = line.moves[i]?.why;
    return why ? { moveNum: formatMoveLabel(i, line.moves[i].san), text: why[lang] } : null;
  }, [lang, line.moves, manualBrowse, mode, phase, ply]);

  const startWhyText = useMemo(() => {
    // Black openings at ply 0 (reached with Start/Prev): preview the idea of Black's first move.
    if (mode !== 'study' || ply !== 0 || opening.side !== 'b') return null;
    const why = line.moves[1]?.why;
    return why ? { moveNum: formatMoveLabel(1, line.moves[1].san), text: why[lang] } : null;
  }, [lang, line.moves, mode, opening.side, ply]);

  const activeWhyText = useMemo(() => {
    for (let i = ply - 1; i >= 0; i--) {
      const isPlayerPly = (opening.side === 'w' && i % 2 === 0) || (opening.side === 'b' && i % 2 === 1);
      if (isPlayerPly && line.moves[i]?.why) {
        return {
          moveNum: formatMoveLabel(i, line.moves[i].san),
          text: line.moves[i].why![lang],
        };
      }
    }
    return null;
  }, [lang, line.moves, opening.side, ply]);

  // Study teaches: whenever it is the learner's turn, show the expected move on the board.
  // Drill stays unguided unless the learner explicitly asks for a Hint.
  const guideOnBoard = mode === 'study' || showHint;
  const arrows: Arrow[] = [];
  const highlights: Record<string, string> = {};
  if (guideOnBoard && expectedMoveDetail) {
    arrows.push({ from: expectedMoveDetail.from, to: expectedMoveDetail.to, color: 'rgba(21,128,61,0.85)' });
    highlights[expectedMoveDetail.from] = 'rgba(21,128,61,0.28)';
  }

  const totalPlayerMoves = useMemo(
    () => line.moves.filter((_, i) => (opening.side === 'w' ? i % 2 === 0 : i % 2 === 1)).length,
    [line.moves, opening.side],
  );
  const donePlayerMoves = useMemo(
    () => line.moves.slice(0, ply).filter((_, i) => (opening.side === 'w' ? i % 2 === 0 : i % 2 === 1)).length,
    [line.moves, opening.side, ply],
  );
  const pct = totalPlayerMoves > 0 ? Math.round((donePlayerMoves / totalPlayerMoves) * 100) : 0;

  const hasNextLine = lineIdx < opening.lines.length - 1;
  const goNextLine = () => {
    if (hasNextLine) setLineIdx(lineIdx + 1);
    else setLineIdx(0);
  };

  const drillOutcome = drillResult(mistakes, usedHint);
  const cleanDrillDone = phase === 'done' && mode === 'drill' && drillOutcome === 'clean';

  const guidedMoveLabel = expectedMoveDetail ? formatMoveLabel(ply, expectedMoveDetail.san) : '';
  const studyTurnText = guidedMoveLabel
    ? t(opening.side === 'w' ? 'openings_studyNextWhite' : 'openings_studyNextBlack', { move: guidedMoveLabel })
      + (feedback?.kind === 'wrong' ? ' · ' + t('openings_wrongStudyShort') : '')
    : '';

  const statusText = phase === 'done'
    ? (mode === 'study' ? t('openings_doneStudy') : t(drillResultKey(drillOutcome), { n: mistakes }))
    : phase === 'opponent'
      ? (mode === 'study' && manualBrowse
        ? (ply === 0 ? t('openings_navStartPosition') : t('openings_navAfterMove', { move: formatMoveLabel(ply - 1, line.moves[ply - 1].san) }))
        : t('play_opponentMoving'))
      : mode === 'study' && phase === 'player' && studyTurnText
        ? studyTurnText
      : feedback?.kind === 'ok'
        ? t('openings_goodMove', { move: feedback.moveLabel })
        : feedback?.kind === 'wrong'
          ? (mode === 'study' ? t('openings_wrongStudy') : t('openings_wrongDrill'))
          : mode === 'study' && studyTurnText
            ? studyTurnText
            : opening.side === 'w' ? t('openings_yourTurnWhite') : t('openings_yourTurnBlack');

  return (
    <main className={'container opening-trainer ' + (mode === 'study' ? 'is-study' : 'is-drill')} data-mode={mode}>
      <div className="opening-trainer-top">
        <div className="opening-trainer-head">
          <button type="button" className="link-btn opening-back" onClick={onBack}>
            ← {t('openings_back')}
          </button>
          <div className="segmented opening-mode-toggle" role="group" aria-label={t('openings_modeLabel')}>
            <button type="button" className={mode === 'study' ? 'active' : ''} onClick={() => setMode('study')} aria-pressed={mode === 'study'}>
              {t('openings_modeStudy')}
            </button>
            <button type="button" className={mode === 'drill' ? 'active' : ''} onClick={() => setMode('drill')} aria-pressed={mode === 'drill'}>
              {t('openings_modeDrill')}
            </button>
          </div>
        </div>

        <h1 className="opening-trainer-title">
          {opening.title[lang]}
          <span className={`side-pill ${opening.side === 'w' ? 'side-w' : 'side-b'}`}>
            {opening.side === 'w' ? t('openings_sideWhite') : t('openings_sideBlack')}
          </span>
        </h1>

        {opening.lines.length > 1 && (
          <div className="opening-line-tabs" role="tablist" aria-label={t('openings_linesLabel')}>
            {opening.lines.map((l, idx) => {
              const isDone = completedSet.has(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === lineIdx}
                  className={`chip opening-line-tab ${idx === lineIdx ? 'active' : ''} ${isDone ? 'is-done' : ''}`}
                  onClick={() => setLineIdx(idx)}
                >
                  {l.title[lang]} {isDone ? '✓' : ''}
                </button>
              );
            })}
          </div>
        )}

        <div className="opening-sub-meta">
          <span>{t('openings_lineOf', { n: lineIdx + 1, total: opening.lines.length })} · {line.title[lang]}</span>
          <span>{t('openings_moveOf', { n: donePlayerMoves, total: totalPlayerMoves })}</span>
        </div>
        <div className="progress opening-trainer-progress">
          <div className={`progress-bar ${phase === 'done' ? 'is-done' : ''}`} style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="opening-trainer-grid">
        <div className="opening-board-col">
          <div className="board-wrap" data-fen={fen} data-ply={ply}>
            <Board
              fen={fen}
              orientation={opening.side}
              interactive={phase === 'player'}
              lastMove={lastMove}
              highlights={highlights}
              arrows={arrows}
              onMove={onMove}
            />
          </div>
          {mode === 'study' && (
            <div className="study-nav" role="group" aria-label={t('openings_navLabel')} data-ply={ply}>
              <button
                type="button"
                className="study-nav-btn study-nav-start"
                onClick={() => goToPly(0)}
                disabled={ply === 0}
                aria-label={t('openings_navStart')}
                title={t('openings_navStart')}
              >
                <span aria-hidden="true">⏮</span>
              </button>
              <button
                type="button"
                className="study-nav-btn study-nav-prev"
                onClick={() => goToPly(ply - 1)}
                disabled={ply === 0}
                aria-label={t('openings_navPrev')}
                title={t('openings_navPrev')}
              >
                <span aria-hidden="true">◀</span> <span className="study-nav-text">{t('openings_navPrev')}</span>
              </button>
              <span className="study-nav-count" aria-live="polite">{ply}/{line.moves.length}</span>
              <button
                type="button"
                className="study-nav-btn study-nav-next"
                onClick={() => goToPly(ply + 1)}
                disabled={ply >= line.moves.length}
                aria-label={t('openings_navNext')}
                title={t('openings_navNext')}
              >
                <span className="study-nav-text">{t('openings_navNext')}</span> <span aria-hidden="true">▶</span>
              </button>
            </div>
          )}
        </div>

        <div className="opening-side-panel">
          <div className="opening-status-row">
          <div data-guided={mode === 'study' && phase === 'player' && guidedMoveLabel ? 'true' : undefined} className={`turn-banner opening-status ${
            phase === 'done' ? 'is-good'
            : feedback?.kind === 'wrong' ? 'is-bad'
            : feedback?.kind === 'ok' ? 'is-good'
            : ''
          }`}>
            {statusText}
          </div>
          {mode === 'drill' && phase !== 'done' && (
            <button
              type="button"
              className="btn btn-secondary drill-hint-btn"
              disabled={phase !== 'player'}
              onClick={() => { setShowHint(true); setUsedHint(true); }}
            >
              {t('openings_hint')}
            </button>
          )}
          </div>

          {mode === 'study' && (() => {
            const shownWhy = upcomingWhyText ?? browsedWhyText ?? startWhyText ?? activeWhyText;
            return (
            <div className="why-box" data-why={upcomingWhyText ? 'upcoming' : browsedWhyText ? 'browsed' : startWhyText ? 'start' : activeWhyText ? 'played' : 'none'}>
              <div className="why-box-label">
                {shownWhy ? `${t('openings_whyTitle')} · ${shownWhy.moveNum}` : t('openings_whyTitle')}
              </div>
              <p className="why-box-text">
                {shownWhy ? shownWhy.text : t('openings_whyPrompt')}
              </p>
            </div>
            );
          })()}

          {mode === 'study' && (
            <div className="moves-box">
              <div className="moves-box-label">{t('openings_lineMoves')}</div>
              <div className="moves-strip">
                {line.moves.map((mv, i) => {
                  const numPrefix = i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : '';
                  const cls = i < ply - 1 ? 'mv played' : i === ply - 1 ? 'mv cur' : i === ply ? 'mv next-target' : 'mv upcoming';
                  return (
                    <button
                      key={i}
                      type="button"
                      className={cls + ' mv-btn'}
                      data-move-index={i}
                      aria-current={i === ply - 1 ? 'step' : undefined}
                      aria-label={t('openings_navGoToMove', { move: formatMoveLabel(i, mv.san) })}
                      title={t('openings_navGoToMove', { move: formatMoveLabel(i, mv.san) })}
                      onClick={() => goToPly(i + 1)}
                    >
                      {numPrefix}{mv.san}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {mode === 'drill' && phase !== 'done' && (
            <div className="why-box drill-info-box">
              <div className="why-box-label">{t('openings_modeDrill')}</div>
              <p className="why-box-text">{t('openings_drillHint')}</p>
              {mistakes > 0 && (
                <div className="drill-mistakes">{t('openings_mistakesCount', { n: mistakes })}</div>
              )}
            </div>
          )}

          <div className="opening-controls">
            {phase === 'done' ? (
              <>
                {mode === 'study' && (
                  <button type="button" className="btn btn-primary" onClick={() => setMode('drill')}>
                    {t('openings_tryDrill')}
                  </button>
                )}
                {mode === 'drill' && !cleanDrillDone && (
                  <button type="button" className="btn btn-primary" onClick={() => resetLine('drill')}>
                    {mistakes === 0 && usedHint ? t('openings_retryNoHint') : t('openings_retryClean')}
                  </button>
                )}
                {opening.lines.length > 1 && (
                  <button type="button" className={cleanDrillDone ? 'btn btn-primary' : 'btn btn-secondary'} onClick={goNextLine}>
                    {hasNextLine ? t('openings_nextLine') : t('openings_firstLine')}
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => resetLine(mode)}>
                  {t('openings_restartLine')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={onBack}>
                  {t('openings_back')}
                </button>
              </>
            ) : (
              <>
                <div className="opening-controls-row">
                  {mode === 'study' && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={phase !== 'player'}
                      onClick={() => { setShowHint(true); setUsedHint(true); }}
                    >
                      {t('openings_hint')}
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary" onClick={() => resetLine(mode)}>
                    {t('openings_restartLine')}
                  </button>
                </div>
                {opening.lines.length > 1 && (
                  <button type="button" className="btn btn-ghost" onClick={goNextLine}>
                    {hasNextLine ? t('openings_nextLine') : t('openings_firstLine')} →
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
