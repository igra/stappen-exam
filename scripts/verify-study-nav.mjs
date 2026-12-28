#!/usr/bin/env node
// Regression tests for Issue #18: Study move navigation (Previous / Next / Start + clickable move strip),
// Study -> Drill reset without spoilers, Drill Hint reachable above the board on phones, short-phone board fit.
// Uses free ephemeral ports with --bypass-lock. Requires dist/ (npm run build) and Chrome/Chromium.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
const fail = (msg) => { failures++; console.log('  FAIL ' + msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const openings = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/data/openings.json'), 'utf8')).flatMap(o => Object.entries(o.sides).map(([side, lines]) => ({ ...o, side, lines }))); 
const { Chess } = await import(path.join(rootDir, 'node_modules/chess.js/dist/esm/chess.js'));
const LANGS = ['nl', 'en', 'de', 'ru'];

const trSrc = fs.readFileSync(path.join(rootDir, 'src/i18n/translations.ts'), 'utf8');
function dict(name) {
  const m = trSrc.match(new RegExp('const ' + name + '(?::[^=]+)? = \\{([\\s\\S]*?)\\n\\};'));
  const out = {};
  for (const line of m[1].split('\n')) {
    const km = line.match(/^\s*([A-Za-z0-9_]+):\s*(['"])(.*)\2,\s*$/);
    if (km) out[km[1]] = km[3];
  }
  return out;
}
const T = Object.fromEntries(LANGS.map((l) => [l, dict(l)]));
const NAV_KEYS = ['openings_navLabel', 'openings_navStart', 'openings_navPrev', 'openings_navNext', 'openings_navGoToMove', 'openings_navStartPosition', 'openings_navAfterMove'];

function freePort() {
  return new Promise((res, rej) => { const s = net.createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
}
async function waitUrl(url, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const r = await fetch(url); if (r.ok) return; } catch {} await sleep(200); }
  throw new Error('timeout ' + url);
}
function fenAt(line, ply) { const c = new Chess(); for (let i = 0; i < ply; i++) c.move(line.moves[i].san); return c.fen(); }
function moveAt(line, ply) { const c = new Chess(); for (let i = 0; i < ply; i++) c.move(line.moves[i].san); const m = c.move(line.moves[ply].san); return { from: m.from, to: m.to }; }
const isLearner = (op, i) => (op.side === 'w' ? i % 2 === 0 : i % 2 === 1);
// Expected explanation at a ply: learner to move -> idea of the upcoming learner move; otherwise -> idea of the
// learner move that led here; Black openings at the starting position -> idea of Black's first move.
function expectedWhy(op, line, ply, lang) {
  if (ply < line.moves.length && isLearner(op, ply)) return line.moves[ply].why[lang];
  for (let i = ply - 1; i >= 0; i--) if (isLearner(op, i) && line.moves[i].why) return line.moves[i].why[lang];
  if (ply === 0 && op.side === 'b') return line.moves[1].why[lang];
  return null;
}

console.log('11) Study move navigation (Issue #18)');
for (const l of LANGS) for (const k of NAV_KEYS) if (!T[l][k] || !T[l][k].trim()) fail(l + ': missing translation ' + k);
if (failures === 0) console.log('  navigation labels present in nl/en/de/ru');

const chromeBin = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && fs.existsSync(p));
if (!chromeBin) fail('Chrome/Chromium not found');
if (!fs.existsSync(path.join(rootDir, 'dist/index.html'))) fail('dist/ missing — run npm run build first');

const procs = [];
try {
  if (chromeBin && fs.existsSync(path.join(rootDir, 'dist/index.html'))) {
    const PORT = await freePort();
    let CDP = await freePort();
    while (CDP === PORT) CDP = await freePort();
    const srv = spawn(path.join(rootDir, 'node_modules/.bin/vite'), ['preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'], { cwd: rootDir, stdio: 'ignore' });
    procs.push(srv);
    const chrome = spawn(chromeBin, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=' + CDP, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-nav-')), 'about:blank'], { stdio: 'ignore' });
    procs.push(chrome);
    await waitUrl('http://127.0.0.1:' + PORT + '/');
    await waitUrl('http://127.0.0.1:' + CDP + '/json/list');
    const targets = await (await fetch('http://127.0.0.1:' + CDP + '/json/list')).json();
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pending = new Map(); const errors = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value || a.description).join(' '));
      else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || 'exception');
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error('JS exception: ' + (r.exceptionDetails.exception?.description || '')); return r.result.value; };
    const viewport = async (w, h) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: Math.min(w, h) <= 480 }); await sleep(160); };
    const clickSquare = async (sq) => {
      const b = await ev('(() => { const el = document.querySelector(\'.board-wrap [data-square="' + sq + '"]\'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()');
      if (!b) throw new Error('square not found ' + sq);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
      await sleep(60);
    };
    const setLang = async (lang) => { await ev("Array.from(document.querySelectorAll('.lang-btn')).find(b => b.textContent.trim() === '" + lang.toUpperCase() + "')?.click()"); await sleep(120); };
    const base = 'http://127.0.0.1:' + PORT + '/';
    const openCatalog = async (lang) => {
      await viewport(1280, 900);
      const waitHeader = async () => {
        for (let i = 0; i < 80; i++) {
          try { if (await ev("document.querySelectorAll('.header-nav button').length >= 3")) return; } catch {}
          await sleep(100);
        }
        throw new Error('header did not load');
      };
      await send('Page.navigate', { url: base }); await sleep(100); await waitHeader();
      await ev("localStorage.clear(); localStorage.setItem('stappen-exam:lang', '" + lang + "')");
      await send('Page.reload'); await sleep(100); await waitHeader();
      await ev("document.querySelectorAll('.header-nav button')[1].click()"); await sleep(200);
    };
    const openCard = async (opening, lang, mode) => {
      const ok = await ev(`(() => { const c = document.querySelector('[data-opening-id="${opening.id}"]'); const b = c?.querySelector('[data-side="${opening.side}"]'); if (!b) return false; b.click(); return true; })()`);
      if (!ok) throw new Error('card not found ' + opening.id + ' ' + lang);
      await sleep(500);
      if (mode === 'drill') { await ev("document.querySelectorAll('.opening-mode-toggle button')[1].click()"); await sleep(500); }
      await waitPlayer();
    };
    const waitPlayer = async () => {
      for (let i = 0; i < 50; i++) {
        const s = await ev("document.querySelector('.opening-status')?.textContent || ''");
        if (s && !/Opponent|Tegenstander|Gegner|Соперник|соперник/i.test(s)) return;
        await sleep(100);
      }
    };
    const state = () => ev("(() => { const q = (s) => document.querySelector(s); const R = (s) => { const e = q(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right }; };" +
      "const arrows = Array.from(document.querySelectorAll('.opening-trainer .board [data-arrow-from]')).map(g => g.getAttribute('data-arrow-from') + g.getAttribute('data-arrow-to'));" +
      "const hl = Array.from(document.querySelectorAll('.opening-trainer .board [data-highlight]')).map(r => r.getAttribute('data-highlight'));" +
      "const btn = (s) => { const b = q(s); return b ? { disabled: b.disabled, label: b.getAttribute('aria-label'), title: b.getAttribute('title'), text: b.textContent.trim() } : null; };" +
      "const hint = q('.drill-hint-btn');" +
      "return { mode: q('.opening-trainer')?.getAttribute('data-mode'), fen: q('.opening-trainer .board-wrap')?.getAttribute('data-fen'), ply: Number(q('.opening-trainer .board-wrap')?.getAttribute('data-ply'))," +
      " arrows, hl, status: q('.opening-status')?.textContent?.trim() || '', why: q('.why-box-text')?.textContent?.trim() || ''," +
      " nav: !!q('.study-nav'), navLabel: q('.study-nav')?.getAttribute('aria-label'), start: btn('.study-nav-start'), prev: btn('.study-nav-prev'), next: btn('.study-nav-next')," +
      " pills: Array.from(document.querySelectorAll('.moves-strip .mv-btn')).length, moveList: !!q('.moves-box')," +
      " hintButtons: Array.from(document.querySelectorAll('button')).filter(b => b.classList.contains('drill-hint-btn') || (b.closest('.opening-controls') && /^(Hint|Подсказка|Hinweis)$/.test(b.textContent.trim()))).length," +
      " hint: hint ? R('.drill-hint-btn') : null, hintTop: hint ? hint.getBoundingClientRect().top + scrollY : null," +
      " board: R('.opening-trainer .board-wrap'), navBox: R('.study-nav'), ov: document.documentElement.scrollWidth > innerWidth," +
      " orientTopLeft: q('.opening-trainer .board rect[data-square]')?.getAttribute('data-square')," +
      " progress: JSON.parse(localStorage.getItem('stappen-exam:openings:v1') || '{}') }; })()");
    const clickNav = async (sel) => { await ev("document.querySelector('" + sel + "')?.click()"); await sleep(120); };
    const clickPill = async (i) => { await ev("document.querySelector('.moves-strip [data-move-index=\"" + i + "\"]')?.click()"); await sleep(120); };

    const checkPly = async (op, line, ply, lang, where, opts = {}) => {
      const s = await state();
      const tag = op.id + ' ' + lang + ' ' + where + ' ply ' + ply;
      if (s.ply !== ply) fail(tag + ': data-ply ' + s.ply);
      if (s.fen !== fenAt(line, ply)) fail(tag + ': fen ' + s.fen + ' != ' + fenAt(line, ply));
      const why = expectedWhy(op, line, ply, lang);
      if (why && s.why !== why) fail(tag + ': why "' + s.why + '" != "' + why + '"');
      if (!s.nav) fail(tag + ': study nav missing');
      if (s.start?.disabled !== (ply === 0) || s.prev?.disabled !== (ply === 0)) fail(tag + ': Start/Prev disabled state wrong at ply ' + ply);
      if (s.next?.disabled !== (ply === line.moves.length)) fail(tag + ': Next disabled state wrong');
      if (s.start?.label !== T[lang].openings_navStart || s.prev?.label !== T[lang].openings_navPrev || s.next?.label !== T[lang].openings_navNext) fail(tag + ': nav aria-labels not localized: ' + JSON.stringify([s.start?.label, s.prev?.label, s.next?.label]));
      if (s.navLabel !== T[lang].openings_navLabel) fail(tag + ': nav group label "' + s.navLabel + '"');
      if (s.prev && !s.prev.text.includes(T[lang].openings_navPrev)) fail(tag + ': Prev text "' + s.prev.text + '"');
      if (s.next && !s.next.text.includes(T[lang].openings_navNext)) fail(tag + ': Next text "' + s.next.text + '"');
      const learnerTurn = ply < line.moves.length && isLearner(op, ply);
      if (learnerTurn) {
        const m = moveAt(line, ply);
        if (s.arrows.length !== 1 || s.arrows[0] !== m.from + m.to) fail(tag + ': guided arrow missing on learner-turn ply (' + JSON.stringify(s.arrows) + ')');
        if (!s.hl.includes(m.from)) fail(tag + ': source highlight missing');
      } else if (s.arrows.length) fail(tag + ': arrow shown on non-learner ply ' + JSON.stringify(s.arrows));
      const wantOrient = op.side === 'b' ? 'h1' : 'a8';
      if (s.orientTopLeft !== wantOrient) fail(tag + ': orientation ' + s.orientTopLeft);
      return s;
    };

    // ---------- 1) stepping through the whole line, both sides ----------
    for (const opId of ['italian', 'sicilian']) {
      const op = openings.find((o) => o.id === opId && o.side === (opId === 'italian' ? 'w' : 'b'));
      const line = op.lines[0];
      const n = line.moves.length;
      const lang = 'ru';
      await openCatalog(lang);
      await openCard(op, lang, 'study');
      const first = op.side === 'w' ? 0 : 1;
      await checkPly(op, line, first, lang, 'on load');
      let s = await state();
      if (s.pills !== n) fail(op.id + ': move strip has ' + s.pills + ' clickable moves, expected ' + n);
      // Start -> ply 0
      await clickNav('.study-nav-start');
      await checkPly(op, line, 0, lang, 'Start');
      await sleep(600);
      s = await state();
      if (s.ply !== 0) fail(op.id + ': opponent auto-reply moved away from Start (ply ' + s.ply + ')');
      // Next through every half-move to the end
      for (let p = 1; p <= n; p++) { await clickNav('.study-nav-next'); await checkPly(op, line, p, lang, 'Next'); }
      await sleep(500);
      s = await state();
      if (s.ply !== n) fail(op.id + ': ply changed after reaching the end');
      if (!(s.progress.studiedLines || []).includes(line.id)) fail(op.id + ': reaching the end in Study did not mark line studied');
      if ((s.progress.completedLines || []).includes(line.id)) fail(op.id + ': Study navigation marked Drill completion');
      // Prev back through every half-move to the start
      for (let p = n - 1; p >= 0; p--) { await clickNav('.study-nav-prev'); await checkPly(op, line, p, lang, 'Prev'); }
      // click individual move pills (position after that move)
      for (const i of [2, n - 1, 0, 5, 1]) { await clickPill(i); await checkPly(op, line, i + 1, lang, 'pill ' + i); }
      // language switch keeps the step and updates labels + explanation
      await clickPill(3);
      for (const l of ['en', 'de', 'nl', 'ru']) { await setLang(l); await checkPly(op, line, 4, l, 'language switch'); }
      await clickNav('.study-nav-start');
      for (const l of ['de', 'ru']) { await setLang(l); await checkPly(op, line, 0, l, 'language switch at start'); }
      await setLang('ru');
      // learner can still drag the guided move after navigating to a learner-turn ply
      const lp = op.side === 'w' ? 2 : 3;
      await clickPill(lp - 1);
      const m = moveAt(line, lp);
      await clickSquare(m.from); await clickSquare(m.to); await sleep(150);
      s = await state();
      if (s.ply !== lp + 1 || s.fen !== fenAt(line, lp + 1)) fail(op.id + ': dragging the guided move after navigation failed (ply ' + s.ply + ')');
      await sleep(700); await waitPlayer();
      s = await state();
      if (s.ply !== lp + 2) fail(op.id + ': opponent did not reply after a dragged move (ply ' + s.ply + ')');
      // manual stepping cancels a pending opponent auto-reply
      const m2 = moveAt(line, lp + 2);
      await clickSquare(m2.from); await clickSquare(m2.to);
      await clickNav('.study-nav-prev');
      const afterPrev = (await state()).ply;
      await sleep(800);
      s = await state();
      if (s.ply !== afterPrev) fail(op.id + ': pending opponent auto-reply overrode manual Prev (' + afterPrev + ' -> ' + s.ply + ')');
      console.log('  study ' + op.id + ' (' + op.side + '): Start/Next x' + n + '/Prev x' + n + '/pills, exact FEN + explanation at each ply, localized labels, language switch keeps step, drag still works, manual step cancels auto-reply');

      // ---------- 2) Study -> Drill reset ----------
      await clickNav('.study-nav-next'); await clickNav('.study-nav-next');
      await ev("document.querySelectorAll('.opening-mode-toggle button')[1].click()"); await sleep(600); await waitPlayer();
      s = await state();
      const dtag = 'Study -> Drill ' + op.id;
      if (s.mode !== 'drill') fail(dtag + ': mode ' + s.mode);
      if (s.ply !== first || s.fen !== fenAt(line, first)) fail(dtag + ': not reset to fresh line (ply ' + s.ply + ')');
      if (s.nav) fail(dtag + ': move navigation visible in Drill');
      if (s.moveList || s.pills) fail(dtag + ': move strip visible in Drill');
      if (s.arrows.length || s.hl.length) fail(dtag + ': arrow/highlight spoiler in Drill');
      if (s.hintButtons !== 0) fail(dtag + ': Drill Hint must not exist, found ' + s.hintButtons);
      if ((s.progress.completedLines || []).length) fail(dtag + ': Drill completed via Study navigation');
      console.log('  ' + dtag + ': fresh line at ply ' + first + ', no navigation/strip/arrows, no Hint button, no Drill completion');
    }

    // ---------- #37: position of the board must not change with move explanations ----------
    let stableChecks = 0;
    for (const lang of ['ru', 'de', 'nl', 'en']) for (const side of ['w', 'b']) {
      const op = openings.find(o => o.id === 'spanish' && o.side === side);
      if (!op) continue;
      await openCatalog(lang); await openCard(op, lang, 'study');
      const longest = op.lines.reduce((a, line, idx) => line.moves.length > op.lines[a].moves.length ? idx : a, 0);
      await ev(`document.querySelectorAll('.opening-line-tab')[${longest}]?.click()`); await sleep(500);
      for (const [w,h] of [[320,568],[390,844]]) {
        await viewport(w,h); await clickNav('.study-nav-start');
        const initial=(await state()).board;
        for (let i=1;i<=op.lines[longest].moves.length;i++) {
          await clickNav('.study-nav-next'); const s=await state(); stableChecks++;
          if (!s.board || !initial || Math.abs(s.board.top-initial.top)>1 || Math.abs(s.board.left-initial.left)>1 || Math.abs(s.board.right-initial.right)>1) fail(`board jumped ${lang}/${side}/${w} ply ${i}`);
        }
      }
    }
    console.log(`  board stability: ${stableChecks} move steps, fixed board while text changes`);

    // ---------- 3) geometry: all 23 color repertoires x 4 langs, Study + Drill ----------
    const vps = [[320, 568], [375, 667], [390, 844], [402, 874], [430, 932], [1280, 720], [1366, 768]];
    let checks = 0; const worst = {};
    for (const lang of LANGS) {
      for (const mode of ['study', 'drill']) {
        for (const op of openings) {
          await openCatalog(lang);
          await openCard(op, lang, mode);
          for (const [w, h] of vps) {
            await viewport(w, h);
            const s = await state();
            checks++;
            const tag = lang + ' ' + mode + ' ' + op.id + ' ' + w + 'x' + h;
            if (!s.board) { fail(tag + ': board missing'); continue; }
            if (s.board.bottom > h + 0.5) fail(tag + ': board bottom ' + Math.round(s.board.bottom) + ' > ' + h);
            if (s.ov) fail(tag + ': horizontal overflow');
            if (w < h && Math.abs((s.board.left + s.board.right) / 2 - w / 2) > 1.5) fail(tag + ': board is not centered');
            if (mode === 'study') {
              if (!s.nav) fail(tag + ': study nav missing');
              if (w === 320 && s.navBox && s.navBox.bottom > h + 0.5) fail(tag + ': study nav bottom ' + Math.round(s.navBox.bottom) + ' > ' + h);
              if (s.navBox && (s.navBox.left < -0.5 || s.navBox.right > w + 0.5)) fail(tag + ': study nav overflows horizontally');
            } else {
              if (s.nav) fail(tag + ': nav in Drill');
              if (s.hint || s.hintButtons) fail(tag + ': Drill Hint must not exist');
              if (s.arrows.length) fail(tag + ': Drill arrow without Hint');
            }
            const key = w + 'x' + h + ' ' + mode;
            worst[key] = Math.max(worst[key] || 0, Math.round(mode === 'drill' && s.hint ? Math.max(s.board.bottom, 0) : s.board.bottom));
          }
        }
      }
    }
    console.log('  geometry: ' + checks + ' checks (23 color repertoires x 4 langs x Study/Drill x 7 viewports): board bottom within viewport, 0 overflow, Study nav present, no Drill Hint');
    console.log('  worst board bottom: ' + Object.entries(worst).map(([k, v]) => k + '=' + v).join(', '));
    if (errors.length) fail('console/page errors: ' + errors.join(' | ')); else console.log('  0 console/page errors');
  }
} catch (e) {
  fail('study-nav regression crashed: ' + (e && e.stack || e));
} finally {
  for (const p of procs) { try { p.kill('SIGKILL'); } catch {} }
}
console.log(failures === 0 ? '  study-nav regression tests passed' : '  ' + failures + ' study-nav regression failure(s)');
process.exit(failures === 0 ? 0 : 1);
