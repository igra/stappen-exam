import { useMemo } from 'react';
import type { Color } from 'chess.js';
import { useI18n } from '../i18n/I18nContext';
import { OPENINGS, getAllOpeningLines, getOpeningSides } from '../lib/openingsTypes';
import type { Opening, OpeningMode } from '../lib/openingsTypes';
import type { OpeningsProgress } from '../lib/openingsStorage';
import MiniBoard from './MiniBoard';

interface Props {
  progress: OpeningsProgress;
  onStart: (opening: Opening, side: Color, mode: OpeningMode, lineIndex?: number) => void;
}

export default function OpeningsCatalog({ progress, onStart }: Props) {
  const { lang, t } = useI18n();

  const completedSet = useMemo(() => new Set(progress.completedLines), [progress.completedLines]);

  const mainOpenings = OPENINGS.filter((o) => o.category === 'opening');
  const traps = OPENINGS.filter((o) => o.category === 'trap');

  function renderCard(opening: Opening) {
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
            sides.length === 1 ? sides[0] : 'w';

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
                    className="btn btn-side-w"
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
                    className="btn btn-side-b"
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
  }

  return (
    <main className="container">
      <div className="openings-head">
        <p className="home-lead">{t('openings_intro')}</p>
      </div>
      <div className="openings-grid">{mainOpenings.map(renderCard)}</div>
      <section className="openings-traps" aria-labelledby="openings-traps-title">
        <h2 id="openings-traps-title">{t('openings_trapsStripTitle')}</h2>
        <div className="openings-grid">{traps.map(renderCard)}</div>
      </section>
    </main>
  );
}
