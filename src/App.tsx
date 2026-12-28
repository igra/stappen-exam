import { useEffect, useMemo, useRef, useState } from 'react';
import puzzleData from './data/puzzles.json';
import retiredPuzzleData from './data/retiredPuzzles.json';
import { resolveMissedFromRecord } from './lib/historyLookup';
import type { Puzzle, Step } from './lib/types';
import { STEPS, TOPICS } from './lib/types';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { LANGS, topicKey } from './i18n/translations';
import PuzzleRunner from './components/PuzzleRunner';
import type { PuzzleOutcome } from './components/PuzzleRunner';
import ReviewBoard from './components/ReviewBoard';
import OpeningsCatalog from './components/OpeningsCatalog';
import OpeningTrainer from './components/OpeningTrainer';
import type { Color } from 'chess.js';
import type { Opening, OpeningMode } from './lib/openingsTypes';
import { loadOpeningsProgress, markLineCompleted, markLineStudied, saveOpeningsProgress } from './lib/openingsStorage';
import type { OpeningsProgress } from './lib/openingsStorage';
import { buildExam } from './lib/selection';
import {
  PASS_RATIO, bestExam, examsForStep, loadProgress, markSeen, recordExam, recordTopicResult, saveProgress, weakTopics,
} from './lib/storage';
import type { ExamRecord, Progress } from './lib/storage';

const PUZZLES = puzzleData as Puzzle[];
const RETIRED_PUZZLES = retiredPuzzleData as Puzzle[];
const EXAM_SECONDS = 20 * 60;

interface MissedInfo {
  puzzle: Puzzle;
  wrongMove?: { from: string; to: string; promotion?: string };
  wrongFen?: string;
}

interface ExamResult {
  record: ExamRecord;
  missed: MissedInfo[];
}

type View =
  | { name: 'home' }
  | { name: 'history' }
  | { name: 'examSetup'; step: Step }
  | { name: 'exam'; step: Step; puzzles: Puzzle[]; timed: boolean }
  | { name: 'result'; result: ExamResult; fromHistory?: boolean }
  | { name: 'review'; result: ExamResult; fromHistory?: boolean }
  | { name: 'practiceSetup'; step: Step; topics?: string[]; weak?: boolean }
  | { name: 'practice'; step: Step; topics: string[] }
  | { name: 'openings' }
  | { name: 'openingTrainer'; opening: Opening; side: Color; mode: OpeningMode; lineIndex: number };

function resultFromRecord(record: ExamRecord): ExamResult {
  return { record, missed: resolveMissedFromRecord(record, PUZZLES, RETIRED_PUZZLES) };
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

function HomeIcon() {
  return (
    <svg className="home-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5L12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5" />
    </svg>
  );
}

function Header({ go, viewName }: { go: (v: View) => void; viewName: View['name'] }) {
  const { lang, setLang, t } = useI18n();
  const isHome = viewName === 'home';
  const isOpenings = viewName === 'openings' || viewName === 'openingTrainer';
  const isHistory = viewName === 'history';
  const isTests = !isOpenings && !isHistory;
  return (
    <header className="header">
      {(() => { const Tag = isHome ? 'h1' : 'div'; return (
      <Tag className="brand-wrap">
        <button type="button" className="brand" title={t('nav_allTests')} onClick={() => go({ name: 'home' })}>
          <span className="brand-icon" aria-hidden="true">♞</span>
          <span className="brand-text">{t('appTitle')}</span>
        </button>
      </Tag>); })()}
      <div className="header-right">
        <nav className="header-nav" aria-label={t('nav_allTests')}>
          <button type="button" className={`btn nav-btn ${isTests ? 'nav-tab-active' : 'btn-ghost'}`} onClick={() => go({ name: 'home' })} aria-current={isTests ? 'page' : undefined}>
            {!isHome && <HomeIcon />}<span>{t('nav_allTests')}</span>
          </button>
          <button type="button" className={`btn nav-btn ${isOpenings ? 'nav-tab-active' : 'btn-ghost'}`} onClick={() => go({ name: 'openings' })} aria-current={isOpenings ? 'page' : undefined}>
            {t('nav_openings')}
          </button>
          <button type="button" className={`btn nav-btn ${isHistory ? 'nav-tab-active' : 'btn-ghost'}`} onClick={() => go({ name: 'history' })} aria-current={isHistory ? 'page' : undefined}>
            {t('nav_history')}
          </button>
        </nav>
        <div className="lang-switch" role="group" aria-label={t('language')}>
          {LANGS.map((l, i) => (
            <span key={l} className="lang-item">
              {i > 0 && <span className="lang-sep">|</span>}
              <button type="button" className={`lang-btn ${lang === l ? 'active' : ''}`} onClick={() => setLang(l)} aria-pressed={lang === l}>
                {l.toUpperCase()}
              </button>
            </span>
          ))}
        </div>
      </div>
    </header>
  );
}

function Home({ progress, go }: { progress: Progress; go: (v: View) => void }) {
  const { t } = useI18n();
  return (
    <main className="container">
      <p className="home-lead">{t('home_intro')}</p>
      <div className="step-grid">
        {STEPS.map((step) => {
          const best = bestExam(progress, step);
          const count = PUZZLES.filter((p) => p.step === step).length;
          const passed = !!best && best.correct / best.total >= PASS_RATIO;
          const taken = examsForStep(progress, step).length;
          return (
            <article key={step} data-step={step} className={`step-card ${passed ? 'is-passed' : ''}`}>
              <div className="step-card-head">
                <h2><span className="step-num">{step}</span>{t('home_stepTransition', { from: step, to: step + 1 })}</h2>
                {passed && <span className="badge badge-pass">✓ {t('home_passed')}</span>}
                {best && !passed && <span className="badge badge-fail">{t('home_notPassed')}</span>}
              </div>
              <div className="step-stats">
                {best && (
                  <div>
                    <div className="stat-label">{t('home_bestScore')}</div>
                    <div className="stat-value">{`${best.correct}/${best.total} — ${Math.round((100 * best.correct) / best.total)}%`}</div>
                  </div>
                )}
                <div className="stat-small muted">{t('home_puzzlesAvailable', { n: count })}{taken > 0 ? ` · ${t('home_examsTaken', { n: taken })}` : ''}</div>
              </div>
              <ul className="topic-chips">
                {TOPICS[step].map((tp) => <li key={tp}>{t(topicKey(step, tp))}</li>)}
              </ul>
              <div className="step-actions">
                <button type="button" className="btn btn-primary" onClick={() => go({ name: 'examSetup', step })}>{t('home_startExam')}</button>
                <button type="button" className="btn btn-secondary" onClick={() => go({ name: 'practiceSetup', step })}>{t('home_practice')}</button>
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}

function ExamSetup({ step, go, recent }: { step: Step; go: (v: View) => void; recent: string[] }) {
  const { t } = useI18n();
  const [timed, setTimed] = useState(false);
  return (
    <main className="container narrow">
      <h1>{t('setup_title', { from: step, to: step + 1 })}</h1>
      <div className="panel">
        <h3>{t('setup_rulesTitle')}</h3>
        <ul className="rules">
          {[1, 2, 3, 4, 5].map((n) => <li key={n}>{t(`setup_rule${n}` as 'setup_rule1')}</li>)}
        </ul>
        <div className="field">
          <div className="field-label">{t('setup_timer')}</div>
          <div className="segmented" role="radiogroup" aria-label={t('setup_timer')}>
            <button type="button" role="radio" aria-checked={!timed} className={!timed ? 'active' : ''} onClick={() => setTimed(false)}>{t('setup_untimed')}</button>
            <button type="button" role="radio" aria-checked={timed} className={timed ? 'active' : ''} onClick={() => setTimed(true)}>⏱ {t('setup_timed')}</button>
          </div>
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={() => go({ name: 'home' })}>{t('setup_back')}</button>
          <button type="button" className="btn btn-primary btn-lg" onClick={() => go({ name: 'exam', step, puzzles: buildExam(PUZZLES, step, recent), timed })}>{t('setup_begin')}</button>
        </div>
      </div>
    </main>
  );
}

function Exam({ step, puzzles, timed, go, onDone }: {
  step: Step; puzzles: Puzzle[]; timed: boolean; go: (v: View) => void; onDone: (r: ExamResult) => void;
}) {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const [outcome, setOutcome] = useState<PuzzleOutcome | null>(null);
  const results = useRef<{ puzzle: Puzzle; outcome: PuzzleOutcome }[]>([]);
  const [remaining, setRemaining] = useState(EXAM_SECONDS);
  const [timeUp, setTimeUp] = useState(false);
  const startedAt = useRef(Date.now());
  const doneRef = useRef(false);

  const finish = (up: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    const byTopic: Record<string, { correct: number; total: number }> = {};
    for (const tp of TOPICS[step]) byTopic[tp] = { correct: 0, total: 0 };
    const missed: MissedInfo[] = [];
    let correct = 0;
    puzzles.forEach((p, i) => {
      const r = results.current[i];
      byTopic[p.topic].total++;
      if (r && r.outcome.correct) {
        byTopic[p.topic].correct++;
        correct++;
      } else {
        missed.push({ puzzle: p, wrongMove: r?.outcome.wrongMove, wrongFen: r?.outcome.wrongFen });
      }
    });
    // remove topics that were not in this exam
    for (const k of Object.keys(byTopic)) if (byTopic[k].total === 0) delete byTopic[k];
    const record: ExamRecord = {
      id: `${Date.now()}`,
      step,
      date: new Date().toISOString(),
      correct,
      total: puzzles.length,
      passed: correct / puzzles.length >= PASS_RATIO,
      timed,
      durationSec: up ? EXAM_SECONDS : Math.round((Date.now() - startedAt.current) / 1000),
      byTopic,
      missed: missed.map((m) => m.puzzle.id),
      missedDetails: missed.map((m) => ({ puzzleId: m.puzzle.id, wrongMove: m.wrongMove, wrongFen: m.wrongFen })),
    };
    onDone({ record, missed });
  };

  useEffect(() => {
    if (!timed) return;
    const id = window.setInterval(() => {
      const secondsLeft = Math.max(0, EXAM_SECONDS - Math.floor((Date.now() - startedAt.current) / 1000));
      setRemaining(secondsLeft);
      if (secondsLeft === 0) {
        clearInterval(id);
        setTimeUp(true);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [timed]);

  useEffect(() => {
    if (!timeUp) return;
    const id = window.setTimeout(() => finish(true), 1500);
    return () => clearTimeout(id);
  }, [timeUp]);

  const puzzle = puzzles[index];
  const onFinished = (o: PuzzleOutcome) => {
    results.current[index] = { puzzle, outcome: o };
    setOutcome(o);
  };

  const next = () => {
    if (index + 1 >= puzzles.length) finish(false);
    else {
      setIndex(index + 1);
      setOutcome(null);
    }
  };

  const answered = index + (outcome ? 1 : 0);

  return (
    <main className="container play" data-step={step}>
      <div className="play-top">
        <div className="play-title">
          <span className="play-title-text"><span className="mode-tag">{t('play_examMode')}</span> <span className="play-step">{t('home_stepTransition', { from: step, to: step + 1 })}</span></span>
          <button type="button" className="link-btn" onClick={() => go({ name: 'home' })}>{t('play_quitExam')}</button>
        </div>
        <div className="play-meta">
          <span>{t('play_puzzleOf', { n: index + 1, total: puzzles.length })}</span>
          {timed && <span className={`timer ${remaining < 60 ? 'timer-low' : ''}`}>⏱ <span className="timer-label">{t('play_timeLeft')}: </span>{fmtTime(remaining)}</span>}
        </div>
      </div>
      <div className="progress" aria-hidden="true"><div className="progress-bar" style={{ width: `${(answered / puzzles.length) * 100}%` }} /></div>
      {timeUp && <div className="alert">{t('play_timeUp')}</div>}
      <PuzzleRunner key={puzzle.id} puzzle={puzzle} mode="exam" onFinished={onFinished} />
      <div className="play-bottom">
        {outcome && (
          <button type="button" className="btn btn-primary btn-lg" onClick={next} autoFocus>
            {index + 1 >= puzzles.length ? t('play_finishExam') : t('play_next')} →
          </button>
        )}
      </div>
    </main>
  );
}

function Result({ result, go, fromHistory }: { result: ExamResult; go: (v: View) => void; fromHistory?: boolean }) {
  const { t } = useI18n();
  const { record, missed } = result;
  const step = record.step;
  const pct = Math.round((100 * record.correct) / record.total);
  const weak = Object.entries(record.byTopic).filter(([, s]) => s.correct / s.total < PASS_RATIO).map(([tp]) => tp);
  return (
    <main className="container narrow" data-step={step}>
      <h1>{t('result_title', { from: step, to: step + 1 })}</h1>
      <div className={`result-hero ${record.passed ? 'passed' : 'failed'}`}>
        <div className="result-verdict">{record.passed ? t('result_passed') : t('result_notPassed')}</div>
        <div className="result-score">{t('result_score', { correct: record.correct, total: record.total, pct })}</div>
        <div className="result-msg">{record.passed ? t('result_passedMsg') : t('result_notPassedMsg')}</div>
        <div className="result-sub muted">{t('result_passMark')} · {record.timed ? t('result_timed') : t('result_untimed')} · {t('result_timeUsed', { time: fmtTime(record.durationSec) })}</div>
      </div>

      <section className="panel">
        <h3>{t('result_breakdown')}</h3>
        <ul className="breakdown">
          {Object.entries(record.byTopic).map(([tp, s]) => {
            const p = Math.round((100 * s.correct) / s.total);
            const isWeak = p < 80;
            return (
              <li key={tp} className={isWeak ? 'weak' : ''}>
                <div className="bd-row">
                  <span className="bd-name">{t(topicKey(step, tp))}{isWeak && <span className="badge badge-weak">{t('result_weak')}</span>}</span>
                  <span className="bd-val">{s.correct}/{s.total} · {p}%</span>
                </div>
                <div className="bar"><div className={`bar-fill ${isWeak ? 'bar-weak' : 'bar-ok'}`} style={{ width: `${p}%` }} /></div>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="result-actions">
        <button type="button" className="btn btn-primary btn-lg btn-home" onClick={() => go({ name: 'home' })}><HomeIcon /><span>{t('nav_allTests')}</span></button>
        {weak.length > 0 ? (
          <button type="button" className="btn btn-secondary btn-lg" onClick={() => go({ name: 'practice', step, topics: weak })}>{t('result_practiceWeak')}</button>
        ) : (
          <button type="button" className="btn btn-secondary btn-lg" onClick={() => go({ name: 'practice', step, topics: TOPICS[step] })}>{t('result_practiceAll')}</button>
        )}
        {missed.length > 0 ? (
          <button type="button" className="btn btn-secondary btn-lg" onClick={() => go({ name: 'review', result, fromHistory })}>{t('result_review')} ({missed.length})</button>
        ) : (
          <div className="muted">{t('result_noMissed')}</div>
        )}
      </div>
      <div className="row">
        {fromHistory
          ? <button type="button" className="btn btn-ghost" onClick={() => go({ name: 'history' })}>← {t('nav_history')}</button>
          : <button type="button" className="btn btn-ghost" onClick={() => go({ name: 'home' })}>{t('result_home')}</button>}
        <button type="button" className="btn btn-secondary" onClick={() => go({ name: 'examSetup', step })}>{t('result_retake')}</button>
      </div>
    </main>
  );
}

function Review({ result, go, fromHistory }: { result: ExamResult; go: (v: View) => void; fromHistory?: boolean }) {
  const { t } = useI18n();
  const [sel, setSel] = useState(0);
  const missed = result.missed;
  const total = missed.length;
  const m = missed[sel];
  const isLast = sel >= total - 1;
  const toResults = () => go({ name: 'result', result, fromHistory });
  return (
    <main className="container play review">
      {m && <ReviewBoard key={m.puzzle.id} puzzle={m.puzzle} wrongMove={m.wrongMove} wrongFen={m.wrongFen}
        heading={t('review_mistakeOf', { n: sel + 1, total })} topic={t(topicKey(m.puzzle.step, m.puzzle.topic))} onBack={toResults} />}
      <div className="review-pager">
        {total > 1 && (
          <button type="button" className="btn btn-secondary" disabled={sel === 0} onClick={() => setSel((s) => Math.max(0, s - 1))}>{t('review_prevMistake')}</button>
        )}
        {isLast
          ? <button type="button" className="btn btn-primary" onClick={toResults}>{t('review_toResults')}</button>
          : <button type="button" className="btn btn-primary" onClick={() => setSel((s) => s + 1)}>{t('review_nextMistake')}</button>}
      </div>
    </main>
  );
}

function PracticeSetup({ step: initialStep, topics: initialTopics, weak, progress, go }: {
  step: Step; topics?: string[]; weak?: boolean; progress: Progress; go: (v: View) => void;
}) {
  const { t } = useI18n();
  const [step, setStep] = useState<Step>(initialStep);
  const [choice, setChoice] = useState<string>(initialTopics && initialTopics.length === 1 ? initialTopics[0] : weak ? '__weak' : initialTopics ? '__custom' : '__all');
  const [custom] = useState<string[] | undefined>(initialTopics && initialTopics.length > 1 ? initialTopics : undefined);
  const weakList = weakTopics(progress, step, TOPICS[step]);

  const topics = (): string[] => {
    if (choice === '__all') return TOPICS[step];
    if (choice === '__weak') return weakList.length ? weakList : TOPICS[step];
    if (choice === '__custom') return custom ?? TOPICS[step];
    return [choice];
  };

  return (
    <main className="container narrow" data-step={step}>
      <h1>{t('practice_title')}</h1>
      <div className="panel">
        <div className="field">
          <div className="field-label">{t('practice_step')}</div>
          <div className="segmented">
            {STEPS.map((s) => (
              <button key={s} type="button" className={s === step ? 'active' : ''} onClick={() => { setStep(s); if (choice !== '__all' && choice !== '__weak') setChoice('__all'); }}>
                {t('home_stepTransition', { from: s, to: s + 1 })}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <div className="field-label">{t('practice_topic')}</div>
          <div className="topic-select">
            <button type="button" className={`chip ${choice === '__all' ? 'active' : ''}`} onClick={() => setChoice('__all')}>{t('practice_allTopics')}</button>
            <button type="button" className={`chip ${choice === '__weak' ? 'active' : ''}`} onClick={() => setChoice('__weak')}>{t('practice_weakTopics')}{weakList.length ? ` (${weakList.length})` : ''}</button>
            {custom && choice === '__custom' && (
              <button type="button" className="chip active">{custom.map((tp) => t(topicKey(step, tp))).join(', ')}</button>
            )}
            {TOPICS[step].map((tp) => (
              <button key={tp} type="button" className={`chip ${choice === tp ? 'active' : ''}`} onClick={() => setChoice(tp)}>{t(topicKey(step, tp))}</button>
            ))}
          </div>
          {choice === '__weak' && weakList.length === 0 && <p className="muted small">{t('practice_noWeak')}</p>}
        </div>
        <p className="muted small">{t('practice_hintHelp')}</p>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={() => go({ name: 'home' })}>{t('setup_back')}</button>
          <button type="button" className="btn btn-primary btn-lg" onClick={() => go({ name: 'practice', step, topics: topics() })}>{t('practice_start')}</button>
        </div>
      </div>
    </main>
  );
}

function Practice({ step, topics, go, onResult }: {
  step: Step; topics: string[]; go: (v: View) => void; onResult: (topic: string, correct: boolean) => void;
}) {
  const { t } = useI18n();
  const queue = useMemo(() => {
    const pool = PUZZLES.filter((p) => p.step === step && topics.includes(p.topic));
    const a = [...pool];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }, [step, topics]);
  const [index, setIndex] = useState(0);
  const [, setOutcome] = useState<PuzzleOutcome | null>(null);
  const [solved, setSolved] = useState(0);
  const [round, setRound] = useState(0);
  const recorded = useRef(false);

  const puzzle = queue[index % Math.max(1, queue.length)];

  const onFinished = (o: PuzzleOutcome) => {
    if (recorded.current) return;
    recorded.current = true;
    setOutcome(o);
    if (o.correct) setSolved((s) => s + 1);
    onResult(puzzle.topic, o.correct);
  };

  const next = () => {
    recorded.current = false;
    setOutcome(null);
    setIndex((i) => i + 1);
    setRound((r) => r + 1);
  };

  if (!puzzle) return null;

  return (
    <main className="container play play-practice" data-step={step}>
      <div className="play-top">
        <div className="play-title">
          <span className="play-title-text"><span className="mode-tag mode-practice">{t('play_practiceMode')}</span> <span className="play-step">{t('home_stepTransition', { from: step, to: step + 1 })}</span></span>
          <span className="play-links">
            <button type="button" className="link-btn" onClick={() => go({ name: 'practiceSetup', step })}>{t('practice_topic')}</button>
          </span>
        </div>
        <div className="play-meta">
          <span>{t('play_practiceCount', { n: solved })}</span>
          <span className="topic-line">{t(topicKey(puzzle.step, puzzle.topic))}</span>
        </div>
      </div>
      <PuzzleRunner key={`${puzzle.id}-${round}`} puzzle={puzzle} mode="practice" onFinished={onFinished}
        onNext={next} nextLabel={t('play_skip')} />
    </main>
  );
}

function History({ progress, go, onClear }: { progress: Progress; go: (v: View) => void; onClear: () => void }) {
  const { t, lang } = useI18n();
  const locale = lang === 'nl' ? 'nl-NL' : lang === 'ru' ? 'ru-RU' : lang === 'de' ? 'de-DE' : 'en-GB';
  return (
    <main className="container narrow">
      <h1>{t('history_title')}</h1>
      {progress.exams.length === 0 ? <p className="muted">{t('history_empty')}</p> : (
        <div className="panel table-wrap">
          <table className="history">
            <thead><tr><th>{t('history_date')}</th><th>{t('history_step')}</th><th>{t('history_score')}</th><th>{t('history_result')}</th><th aria-hidden="true" className="chev"></th></tr></thead>
            <tbody>
              {progress.exams.map((e) => (
                <tr key={e.id} className="history-row" role="button" tabIndex={0}
                  onClick={() => go({ name: 'result', result: resultFromRecord(e), fromHistory: true })}
                  onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go({ name: 'result', result: resultFromRecord(e), fromHistory: true }); } }}>
                  <td>{new Date(e.date).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td>{t('home_stepTransition', { from: e.step, to: e.step + 1 })}</td>
                  <td>{e.correct}/{e.total} — {Math.round((100 * e.correct) / e.total)}%</td>
                  <td>{e.passed ? <span className="badge badge-pass">✓ {t('home_passed')}</span> : <span className="badge badge-fail">{t('home_notPassed')}</span>}</td>
                  <td className="chev" aria-hidden="true">›</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="row">
        <button type="button" className="btn btn-ghost" onClick={() => go({ name: 'home' })}>{t('setup_back')}</button>
        {progress.exams.length > 0 && (
          <button type="button" className="btn btn-secondary" onClick={onClear}>{t('history_clear')}</button>
        )}
      </div>
    </main>
  );
}

function Footer() {
  const { t } = useI18n();
  return (
    <footer className="footer">
      <div>{t('disclaimer_notOfficial')}</div>
      <div>{t('footer_puzzles')} <a href="https://database.lichess.org/#puzzles" target="_blank" rel="noreferrer">Lichess</a> <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noreferrer">(CC0)</a> {t('footer_pieces')}</div>
    </footer>
  );
}

function Shell() {
  const { t } = useI18n();
  const [view, setView] = useState<View>({ name: 'home' });
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [openingsProgress, setOpeningsProgress] = useState<OpeningsProgress>(loadOpeningsProgress);

  const update = (fn: (p: Progress) => Progress) => setProgress((p) => { const n = fn(p); saveProgress(n); return n; });
  const updateOpenings = (fn: (p: OpeningsProgress) => OpeningsProgress) =>
    setOpeningsProgress((p) => { const n = fn(p); saveOpeningsProgress(n); return n; });

  const go = (v: View) => {
    // All exam exit paths (header, brand and Quit) share one confirmation.
    // Normal completion goes to result without asking. A canceled exit leaves
    // the mounted Exam, current position, progress, and timer intact.
    if (view.name === 'exam' && v.name !== 'result' && !window.confirm(t('play_quitConfirm'))) return;
    setView(v);
    window.scrollTo({ top: 0 });
  };

  let content;
  switch (view.name) {
    case 'home': content = <Home progress={progress} go={go} />; break;
    case 'history': content = <History progress={progress} go={go} onClear={() => update(() => ({ version: 1, exams: [], topics: {}, recent: {}, practiceSolved: [] }))} />; break;
    case 'examSetup': content = <ExamSetup step={view.step} go={go} recent={progress.recent[String(view.step)] ?? []} />; break;
    case 'exam': content = <Exam step={view.step} puzzles={view.puzzles} timed={view.timed} go={go} onDone={(r) => {
      update((p) => markSeen(recordExam(p, r.record), r.record.step, view.puzzles.map((x) => x.id)));
      go({ name: 'result', result: r });
    }} />; break;
    case 'result': content = <Result result={view.result} go={go} fromHistory={view.fromHistory} />; break;
    case 'review': content = <Review result={view.result} go={go} fromHistory={view.fromHistory} />; break;
    case 'practiceSetup': content = <PracticeSetup step={view.step} topics={view.topics} weak={view.weak} progress={progress} go={go} />; break;
    case 'practice': content = <Practice step={view.step} topics={view.topics} go={go} onResult={(topic, correct) => update((p) => recordTopicResult(p, view.step, topic, correct))} />; break;
    case 'openings': content = <OpeningsCatalog progress={openingsProgress} onStart={(opening, side, mode, lineIndex = 0) => go({ name: 'openingTrainer', opening, side, mode, lineIndex })} />; break;
    case 'openingTrainer': content = <OpeningTrainer key={`${view.opening.id}-${view.side}-${view.mode}-${view.lineIndex}`} opening={view.opening} side={view.side} initialMode={view.mode} initialLineIndex={view.lineIndex} progress={openingsProgress} onBack={() => go({ name: 'openings' })} onLineCompleted={(id) => updateOpenings((p) => markLineCompleted(p, id))} onLineStudied={(id) => updateOpenings((p) => markLineStudied(p, id))} />; break;
  }

  return (
    <div className="app">
      <Header go={go} viewName={view.name} />
      {content}
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <Shell />
    </I18nProvider>
  );
}
