import { useMemo, useState } from 'react';
import type { Color } from 'chess.js';
import { useI18n } from '../i18n/I18nContext';
import { OPENINGS, getAllOpeningLines, getOpeningSides } from '../lib/openingsTypes';
import type { Opening, OpeningMode } from '../lib/openingsTypes';
import type { OpeningsProgress } from '../lib/openingsStorage';
import MiniBoard from './MiniBoard';

type Filter = 'all' | 'w' | 'b' | 'trap';

interface Props {
  progress: OpeningsProgress;
  onStart: (opening: Opening, side: Color, mode: OpeningMode, lineIndex?: number) => void;
}

export default function OpeningsCatalog({ progress, onStart }: Props) {
  const { lang, t } = useI18n();
  const [filter, setFilter] = useState<Filter>('all');

  const completedSet = useMemo(() => new Set(progress.completedLines), [progress.completedLines]);

  const counts = useMemo(() => ({
    all: OPENINGS.length,
    w: OPENINGS.filter((o) => Boolean(o.sides.w?.length)).length,
    b: OPENINGS.filter((o) => Boolean(o.sides.b?.length)).length,
    trap: OPENINGS.filter((o) => o.category === 'trap').length,
  }), []);

  const traps = useMemo(() => OPENINGS.filter((o) => o.category === 'trap'), []);

  const visible = useMemo(() => {
    switch (filter) {
      case 'w': return OPENINGS.filter((o) => Boolean(o.sides.w?.length));
      case 'b': return OPENINGS.filter((o) => Boolean(o.sides.b?.length));
      case 'trap': return traps;
      default: return OPENINGS.filter((o) => o.category === 'opening');
    }
  }, [filter, traps]);

  return (
    <main className="container">
      <div className="openings-head">
        <p className="home-lead">{t('openings_intro')}</p>
        <div className="openings-filters" role="group" aria-label={t('openings_filterLabel')}>
          <button type="button" className={`chip ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')} aria-pressed={filter === 'all'}>
            {t('openings_filterAll', { n: counts.all })}
          </button>
          <button type="button" className={`chip ${filter === 'w' ? 'active' : ''}`} onClick={() => setFilter('w')} aria-pressed={filter === 'w'}>
            {t('openings_filterWhite', { n: counts.w })}
          </button>
          <button type="button" className={`chip ${filter === 'b' ? 'active' : ''}`} onClick={() => setFilter('b')} aria-pressed={filter === 'b'}>
            {t('openings_filterBlack', { n: counts.b })}
          </button>
          <button type="button" className={`chip ${filter === 'trap' ? 'active' : ''}`} onClick={() => setFilter('trap')} aria-pressed={filter === 'trap'}>
            {t('openings_filterTraps', { n: counts.trap })}
          </button>
        </div>
      </div>

      <div className="openings-grid">
        {visible.map((opening) => {
          const sides = getOpeningSides(opening);
          const allLines = getAllOpeningLines(opening);
          const total = allLines.length;
          const done = allLines.filter((l) => completedSet.has(l.id)).length;
          const allDone = total > 0 && done === total;
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;

          const whiteLines = opening.sides.w ?? [];
          const blackLines = opening.sides.b ?? [];
          const whiteDone = whiteLines.length > 0 && whiteLines.every((l) => completedSet.has(l.id));
          const blackDone = blackLines.length > 0 && blackLines.every((l) => completedSet.has(l.id));

          const previewOrientation: Color =
            sides.length === 1 ? sides[0] : filter === 'b' ? 'b' : 'w';

          return (
            <section
              key={opening.id}
              data-opening-id={opening.id}
              className={`step-card opening-card ${allDone ? 'is-passed' : ''}`}
            >
              <div className="opening-card-top">
                <MiniBoard fen={opening.previewFen} orientation={previewOrientation} />
                <div className="opening-card-meta">
                  <h2>{opening.title[lang]}</h2>
                  <div className="opening-moves-preview">{opening.previewMoves}</div>
                  <div className="opening-badges">
                    {opening.category === 'trap' && (
                      <>
                        {sides.map((s) => (
                          <span key={s} className={`side-pill ${s === 'w' ? 'side-w' : 'side-b'}`}>
                            <span aria-hidden="true">{s === 'w' ? '♔' : '♚'}</span>{' '}
                            {s === 'w' ? t('openings_sideWhite') : t('openings_sideBlack')}
                          </span>
                        ))}
                        <span className="side-pill side-trap">{t('openings_badgeTrap')}</span>
                      </>
                    )}
                    {allDone && (
                      <span className="badge badge-pass">{t('openings_completed')}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="opening-progress-block">
                <div className="opening-prog-row">
                  <span>{t('openings_linesProgress', { done, total })}</span>
                  <span>{pct}%</span>
                </div>
                <div className="progress opening-progress">
                  <div className={`progress-bar ${allDone ? 'is-done' : ''}`} style={{ width: `${pct}%` }} />
                </div>
              </div>

              <div className={`opening-actions ${sides.length === 1 ? 'opening-actions-single' : ''}`}>
                {whiteLines.length > 0 && (
                  <button
                    type="button"
                    data-side="w"
                    className={`btn btn-side-w ${filter === 'w' ? 'is-focused' : ''}`}
                    onClick={() => onStart(opening, 'w', 'study', 0)}
                  >
                    <span className="side-icon" aria-hidden="true">♔</span>
                    <span>{t('openings_playWhite')}</span>
                    {whiteDone && <span className="side-done-check" aria-hidden="true">✓</span>}
                  </button>
                )}
                {blackLines.length > 0 && (
                  <button
                    type="button"
                    data-side="b"
                    className={`btn btn-side-b ${filter === 'b' ? 'is-focused' : ''}`}
                    onClick={() => onStart(opening, 'b', 'study', 0)}
                  >
                    <span className="side-icon" aria-hidden="true">♚</span>
                    <span>{t('openings_playBlack')}</span>
                    {blackDone && <span className="side-done-check" aria-hidden="true">✓</span>}
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {filter === 'all' && (
        <section className="trap-strip" aria-label={t('openings_trapsStripTitle')}>
          <div className="trap-strip-title">
            <span aria-hidden="true">⚡</span> {t('openings_trapsStripTitle')}
          </div>
          <div className="trap-strip-tags">
            {traps.flatMap((trap) => {
              const trapSides = getOpeningSides(trap);
              return trapSides.map((s) => {
                const sideLines = trap.sides[s] ?? [];
                const sideDone = sideLines.length > 0 && sideLines.every((l) => completedSet.has(l.id));
                return (
                  <button
                    key={`${trap.id}-${s}`}
                    type="button"
                    data-trap-id={trap.id}
                    data-side={s}
                    className={`trap-tag ${sideDone ? 'is-done' : ''}`}
                    onClick={() => onStart(trap, s, 'study', 0)}
                  >
                    <span>{trap.title[lang]}</span>
                    <span className={`trap-tag-side ${s === 'w' ? 'side-w' : 'side-b'}`}>
                      <span aria-hidden="true">{s === 'w' ? '♔' : '♚'}</span>{' '}
                      {s === 'w' ? t('openings_sideWhite') : t('openings_sideBlack')}
                    </span>
                    {sideDone && <span aria-hidden="true">✓</span>}
                  </button>
                );
              });
            })}
          </div>
        </section>
      )}
    </main>
  );
}
