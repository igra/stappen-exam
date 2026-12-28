import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { OPENINGS } from '../lib/openingsTypes';
import type { Opening, OpeningMode } from '../lib/openingsTypes';
import type { OpeningsProgress } from '../lib/openingsStorage';
import MiniBoard from './MiniBoard';

type Filter = 'all' | 'w' | 'b' | 'trap';

interface Props {
  progress: OpeningsProgress;
  onStart: (opening: Opening, mode: OpeningMode, lineIndex?: number) => void;
}

export default function OpeningsCatalog({ progress, onStart }: Props) {
  const { lang, t } = useI18n();
  const [filter, setFilter] = useState<Filter>('all');

  const completedSet = useMemo(() => new Set(progress.completedLines), [progress.completedLines]);

  const counts = useMemo(() => ({
    all: OPENINGS.length,
    w: OPENINGS.filter((o) => o.category === 'opening' && o.side === 'w').length,
    b: OPENINGS.filter((o) => o.category === 'opening' && o.side === 'b').length,
    trap: OPENINGS.filter((o) => o.category === 'trap').length,
  }), []);

  const traps = useMemo(() => OPENINGS.filter((o) => o.category === 'trap'), []);

  const visible = useMemo(() => {
    switch (filter) {
      case 'w': return OPENINGS.filter((o) => o.category === 'opening' && o.side === 'w');
      case 'b': return OPENINGS.filter((o) => o.category === 'opening' && o.side === 'b');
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
          const total = opening.lines.length;
          const done = opening.lines.filter((l) => completedSet.has(l.id)).length;
          const allDone = total > 0 && done === total;
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;

          return (
            <section key={opening.id} className={`step-card opening-card ${allDone ? 'is-passed' : ''}`}>
              <div className="opening-card-top">
                <MiniBoard fen={opening.previewFen} orientation={opening.side} />
                <div className="opening-card-meta">
                  <h2>{opening.title[lang]}</h2>
                  <div className="opening-moves-preview">{opening.previewMoves}</div>
                  <div className="opening-badges">
                    <span className={`side-pill ${opening.side === 'w' ? 'side-w' : 'side-b'}`}>
                      {opening.side === 'w' ? t('openings_sideWhite') : t('openings_sideBlack')}
                    </span>
                    {opening.category === 'trap' && (
                      <span className="side-pill side-trap">{t('openings_badgeTrap')}</span>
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

              <div className="opening-actions">
                <button type="button" className="btn btn-primary" onClick={() => onStart(opening, 'study', 0)}>
                  {t('openings_modeStudy')}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => onStart(opening, 'drill', 0)}>
                  {t('openings_modeDrill')}
                </button>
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
            {traps.map((trap) => {
              const allDone = trap.lines.every((l) => completedSet.has(l.id));
              return (
                <button
                  key={trap.id}
                  type="button"
                  className={`trap-tag ${allDone ? 'is-done' : ''}`}
                  onClick={() => onStart(trap, 'study', 0)}
                >
                  <span>{trap.title[lang]}</span>
                  <span className="trap-tag-side">
                    {trap.side === 'w' ? t('openings_sideWhiteShort') : t('openings_sideBlackShort')}
                  </span>
                  {allDone && <span aria-hidden="true">✓</span>}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
