#!/usr/bin/env node
// Regression tests for Issue #26: Steps Practice Hint & controls reachable above the fold
// across Steps 1-5, all 4 languages (nl/en/de/ru), phone & laptop viewports, and all states
// (initial, hint 1/2, hint 2/2, solution, retry, next), while ensuring Exam has NO practice controls.
// Uses free ephemeral ports with --bypass-lock. Requires dist/ (npm run build) and Chrome/Chromium.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
let checks = 0;
const fail = (msg) => { failures++; console.log('  FAIL ' + msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LANGS = ['nl', 'en', 'de', 'ru'];
const STEPS = [1, 2, 3, 4, 5];
const VIEWPORTS = [
  [320, 568],
  [375, 667],
  [390, 844],
  [430, 932],
  [1280, 720],
  [1366, 768],
];
const SHOTS_DIR = process.env.PRACTICE_SHOTS_DIR || '';

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.on('error', rej);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => res(p));
    });
  });
}

async function waitUrl(url, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await sleep(150);
  }
  throw new Error('timeout ' + url);
}

console.log('12) Steps Practice Hint & controls layout (Issue #26)');
const chromeBin = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && fs.existsSync(p));
if (!chromeBin) fail('Chrome/Chromium not found');
if (!fs.existsSync(path.join(rootDir, 'dist/index.html'))) fail('dist/ missing — run npm run build first');

if (SHOTS_DIR) fs.mkdirSync(SHOTS_DIR, { recursive: true });

const procs = [];
try {
  if (chromeBin && fs.existsSync(path.join(rootDir, 'dist/index.html'))) {
    const PORT = await freePort();
    let CDP = await freePort();
    while (CDP === PORT) CDP = await freePort();
    const srv = spawn(path.join(rootDir, 'node_modules/.bin/vite'), ['preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], { cwd: rootDir, stdio: 'ignore' });
    procs.push(srv);
    const chrome = spawn(chromeBin, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--remote-debugging-port=' + CDP,
      '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-prac26-')),
      'about:blank',
    ], { stdio: 'ignore' });
    procs.push(chrome);

    await waitUrl('http://127.0.0.1:' + PORT + '/');
    await waitUrl('http://127.0.0.1:' + CDP + '/json/list');
    const targets = await (await fetch('http://127.0.0.1:' + CDP + '/json/list')).json();
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    let id = 0;
    const pending = new Map();
    const errors = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        errors.push(m.params.args.map((a) => a.value || a.description).join(' '));
      } else if (m.method === 'Runtime.exceptionThrown') {
        errors.push(m.params.exceptionDetails?.exception?.description || 'exception');
      }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const i = ++id;
      pending.set(i, { resolve, reject });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('JS exception: ' + (r.exceptionDetails.exception?.description || ''));
      return r.result.value;
    };
    const setViewport = async (w, h) => {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: Math.min(w, h) <= 480 });
      await ev('window.scrollTo(0, 0)');
      await sleep(30);
    };
    const snap = async (filename) => {
      if (!SHOTS_DIR) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTS_DIR, filename), Buffer.from(r.data, 'base64'));
    };

    await send('Page.enable');
    await send('Runtime.enable');
    const base = 'http://127.0.0.1:' + PORT + '/';
    await setViewport(1280, 720);
    await send('Page.navigate', { url: base });
    for (let i = 0; i < 60; i++) {
      try { if (await ev("document.querySelectorAll('.step-card').length === 5")) break; } catch {}
      await sleep(100);
    }

    const waitPlayerReady = async () => {
      for (let i = 0; i < 40; i++) {
        const ok = await ev("(() => { const b = document.querySelector('.practice-hint-btn'); return !!(b && !b.disabled); })()");
        if (ok) return true;
        await sleep(40);
      }
      return false;
    };

    const setLang = async (lang) => {
      await ev("Array.from(document.querySelectorAll('.lang-btn')).find(b => b.textContent.trim() === '" + lang.toUpperCase() + "')?.click()");
      await sleep(30);
    };

    const goHome = async () => {
      await ev("document.querySelector('.brand')?.click()");
      for (let i = 0; i < 30; i++) {
        if (await ev("document.querySelectorAll('.step-card').length === 5")) return;
        await sleep(30);
      }
    };

    const openPracticeStep = async (step, chipIndex = -1) => {
      await goHome();
      await ev(`document.querySelectorAll('.step-card')[${step - 1}]?.querySelector('.step-actions .btn-secondary')?.click()`);
      for (let i = 0; i < 30; i++) {
        if (await ev("!!document.querySelector('.topic-select')")) break;
        await sleep(30);
      }
      if (chipIndex >= 0) {
        await ev(`document.querySelectorAll('.topic-select .chip')[${chipIndex}]?.click()`);
        await sleep(20);
      }
      await ev("document.querySelector('.panel .row .btn-primary')?.click()");
      for (let i = 0; i < 30; i++) {
        if (await ev("!!document.querySelector('.play-practice .runner-practice')")) break;
        await sleep(30);
      }
      await waitPlayerReady();
    };

    const measure = () => ev(`(() => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) };
      };
      const board = box(document.querySelector('.play-practice svg.board'));
      const boardWrap = box(document.querySelector('.play-practice .board-wrap'));
      const prompt = box(document.querySelector('.play-practice .puzzle-prompt'));
      const hintTopic = box(document.querySelector('.play-practice .hint-topic'));
      const buttons = Array.from(document.querySelectorAll('.play-practice .practice-tools button')).map((b) => ({
        text: b.textContent.trim(),
        disabled: b.disabled,
        rect: box(b),
      }));
      const topLeftSq = document.querySelector('.play-practice svg.board rect[data-square]')?.getAttribute('data-square');
      const arrows = document.querySelectorAll('.play-practice svg.board [data-arrow-from]').length;
      const puzzleId = document.querySelector('.play-practice .runner')?.getAttribute('data-puzzle-id');
      return {
        vw, vh,
        scrollW: document.documentElement.scrollWidth,
        ovX: document.documentElement.scrollWidth > vw + 1,
        board, boardWrap, prompt, hintTopic, buttons, topLeftSq, arrows, puzzleId,
      };
    })()`);

    const assertFits = (m, tag, expectDesktopSide) => {
      checks++;
      if (m.ovX) fail(`${tag}: horizontal overflow scrollW=${m.scrollW} > vw=${m.vw}`);
      if (m.topLeftSq !== 'a8') fail(`${tag}: orientation not white-below (topLeft=${m.topLeftSq})`);
      if (!m.board || m.board.w < 170) fail(`${tag}: board missing or too small (${JSON.stringify(m.board)})`);
      if (m.board && (m.board.top < 0 || m.board.bottom > m.vh + 1 || m.board.left < 0 || m.board.right > m.vw + 1)) {
        fail(`${tag}: board outside viewport (${JSON.stringify(m.board)} in ${m.vw}x${m.vh})`);
      }
      if (m.hintTopic && (m.hintTopic.bottom > m.vh + 1 || m.hintTopic.right > m.vw + 1)) {
        fail(`${tag}: hint-topic outside viewport (${JSON.stringify(m.hintTopic)} in ${m.vw}x${m.vh})`);
      }
      if (!m.buttons.length) fail(`${tag}: no practice buttons found`);
      for (const b of m.buttons) {
        if (!b.rect || b.rect.top < 0 || b.rect.bottom > m.vh + 1 || b.rect.left < 0 || b.rect.right > m.vw + 1) {
          fail(`${tag}: button "${b.text}" clipped/offscreen (${JSON.stringify(b.rect)} in ${m.vw}x${m.vh})`);
        }
        if (expectDesktopSide && m.boardWrap && b.rect && b.rect.left < m.boardWrap.right - 2) {
          fail(`${tag}: desktop button "${b.text}" not beside board (btn.left=${b.rect.left}, boardWrap.right=${m.boardWrap.right})`);
        }
      }
    };

    const sweepAllViewports = async (stateLabel, prefix, captureRuStep1) => {
      for (const [w, h] of VIEWPORTS) {
        await setViewport(w, h);
        const m = await measure();
        assertFits(m, `${prefix} ${w}x${h} ${stateLabel}`, w >= 860);
        if (captureRuStep1 && ((w === 390 && h === 844) || (w === 1280 && h === 720))) {
          await snap(`ru-${w}x${h}-${stateLabel}.png`);
        }
      }
    };

    // 1) Full matrix: Steps 1-5 x 4 languages x 6 viewports x 6 states (initial, hint1, hint2, solution, retry, next)
    for (const step of STEPS) {
      await setViewport(1280, 720);
      await openPracticeStep(step);
      for (const lang of LANGS) {
        await setLang(lang);
        const cap = step === 1 && lang === 'ru';
        const prefix = `S${step} ${lang}`;

        await sweepAllViewports('initial', prefix, cap);

        await ev("document.querySelector('.practice-hint-btn')?.click()");
        await sleep(30);
        const m1 = await measure();
        if (!m1.hintTopic) fail(prefix + ' hint1: missing .hint-topic');
        if (!m1.buttons[0]?.text.includes('(1/2)') || m1.buttons[0]?.disabled) fail(prefix + ' hint1: bad hint state');
        await sweepAllViewports('hint1', prefix, cap);

        await ev("document.querySelector('.practice-hint-btn')?.click()");
        await sleep(30);
        const m2 = await measure();
        if (!m2.buttons[0]?.text.includes('(2/2)') || !m2.buttons[0]?.disabled) fail(prefix + ' hint2: bad hint state');
        if (m2.arrows < 1) fail(prefix + ' hint2: missing arrow');
        await sweepAllViewports('hint2', prefix, cap);

        await ev("document.querySelectorAll('.practice-solve-row button')[1]?.click()");
        await sleep(40);
        const mSol = await measure();
        if (mSol.buttons.length < 2) fail(prefix + ' solution: expected Retry + Next buttons');
        await sweepAllViewports('solution', prefix, cap);

        await ev("document.querySelector('.practice-done-row .btn-secondary')?.click()");
        await waitPlayerReady();
        const mRetry = await measure();
        if (mRetry.hintTopic || mRetry.buttons[0]?.disabled) fail(prefix + ' retry: did not reset cleanly');
        await sweepAllViewports('retry', prefix, false);

        await ev("document.querySelectorAll('.practice-solve-row button')[2]?.click()");
        await waitPlayerReady();
        await sweepAllViewports('next', prefix, false);
      }
    }

    // 2) Deterministic long-prompt suite: Step 1 last topic chip ('specialRules' has prompt_castle / prompt_forceStalemate / etc.)
    await setViewport(1280, 720);
    await goHome();
    await ev("document.querySelectorAll('.step-card')[0]?.querySelector('.step-actions .btn-secondary')?.click()");
    for (let i = 0; i < 30; i++) {
      if (await ev("!!document.querySelector('.topic-select')")) break;
      await sleep(30);
    }
    const lastChipIdx = await ev("document.querySelectorAll('.topic-select .chip').length - 1");
    await ev(`document.querySelectorAll('.topic-select .chip')[${lastChipIdx}]?.click()`);
    await sleep(20);
    await ev("document.querySelector('.panel .row .btn-primary')?.click()");
    for (let i = 0; i < 30; i++) {
      if (await ev("!!document.querySelector('.play-practice .runner-practice')")) break;
      await sleep(30);
    }
    await waitPlayerReady();
    const hasPrompt = await ev("!!document.querySelector('.play-practice .puzzle-prompt')");
    if (!hasPrompt) fail('Step 1 specialRules: expected .puzzle-prompt to be rendered');
    for (const lang of LANGS) {
      await setLang(lang);
      await sweepAllViewports('initial', 'LongPrompt ' + lang, false);
      await ev("document.querySelector('.practice-hint-btn')?.click()");
      await sleep(30);
      await sweepAllViewports('hint1', 'LongPrompt ' + lang, false);
      await ev("document.querySelectorAll('.practice-solve-row button')[1]?.click()");
      await sleep(40);
      await sweepAllViewports('solution', 'LongPrompt ' + lang, false);
      await ev("document.querySelector('.practice-done-row .btn-secondary')?.click()");
      await waitPlayerReady();
    }

    // Explicit regression for long RU Step 3 pawnEndgame3 label at 320x568.
    await setLang('ru');
    await goHome();
    await ev("document.querySelector('.step-card[data-step=\"3\"] .step-actions .btn-secondary')?.click()");
    for (let i = 0; i < 30; i++) { if (await ev("!!document.querySelector('.topic-select')")) break; await sleep(30); }
    const found = await ev("(() => { const chip = [...document.querySelectorAll('.topic-select .chip')].find(x => x.textContent.includes('правило квадрата и ключевые поля')); if (!chip) return false; chip.click(); return true; })()");
    if (!found) fail('RU Step 3 pawnEndgame3 regression: topic missing');
    await ev("document.querySelector('.panel .row .btn-primary')?.click()");
    await waitPlayerReady();
    await setViewport(320, 568);
    assertFits(await measure(), 'RU pawnEndgame3 initial 320x568', false);
    for (const stage of [1,2]) {
      await ev("document.querySelector('.practice-hint-btn')?.click()"); await sleep(30);
      assertFits(await measure(), `RU pawnEndgame3 hint${stage} 320x568`, false);
    }

    // 3) Exam isolation check: Exam must NEVER have Hint or practice controls
    await setViewport(1280, 720);
    await goHome();
    await ev("document.querySelectorAll('.step-card')[0]?.querySelector('.step-actions .btn-primary')?.click()");
    await sleep(60);
    await ev("document.querySelector('.panel .row .btn-primary')?.click()");
    for (let i = 0; i < 30; i++) {
      if (await ev("!!document.querySelector('.play:not(.play-practice) .runner')")) break;
      await sleep(40);
    }
    await sleep(420);
    for (const [w, h] of [[320, 568], [390, 844], [1280, 720]]) {
      await setViewport(w, h);
      const ex = await ev(`(() => {
        const vw = window.innerWidth, vh = window.innerHeight;
        return {
          ovX: document.documentElement.scrollWidth > vw + 1,
          hasPracticeTools: !!document.querySelector('.practice-tools'),
          hasHintBtn: !!document.querySelector('.practice-hint-btn'),
          hasHintTopic: !!document.querySelector('.hint-topic'),
          hasRunnerPractice: !!document.querySelector('.runner-practice'),
          topLeftSq: document.querySelector('.play svg.board rect[data-square]')?.getAttribute('data-square'),
        };
      })()`);
      checks++;
      if (ex.hasPracticeTools || ex.hasHintBtn || ex.hasHintTopic || ex.hasRunnerPractice) {
        fail(`Exam ${w}x${h}: leaked practice controls (${JSON.stringify(ex)})`);
      }
      if (ex.ovX) fail(`Exam ${w}x${h}: horizontal overflow`);
      if (ex.topLeftSq !== 'a8') fail(`Exam ${w}x${h}: orientation not white-below (${ex.topLeftSq})`);
    }

    if (errors.length) fail('browser console/page errors: ' + errors.join(' | '));
    console.log(`  ${checks} viewport/state checks (${failures} failures) across Steps 1-5 x nl/en/de/ru x 6 viewports x 6 states (+ long-prompt + Exam isolation), ${errors.length} console errors`);
    ws.close();
  }
} finally {
  for (const p of procs) { try { p.kill('SIGKILL'); } catch {} }
}

process.exit(failures === 0 ? 0 : 1);
