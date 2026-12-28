#!/usr/bin/env node
// Browser regression tests for the Openings trainer (invoked by scripts/verify.mjs):
//  1) Drill scoring: 0 mistakes + hint used -> separate "hint used" result, line NOT completed;
//     0 mistakes + 0 hints -> completed; mistakes -> mistakes result. All 4 languages.
//  2) Drill wrong-move feedback says "not the move in this line" (all 4 languages).
//  3) Mobile geometry: whole Openings board above the fold on 320/375/390/430 portrait + landscape,
//     all 4 languages, zero horizontal overflow (catalog + trainer).
//  4) No regression of exam / practice layout: board geometry + overflow compared with the reviewed commit 5288bdf.
// Requires a production build in dist/ (npm run build) and Google Chrome / Chromium.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
const fail = (msg) => { failures++; console.log('  FAIL ' + msg); };

const openings = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/data/openings.json'), 'utf8'));
const puzzles = new Map(JSON.parse(fs.readFileSync(path.join(rootDir, 'src/data/puzzles.json'), 'utf8')).map(p => [p.id, p]));
const { Chess } = await import(path.join(rootDir, 'node_modules/chess.js/dist/esm/chess.js'));

// ---------- 1a) pure drill scoring logic ----------
const BASELINE_REF = process.env.OPENINGS_BASELINE_REF || '5288bdf';
console.log('9) Openings regression tests (drill hint scoring, mobile board geometry, exam/practice layout)');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openings-drill-'));
  const src = fs.readFileSync(path.join(rootDir, 'src/lib/openingsDrill.ts'), 'utf8');
  fs.writeFileSync(path.join(tmp, 'openingsDrill.mjs'), stripTypeScriptTypes(src));
  const d = await import(path.join(tmp, 'openingsDrill.mjs'));
  const cases = [
    [0, false, 'clean', true],
    [0, true, 'hint', false],
    [1, false, 'mistakes', false],
    [2, true, 'mistakes', false],
  ];
  for (const [m, h, want, completed] of cases) {
    const got = d.drillResult(m, h);
    if (got !== want) fail(`drillResult(${m}, ${h}) = ${got}, expected ${want}`);
    if (d.drillMarksCompleted(m, h) !== completed) fail(`drillMarksCompleted(${m}, ${h}) != ${completed}`);
  }
  if (d.drillResultKey('hint') !== 'openings_doneWithHint') fail('hint result must use openings_doneWithHint');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('  drill scoring logic: clean only with 0 mistakes and no hints; hint-only -> hint result');
}

// ---------- expected localized strings ----------
const trSrc = fs.readFileSync(path.join(rootDir, 'src/i18n/translations.ts'), 'utf8');
function dict(name) {
  const m = trSrc.match(new RegExp(`const ${name}(?::[^=]+)? = \\{([\\s\\S]*?)\\n\\};`));
  const out = {};
  for (const line of m[1].split('\n')) {
    const km = line.match(/^\s*([A-Za-z0-9_]+):\s*(['"])(.*)\2,\s*$/);
    if (km) out[km[1]] = km[3];
  }
  return out;
}
const T = { nl: dict('nl'), en: dict('en'), de: dict('de'), ru: dict('ru') };
for (const l of ['nl', 'en', 'de', 'ru']) {
  for (const k of ['openings_doneWithHint', 'openings_retryNoHint', 'openings_wrongDrill', 'openings_drillHint']) {
    if (!T[l][k]) fail(`${l}: missing ${k}`);
  }
  if (/0 mistake|0 fout|0 Fehler|ошибк/i.test(T[l].openings_doneWithHint || '')) fail(`${l}: hint result mentions mistakes`);
}

// ---------- browser ----------
const chromeBin = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && fs.existsSync(p));
const extraChromeFlags = process.env.CHROME_FLAGS ? JSON.parse(process.env.CHROME_FLAGS) : [];
if (!chromeBin) { fail('Chrome/Chromium not found for browser regression tests'); }
if (!fs.existsSync(path.join(rootDir, 'dist/index.html'))) fail('dist/ missing — run npm run build before npm run verify');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUrl(url, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const r = await fetch(url); if (r.ok) return; } catch {} await sleep(200); }
  throw new Error('timeout ' + url);
}

function serve(dir, port) {
  const code = `
    const http = require('http'), fs = require('fs'), path = require('path');
    const root = process.argv[1]; const port = Number(process.argv[2]);
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
    http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      let f = path.join(root, p);
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html');
      res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    }).listen(port, '127.0.0.1');
  `;
  return spawn(process.execPath, ['-e', code, dir, String(port)], { stdio: 'ignore' });
}

class Page {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.errors = []; this.dialogs = []; this.acceptDialog = false; }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async ev(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS exception: ' + (r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails)));
    return r.result.value;
  }
  async viewport(w, h) { await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: Math.min(w, h) <= 480 }); await sleep(160); }
  async clickSquare(sq) {
    const b = await this.ev(`(() => { const el = document.querySelector('.board-wrap [data-square="${sq}"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!b) throw new Error('square not found ' + sq);
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await sleep(50);
  }
  async setLang(lang) {
    await this.ev(`Array.from(document.querySelectorAll('.lang-btn')).find(b => b.textContent.trim() === '${lang.toUpperCase()}')?.click()`);
    await sleep(80);
  }
}

const procs = [];
let page;
try {
  if (chromeBin && fs.existsSync(path.join(rootDir, 'dist/index.html'))) {
    const PORT = 4193, CDP = 9243;
    const srv = serve(path.join(rootDir, 'dist'), PORT); procs.push(srv);
    const chrome = spawn(chromeBin, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', ...extraChromeFlags, `--remote-debugging-port=${CDP}`, `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-openings-'))}`, 'about:blank'], { stdio: 'ignore' });
    procs.push(chrome);
    await waitUrl(`http://127.0.0.1:${PORT}/`);
    await waitUrl(`http://127.0.0.1:${CDP}/json/list`);
    const targets = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json();
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    page = new Page(ws);
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && page.pending.has(m.id)) { const p = page.pending.get(m.id); page.pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
      else if (m.method === 'Page.javascriptDialogOpening') { page.dialogs.push(m.params.message); void page.send('Page.handleJavaScriptDialog', { accept: page.acceptDialog }).catch(e => fail('dialog handling: ' + e.message)); }
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') page.errors.push(m.params.args.map((a) => a.value || a.description).join(' '));
      else if (m.method === 'Runtime.exceptionThrown') page.errors.push(m.params.exceptionDetails?.exception?.description || 'exception');
    };
    await page.send('Page.enable'); await page.send('Runtime.enable');
    const base = `http://127.0.0.1:${PORT}/`;

    const openCatalog = async (lang) => {
      await page.viewport(1280, 900);
      await page.send('Page.navigate', { url: base }); await sleep(600);
      await page.ev(`localStorage.clear(); localStorage.setItem('stappen-exam:lang', '${lang}')`);
      await page.send('Page.reload'); await sleep(600);
      await page.ev(`document.querySelectorAll('.header-nav button')[1].click()`); await sleep(200);
    };
    const openCard = async (title, mode, side = 'w') => {
      await page.ev(`(() => { const c = Array.from(document.querySelectorAll('.opening-card')).find(c => c.querySelector('h2')?.textContent.trim() === ${JSON.stringify(title)}); if (!c) throw new Error('card not found: ' + ${JSON.stringify(title)}); const btn = c.querySelector('[data-side="' + ${JSON.stringify(side)} + '"]'); if (!btn) throw new Error('side button not found: ' + ${JSON.stringify(side)}); btn.click(); })()`);
      await sleep(550);
      if (mode === 'drill') {
        await page.ev(`document.querySelectorAll('.opening-mode-toggle button')[1]?.click()`);
        await sleep(550);
      }
    };
    const waitPlayer = async () => {
      for (let i = 0; i < 40; i++) {
        const s = await page.ev(`(() => { const st = document.querySelector('.opening-status')?.textContent || ''; return st; })()`);
        if (!/Opponent|Tegenstander|Gegner|Соперник|соперник/i.test(s)) return;
        await sleep(100);
      }
    };

    // Play a whole line through the board. side 'w' -> Italian Game line 1.
    const italian = openings.find((o) => o.id === 'italian');
    const line = italian.sides.w[0];
    const playLine = async ({ hintOnFirst = false, wrongFirst = false } = {}) => {
      const c = new Chess();
      let hinted = false, wronged = false, wrongText = null;
      for (let i = 0; i < line.moves.length; i++) {
        const san = line.moves[i].san;
        if (c.turn() === 'w') {
          await waitPlayer();
          if (wrongFirst && !wronged) {
            wronged = true;
            const alt = c.moves({ verbose: true }).find((m) => m.san !== san && m.san !== san.replace(/[+#]/, ''));
            await page.clickSquare(alt.from); await page.clickSquare(alt.to); await sleep(120);
            wrongText = await page.ev(`document.querySelector('.opening-status')?.textContent?.trim()`);
          }
          if (hintOnFirst && !hinted) {
            hinted = true;
            await page.ev(`Array.from(document.querySelectorAll('.drill-hint-btn'))[0]?.click()`);
            await sleep(80);
          }
          const mv = new Chess(c.fen()); const m = mv.move(san);
          await page.clickSquare(m.from); await page.clickSquare(m.to);
          await sleep(120);
        }
        c.move(san);
        if (c.turn() !== 'w') await sleep(480);
      }
      await sleep(700);
      const status = await page.ev(`document.querySelector('.opening-status')?.textContent?.trim()`);
      const stored = JSON.parse((await page.ev(`localStorage.getItem('stappen-exam:openings:v1')`)) || '{"completedLines":[]}');
      return { status, completed: stored.completedLines || [], wrongText };
    };

    for (const lang of ['nl', 'en', 'de', 'ru']) {
      // hint used, no mistakes
      await openCatalog(lang);
      const instr = await (async () => { await openCard(italian.title[lang], 'drill'); return page.ev(`document.querySelector('.drill-info-box .why-box-text')?.textContent?.trim()`); })();
      if (instr !== T[lang].openings_drillHint) fail(`${lang}: drill instructions mismatch: ${instr}`);
      const hintRun = await playLine({ hintOnFirst: true, wrongFirst: true });
      if (hintRun.wrongText !== T[lang].openings_wrongDrill) fail(`${lang}: drill wrong-move feedback "${hintRun.wrongText}" != "${T[lang].openings_wrongDrill}"`);
      // wrongFirst adds a mistake, so redo hint-only run separately
      await openCatalog(lang);
      await openCard(italian.title[lang], 'drill');
      const h = await playLine({ hintOnFirst: true });
      if (h.status !== T[lang].openings_doneWithHint) fail(`${lang}: hint-used drill result "${h.status}" != "${T[lang].openings_doneWithHint}"`);
      if (h.completed.includes(line.id)) fail(`${lang}: hint-used drill marked ${line.id} completed`);
      const retry = await page.ev(`Array.from(document.querySelectorAll('.opening-controls button')).map(b => b.textContent.trim()).join(' | ')`);
      if (!retry.includes(T[lang].openings_retryNoHint)) fail(`${lang}: retry-without-hints button missing (${retry})`);

      // mistakes run (no hint)
      await openCatalog(lang);
      await openCard(italian.title[lang], 'drill');
      const mres = await playLine({ wrongFirst: true });
      const expMist = T[lang].openings_doneWithMistakes.replace('{n}', '1');
      if (mres.status !== expMist) fail(`${lang}: mistakes drill result "${mres.status}" != "${expMist}"`);
      if (mres.completed.includes(line.id)) fail(`${lang}: drill with mistakes marked completed`);

      // clean run
      await openCatalog(lang);
      await openCard(italian.title[lang], 'drill');
      const clean = await playLine();
      if (clean.status !== T[lang].openings_doneClean) fail(`${lang}: clean drill result "${clean.status}" != "${T[lang].openings_doneClean}"`);
      if (!clean.completed.includes(line.id)) fail(`${lang}: clean drill did not mark ${line.id} completed`);
      console.log(`  ${lang}: hint-used -> "${h.status}" (not completed); mistakes -> not completed; clean -> completed; wrong move -> "${hintRun.wrongText}"`);
    }

    // ---------- exam exit guard (Issue #14) ----------
    const examSnapshot = () => page.ev(`(() => {const r=document.querySelector('.runner'); return r ? [r.getAttribute('data-puzzle-id'),document.querySelector('.play-meta>span')?.textContent,document.querySelector('svg.board')?.innerHTML] : null;})()`);
    for (const lang of ['nl', 'en', 'de', 'ru']) for (const timed of [false, true]) {
      await openCatalog(lang);
      await page.ev(`document.querySelectorAll('.header-nav button')[0].click(); document.querySelector('.step-card[data-step="1"] .btn-primary')?.click()`);
      await sleep(150);
      // React may batch the two DOM actions; ensure setup is present before proceeding.
      if (!await page.ev(`!!document.querySelector('button[role=radio]')`)) { await page.ev(`document.querySelector('.step-card[data-step="1"] .btn-primary').click()`); await sleep(120); }
      await page.ev(`document.querySelectorAll('button[role=radio]')[${timed ? 1 : 0}].click()`); await sleep(60);
      await page.ev(`document.querySelector('main .row .btn-primary').click()`); await sleep(600);
      const pid = await page.ev(`document.querySelector('.runner')?.getAttribute('data-puzzle-id')`);
      const puzzle = puzzles.get(pid);
      if (!puzzle) { fail(`${lang} exam guard: missing first puzzle`); continue; }
      const uci = puzzle.moves[1]; await page.clickSquare(uci.slice(0,2)); await page.clickSquare(uci.slice(2,4)); await sleep(250);
      await page.ev(`document.querySelector('.play-bottom button.btn-primary').click()`); await sleep(600);
      const before = await examSnapshot();
      if (!before) { fail(`${lang} exam guard: no active second puzzle`); continue; }
      page.acceptDialog = false;
      for (const expr of ["document.querySelectorAll('.header-nav button')[1].click()", "document.querySelectorAll('.header-nav button')[0].click()", "document.querySelectorAll('.header-nav button')[2].click()", "document.querySelector('.brand').click()", "document.querySelector('.play-title>.link-btn').click()"]) {
        page.dialogs = [];
        await page.ev(expr); await sleep(70);
        if (page.dialogs.length !== 1 || page.dialogs[0] !== T[lang].play_quitConfirm) fail(`${lang} timed=${timed}: missing localized exit confirmation`);
        if (JSON.stringify(await examSnapshot()) !== JSON.stringify(before)) fail(`${lang} timed=${timed}: cancel changed active exam`);
      }
      page.dialogs = []; await page.setLang(lang === 'ru' ? 'en' : 'ru');
      const switched = await examSnapshot();
      if (page.dialogs.length || !switched || switched[0] !== before[0] || switched[2] !== before[2]) fail(`${lang}: language switch disturbed exam`);
      await page.setLang(lang);
      if (timed) {
        const timer = await page.ev(`document.querySelector('.timer')?.textContent`); await sleep(1100);
        if (!timer || timer === await page.ev(`document.querySelector('.timer')?.textContent`)) fail(`${lang}: timer stopped after cancel`);
      }
      page.acceptDialog = true; page.dialogs = [];
      await page.ev(`document.querySelectorAll('.header-nav button')[1].click()`); await sleep(120);
      if (page.dialogs.length !== 1 || !await page.ev(`!!document.querySelector('.opening-card')`)) fail(`${lang}: confirmed navigation did not exit`);
      const saved = await page.ev(`JSON.parse(localStorage.getItem('stappen-exam:progress:v1') || '{"exams":[]}').exams.length`);
      if (saved !== 0) fail(`${lang}: abandoned exam written to history`);
      page.acceptDialog = false;
      console.log(`  exam exit ${lang} timed=${timed}: cancel preserved position, confirmation exited, no false history`);
    }

    // ---------- 2b) Unified catalog (#19): 1 card per opening, both visible W/B buttons, popularity order, traps in W/B filters, legacy progress ----------
    {
      await openCatalog('en');
      const expectedMain = ['sicilian', 'italian', 'caro-kann', 'french', 'london', 'queens-gambit', 'scotch', 'petrov', 'slav'];
      const allCards = await page.ev(`Array.from(document.querySelectorAll('.opening-card')).map(c => ({ id: c.getAttribute('data-opening-id'), hasW: !!c.querySelector('[data-side="w"]'), hasB: !!c.querySelector('[data-side="b"]') }))`);
      if (JSON.stringify(allCards.map(c => c.id)) !== JSON.stringify(expectedMain)) {
        fail('catalog All order mismatch: ' + JSON.stringify(allCards.map(c => c.id)));
      }
      if (allCards.some(c => !c.hasW || !c.hasB)) {
        fail('main opening card missing visible Play as White or Play as Black button');
      }
      const trapTags = await page.ev(`Array.from(document.querySelectorAll('.trap-tag')).map(t => t.getAttribute('data-trap-id') + ':' + t.getAttribute('data-side'))`);
      if (!trapTags.includes('trap-scholars-mate:b') || !trapTags.includes('trap-legals-mate:w') || !trapTags.includes('trap-legals-mate:b') || trapTags.length !== 3) {
        fail('expected Scholar(b) + Legal(w,b) in separate traps section, got: ' + JSON.stringify(trapTags));
      }
      // White filter must include White traps (Legal's Mate) and NOT Black-only traps (Scholar's Mate)
      await page.ev(`document.querySelectorAll('.openings-filters button')[1].click()`); await sleep(150);
      const whiteIds = await page.ev(`Array.from(document.querySelectorAll('.opening-card')).map(c => c.getAttribute('data-opening-id'))`);
      if (!whiteIds.includes('trap-legals-mate') || whiteIds.includes('trap-scholars-mate') || whiteIds.length !== 10) {
        fail('White filter traps mismatch: ' + JSON.stringify(whiteIds));
      }
      // Black filter must include Black traps (Scholar's Mate AND Legal's Mate Black defense)
      await page.ev(`document.querySelectorAll('.openings-filters button')[2].click()`); await sleep(150);
      const blackIds = await page.ev(`Array.from(document.querySelectorAll('.opening-card')).map(c => c.getAttribute('data-opening-id'))`);
      if (!blackIds.includes('trap-scholars-mate') || !blackIds.includes('trap-legals-mate') || blackIds.length !== 11) {
        fail('Black filter traps mismatch: ' + JSON.stringify(blackIds));
      }
      // Legacy progress preservation: seed trap-fl-sac + def-italian-bc5 in localStorage and verify Italian card reflects 2 / 8 completed
      await page.ev(`localStorage.setItem('stappen-exam:openings:v1', JSON.stringify({ version: 1, completedLines: ['trap-fl-sac', 'def-italian-bc5'], studiedLines: ['trap-fld-polerio'] }))`);
      await page.send('Page.reload'); await sleep(500);
      await page.ev(`document.querySelectorAll('.header-nav button')[1].click()`); await sleep(200);
      const itProg = await page.ev(`document.querySelector('.opening-card[data-opening-id="italian"] .opening-prog-row')?.textContent?.trim()`);
      if (!itProg || !itProg.includes('2 / 8')) {
        fail('legacy progress not reflected on unified Italian card: ' + itProg);
      }
      console.log('  unified catalog (#19): 9 main cards in exact popularity order with visible W/B buttons, traps shown in W/B filters, legacy progress preserved (' + itProg + ')');
    }

    // ---------- 3) mobile geometry ----------
    const vps = [[320, 568], [568, 320], [375, 667], [667, 375], [390, 844], [844, 390], [430, 932], [932, 430]];
    const metrics = [];
    for (const lang of ['nl', 'en', 'de', 'ru']) {
      await openCatalog(lang);
      for (const [w, h] of vps) {
        await page.viewport(w, h);
        const cat = await page.ev(`({ ov: document.documentElement.scrollWidth > innerWidth, clipped: Array.from(document.querySelectorAll('.header button')).some(b => { const r = b.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }) })`);
        if (cat.ov || cat.clipped) fail(`${lang} ${w}x${h}: catalog overflow/clipped header`);
        if (w <= 640) {
          const aligned = await page.ev(`(() => { const header = document.querySelector('.header').getBoundingClientRect(); const language = document.querySelector('.lang-switch').getBoundingClientRect(); const brand = document.querySelector('.brand-wrap').getBoundingClientRect(); const nav = document.querySelector('.header-nav').getBoundingClientRect(); return language.right >= header.right - 16 && language.left >= brand.right - 1 && nav.top >= Math.max(brand.bottom, language.bottom) - 1; })()`);
          if (!aligned) fail(`${lang} ${w}x${h}: language selector must stay right of the brand and navigation below`);
        }
      }
      await page.viewport(1280, 900);
      await openCard(italian.title[lang], 'study');
      for (const [w, h] of vps) {
        await page.viewport(w, h);
        const m = await page.ev(`(() => { const b = document.querySelector('.opening-trainer .board-wrap').getBoundingClientRect(); return { top: Math.round(b.top + scrollY), bottom: Math.round(b.bottom + scrollY), vh: innerHeight, ov: document.documentElement.scrollWidth > innerWidth, clipped: Array.from(document.querySelectorAll('.header button')).some(x => { const r = x.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }), trunc: Array.from(document.querySelectorAll('.opening-trainer-title, .opening-line-tab')).some(e => getComputedStyle(e).textOverflow === 'ellipsis') }; })()`);
        metrics.push({ lang, vp: `${w}x${h}`, ...m });
        if (m.ov || m.clipped) fail(`${lang} ${w}x${h}: trainer overflow/clipped header`);
        if (m.bottom > m.vh) fail(`${lang} ${w}x${h}: board bottom ${m.bottom} > viewport ${m.vh}`);
        if (m.trunc) fail(`${lang} ${w}x${h}: title/line tab truncated`);
      }
    }
    for (const vp of ['375x667', '320x568', '667x375', '568x320']) {
      const rows = metrics.filter((m) => m.vp === vp).map((m) => `${m.lang} ${m.top}/${m.bottom}`);
      console.log(`  board top/bottom ${vp}: ${rows.join(', ')}`);
    }
    console.log(`  mobile geometry: ${metrics.length} checks (4 langs × 8 viewports), all boards fully above the fold, 0 overflow`);

    // ---------- 3b) Drill Hint reachable without scrolling on iPhone (Issue #18 follow-up) ----------
    let hintChecks = 0;
    for (const lang of ['nl', 'en', 'de', 'ru']) {
      for (const card of [italian, openings.find((o) => o.id === 'queens-gambit'), openings.find((o) => o.id === 'sicilian')]) {
        await openCatalog(lang);
        await openCard(card.title[lang], 'drill', card.id === 'italian' ? 'w' : 'b');
        for (const [w, h] of [[390, 844], [320, 568], [402, 874]]) {
          await page.viewport(w, h);
          const m = await page.ev(`(() => { const hs = Array.from(document.querySelectorAll('.drill-hint-btn')); const b = document.querySelector('.opening-trainer .board-wrap').getBoundingClientRect(); const r = hs[0]?.getBoundingClientRect(); return { n: hs.length, top: r ? r.top + scrollY : null, bottom: r ? r.bottom + scrollY : null, boardTop: b.top + scrollY, nav: !!document.querySelector('.study-nav'), arrows: document.querySelectorAll('.opening-trainer .board [data-arrow-from]').length, vh: innerHeight, sy: scrollY, ov: document.documentElement.scrollWidth > innerWidth }; })()`);
          hintChecks++;
          const tag = `drill hint ${lang} ${card.id} ${w}x${h}`;
          if (m.n !== 1) fail(`${tag}: expected exactly one Hint button, found ${m.n}`);
          else {
            if (m.bottom > m.vh + 0.5 || m.top < -0.5) fail(`${tag}: Hint button ${Math.round(m.top)}-${Math.round(m.bottom)} not fully within viewport ${m.vh}`);
            if (m.bottom > m.boardTop + 0.5) fail(`${tag}: Hint button is not above the board`);
          }
          if (m.nav) fail(`${tag}: Study navigation visible in Drill`);
          if (m.arrows) fail(`${tag}: Drill arrow shown without Hint`);
          if (m.ov) fail(`${tag}: horizontal overflow`);
        }
      }
    }
    console.log(`  drill Hint placement: ${hintChecks} checks (4 langs × 3 cards × 390x844/320x568/402x874), single Hint above the board and fully visible without scrolling`);

    // ---------- 4) exam / practice layout vs origin/main ----------
    const measurePlay = async (p, url) => {
      const out = {};
      for (const [w, h] of [[320, 568], [375, 667], [390, 844], [1280, 900]]) {
        await p.viewport(1280, 900);
        await p.send('Page.navigate', { url }); await sleep(600);
        await p.ev(`localStorage.clear(); localStorage.setItem('stappen-exam:lang','en')`);
        await p.send('Page.reload'); await sleep(600);
        await p.viewport(w, h);
        // exam
        await p.ev(`document.querySelector('.step-card[data-step="1"] .btn-primary').click()`); await sleep(200);
        await p.ev(`(() => { const b = Array.from(document.querySelectorAll('main button.btn-primary')).pop(); b.click(); })()`); await sleep(900);
        const exam = await p.ev(`(() => { const b = document.querySelector('.play .board-wrap'); if (!b) return null; const r = b.getBoundingClientRect(); const hr = document.querySelector('.header').getBoundingClientRect(); const m = document.querySelector('.play'); return [Math.round(r.width), Math.round(r.height), Math.round(r.left), Math.round(hr.height), getComputedStyle(m).padding, document.documentElement.scrollWidth > innerWidth]; })()`);
        // practice
        await p.send('Page.navigate', { url }); await sleep(600);
        await p.viewport(w, h);
        await p.ev(`document.querySelector('.step-card[data-step="1"] .btn-secondary').click()`); await sleep(200);
        await p.ev(`(() => { const b = Array.from(document.querySelectorAll('main button.btn-primary')).pop(); b.click(); })()`); await sleep(900);
        const practice = await p.ev(`(() => { const b = document.querySelector('.play .board-wrap'); if (!b) return null; const r = b.getBoundingClientRect(); const hr = document.querySelector('.header').getBoundingClientRect(); const m = document.querySelector('.play'); return [Math.round(r.width), Math.round(r.height), Math.round(r.left), Math.round(hr.height), getComputedStyle(m).padding, document.documentElement.scrollWidth > innerWidth]; })()`);
        out[`${w}x${h}`] = { exam, practice };
      }
      return out;
    };
    const current = await measurePlay(page, base);

    // baseline: origin/main built in a temp git worktree
    let baseline = null;
    const baselineDir = process.env.OPENINGS_BASELINE_DIR;
    if (baselineDir) {
      const bsrv = serve(path.resolve(baselineDir), 4194);
      procs.push(bsrv);
      await waitUrl('http://127.0.0.1:4194/');
      baseline = await measurePlay(page, 'http://127.0.0.1:4194/');
    } else {
    const wt = fs.mkdtempSync(path.join(os.tmpdir(), 'stappen-main-'));
    fs.rmSync(wt, { recursive: true, force: true });
    const g1 = spawnSync('git', ['worktree', 'add', '--detach', wt, BASELINE_REF], { cwd: rootDir, encoding: 'utf8' });
    if (g1.status === 0) {
      try {
        fs.symlinkSync(path.join(rootDir, 'node_modules'), path.join(wt, 'node_modules'), 'dir');
        const bld = spawnSync('npx', ['vite', 'build'], { cwd: wt, encoding: 'utf8' });
        if (bld.status !== 0) fail(`baseline ${BASELINE_REF} build failed`);
        else {
          const BPORT = 4194;
          const bsrv = serve(path.join(wt, 'dist'), BPORT);
          procs.push(bsrv);
          await waitUrl(`http://127.0.0.1:${BPORT}/`);
          baseline = await measurePlay(page, `http://127.0.0.1:${BPORT}/`);
        }
      } finally {
        spawnSync('git', ['worktree', 'remove', '--force', wt], { cwd: rootDir });
      }
    } else {
      console.log(`  note: ${BASELINE_REF} baseline unavailable; checking exam/practice board presence and overflow`);
    }
    }
    let layoutSame = true;
    if (baseline) {
      for (const vp of Object.keys(current)) {
        for (const kind of ['exam', 'practice']) {
          const a = current[vp][kind];
          const b = baseline[vp][kind];
          if (!a || !b) { layoutSame = false; fail(`${kind} board not found at ${vp}`); }
          else if (a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2] || a[3] > b[3] || a[4] !== b[4] || a[5]) {
            layoutSame = false; fail(`${kind} layout regressed at ${vp}: now ${JSON.stringify(a)}, ${BASELINE_REF} ${JSON.stringify(b)}`);
          }
        }
      }
      if (layoutSame) console.log(`  exam/practice board dimensions and padding unchanged, header no taller and no overflow vs ${BASELINE_REF} at 320x568, 375x667, 390x844, 1280x900`);
    } else {
      for (const vp of Object.keys(current)) for (const kind of ['exam', 'practice']) {
        if (!current[vp][kind]) fail(`${kind} board not found at ${vp}`);
        else if (current[vp][kind][5]) fail(`${kind} horizontal overflow at ${vp}`);
      }
    }

    if (page.errors.length) fail('console/page errors: ' + page.errors.join(' | '));
    else console.log('  0 console/page errors');
  }
} catch (e) {
  fail('browser regression crashed: ' + (e && e.stack || e));
} finally {
  for (const p of procs) { try { p.kill('SIGKILL'); } catch {} }
}

console.log(failures === 0 ? '  openings regression tests passed' : `  ${failures} openings regression failure(s)`);
process.exit(failures === 0 ? 0 : 1);
