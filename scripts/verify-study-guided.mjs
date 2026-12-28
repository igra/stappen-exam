#!/usr/bin/env node
// Regression tests for Issue #15: Study is guided on the board, Drill stays unguided.
//  1) Study shows the expected arrow + source-square highlight immediately on load (no Hint click),
//     with a localized next-move prompt and the move's "why" visible before the move; updates after the
//     opponent auto-reply; updates on language switch (nl/en/de/ru) keeping the arrow. White + Black openings.
//  2) Drill starts with no arrow / highlight / next-move SAN / why spoiler; arrow only after explicit Hint.
//  3) Viewports 320/375/390/430 portrait + 1280x720 + 1366x768, all 4 locales, Study + Drill:
//     board bottom <= viewport height, prompt + why fully above the fold in Study, 0 horizontal overflow, 0 console errors.
// Uses free ephemeral ports. Requires dist/ (npm run build) and Chrome/Chromium.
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
const openings = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/data/openings.json'), 'utf8'));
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

function freePort() {
  return new Promise((res, rej) => { const s = net.createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
}
async function waitUrl(url, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const r = await fetch(url); if (r.ok) return; } catch {} await sleep(200); }
  throw new Error('timeout ' + url);
}
function label(i, san) { const n = Math.floor(i / 2) + 1; return i % 2 === 0 ? n + '. ' + san : n + '... ' + san; }
function expectedAt(opening, line, ply) {
  const c = new Chess();
  for (let i = 0; i < ply; i++) c.move(line.moves[i].san);
  const m = c.move(line.moves[ply].san);
  return { from: m.from, to: m.to };
}

console.log('10) Study guided board vs unguided Drill (Issue #15)');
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
    const chrome = spawn(chromeBin, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=' + CDP, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-study-')), 'about:blank'], { stdio: 'ignore' });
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
      await send('Page.navigate', { url: base }); await sleep(500);
      await ev("localStorage.clear(); localStorage.setItem('stappen-exam:lang', '" + lang + "')");
      await send('Page.reload'); await sleep(500);
      await ev("document.querySelectorAll('.header-nav button')[1].click()"); await sleep(200);
    };
    const openCard = async (opening, lang, mode) => {
      await ev("(() => { const c = Array.from(document.querySelectorAll('.opening-card')).find(c => c.querySelector('h2')?.textContent.trim() === " + JSON.stringify(opening.title[lang]) + "); if (!c) throw new Error('card not found'); c.querySelector('[data-side=\"" + opening.side + "\"]').click(); })()");
      await sleep(400);
      if (mode === 'drill') {
        await ev("document.querySelectorAll('.opening-mode-toggle button')[1].click()");
        await sleep(400);
      }
      await waitPlayer();
    };
    const waitPlayer = async () => {
      for (let i = 0; i < 50; i++) {
        const s = await ev("document.querySelector('.opening-status')?.textContent || ''");
        if (s && !/Opponent|Tegenstander|Gegner|Соперник|соперник/i.test(s)) return;
        await sleep(100);
      }
    };
    const state = () => ev("(() => { const q = (s) => document.querySelector(s); const R = (s) => { const e = q(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY }; };" +
      "const arrows = Array.from(document.querySelectorAll('.opening-trainer .board [data-arrow-from]')).map(g => g.getAttribute('data-arrow-from') + g.getAttribute('data-arrow-to'));" +
      "const hl = Array.from(document.querySelectorAll('.opening-trainer .board [data-highlight]')).map(r => r.getAttribute('data-highlight'));" +
      "const first = q('.opening-trainer .board rect[data-square]');" +
      "return { mode: q('.opening-trainer')?.getAttribute('data-mode'), arrows, hl, status: q('.opening-status')?.textContent?.trim() || '', guided: q('.opening-status')?.getAttribute('data-guided')," +
      " why: q('.why-box-text')?.textContent?.trim() || '', whyKind: q('.why-box')?.getAttribute('data-why'), panel: q('.opening-side-panel')?.textContent || ''," +
      " board: R('.opening-trainer .board-wrap'), statusBox: R('.opening-status'), whyBox: R('.why-box'), vh: innerHeight, ov: document.documentElement.scrollWidth > innerWidth," +
      " orientTopLeft: first?.getAttribute('data-square') }; })()");

    const italianRaw = openings.find((o) => o.id === 'italian');
    const sicilianRaw = openings.find((o) => o.id === 'sicilian');
    const italian = { ...italianRaw, side: 'w', lines: italianRaw.sides.w };
    const sicilian = { ...sicilianRaw, side: 'b', lines: sicilianRaw.sides.b };

    // ---------- 1) Study guidance ----------
    for (const op of [italian, sicilian]) {
      const line = op.lines[0];
      const startLang = 'ru';
      await openCatalog(startLang);
      await openCard(op, startLang, 'study');
      // learner's first ply
      let ply = op.side === 'w' ? 0 : 1;
      let exp = expectedAt(op, line, ply);
      let s = await state();
      const wantOrient = op.side === 'b' ? 'h1' : 'a8';
      if (s.orientTopLeft !== wantOrient) fail(op.id + ': orientation top-left ' + s.orientTopLeft + ', expected ' + wantOrient);
      const checkGuided = (s, lang, ply, exp, where) => {
        if (s.arrows.length !== 1 || s.arrows[0] !== exp.from + exp.to) fail(op.id + ' ' + lang + ' ' + where + ': arrows ' + JSON.stringify(s.arrows) + ', expected ' + exp.from + exp.to);
        if (!s.hl.includes(exp.from)) fail(op.id + ' ' + lang + ' ' + where + ': source square ' + exp.from + ' not highlighted (' + JSON.stringify(s.hl) + ')');
        const want = T[lang][op.side === 'w' ? 'openings_studyNextWhite' : 'openings_studyNextBlack'].replace('{move}', label(ply, line.moves[ply].san));
        if (s.status !== want) fail(op.id + ' ' + lang + ' ' + where + ': prompt "' + s.status + '" != "' + want + '"');
        if (s.why !== line.moves[ply].why[lang]) fail(op.id + ' ' + lang + ' ' + where + ': why "' + s.why + '" != upcoming "' + line.moves[ply].why[lang] + '"');
      };
      checkGuided(s, startLang, ply, exp, 'on load');
      // language switch keeps guidance, updates texts
      for (const lang of LANGS) {
        await setLang(lang);
        s = await state();
        checkGuided(s, lang, ply, exp, 'after language switch');
      }
      await setLang(startLang);
      // play the guided move; opponent replies automatically; guidance moves to the next learner move
      await clickSquare(exp.from); await clickSquare(exp.to);
      await sleep(150);
      await sleep(600);
      await waitPlayer();
      ply += 2;
      exp = expectedAt(op, line, ply);
      s = await state();
      checkGuided(s, startLang, ply, exp, 'after opponent reply');
      for (const lang of ['de', 'nl']) { await setLang(lang); s = await state(); checkGuided(s, lang, ply, exp, 'after reply + language switch'); }
      // play one more guided move
      await setLang(startLang);
      await clickSquare(exp.from); await clickSquare(exp.to);
      await sleep(750); await waitPlayer();
      ply += 2;
      exp = expectedAt(op, line, ply);
      s = await state();
      checkGuided(s, startLang, ply, exp, 'after 2nd opponent reply');
      console.log('  study ' + op.id + ' (' + op.side + '): arrow + source highlight on load, after opponent replies, across nl/en/de/ru; prompt + why shown before the move');
    }

    // ---------- 2) Drill unguided ----------
    for (const lang of LANGS) {
      for (const op of [italian, sicilian]) {
        const line = op.lines[0];
        await openCatalog(lang);
        await openCard(op, lang, 'drill');
        const ply = op.side === 'w' ? 0 : 1;
        const exp = expectedAt(op, line, ply);
        let s = await state();
        if (s.arrows.length) fail('drill ' + op.id + ' ' + lang + ': arrow shown before Hint');
        if (s.hl.length) fail('drill ' + op.id + ' ' + lang + ': highlight shown before Hint');
        const san = line.moves[ply].san;
        if (s.status.includes(san) || /\d\./.test(s.status)) fail('drill ' + op.id + ' ' + lang + ': status spoils next move "' + s.status + '"');
        if (s.panel.includes(line.moves[ply].why[lang])) fail('drill ' + op.id + ' ' + lang + ': why spoiler before Hint');
        if (await ev("!!document.querySelector('.moves-box')")) fail('drill ' + op.id + ' ' + lang + ': move list visible');
        const wantTurn = T[lang][op.side === 'w' ? 'openings_yourTurnWhite' : 'openings_yourTurnBlack'];
        if (s.status !== wantTurn) fail('drill ' + op.id + ' ' + lang + ': status "' + s.status + '" != "' + wantTurn + '"');
        // explicit Hint reveals the arrow
        await ev("Array.from(document.querySelectorAll('.opening-controls button')).find(b => b.textContent.trim() === " + JSON.stringify(T[lang].openings_hint) + ")?.click()");
        await sleep(120);
        s = await state();
        if (s.arrows.length !== 1 || s.arrows[0] !== exp.from + exp.to) fail('drill ' + op.id + ' ' + lang + ': Hint did not reveal arrow ' + exp.from + exp.to + ' (' + JSON.stringify(s.arrows) + ')');
        if (!s.hl.includes(exp.from)) fail('drill ' + op.id + ' ' + lang + ': Hint did not highlight ' + exp.from);
      }
      console.log('  drill ' + lang + ': no arrow/highlight/SAN/why before Hint (Italian, Sicilian); Hint reveals the arrow');
    }
    // switching Study -> Drill removes guidance
    await openCatalog('en');
    await openCard(italian, 'en', 'study');
    await ev("document.querySelectorAll('.opening-mode-toggle button')[1].click()"); await sleep(600); await waitPlayer();
    let s = await state();
    if (s.mode !== 'drill' || s.arrows.length || s.hl.length) fail('switching Study -> Drill kept guidance: ' + JSON.stringify({ mode: s.mode, arrows: s.arrows, hl: s.hl }));
    await ev("document.querySelectorAll('.opening-mode-toggle button')[0].click()"); await sleep(600); await waitPlayer();
    s = await state();
    if (s.mode !== 'study' || s.arrows.length !== 1) fail('switching Drill -> Study did not restore guidance');

    // ---------- 3) viewports ----------
    const vps = [[320, 568], [375, 667], [390, 844], [430, 932], [1280, 720], [1366, 768]];
    const laptop = {};
    let checks = 0;
    for (const lang of LANGS) {
      for (const mode of ['study', 'drill']) {
        for (const op of [italian, sicilian]) {
          await openCatalog(lang);
          await openCard(op, lang, mode);
          for (const [w, h] of vps) {
            await viewport(w, h);
            const m = await state();
            checks++;
            const tag = lang + ' ' + mode + ' ' + op.id + ' ' + w + 'x' + h;
            if (!m.board) { fail(tag + ': board missing'); continue; }
            if (m.board.bottom > h + 0.5) fail(tag + ': board bottom ' + Math.round(m.board.bottom) + ' > ' + h);
            if (m.ov) fail(tag + ': horizontal overflow');
            if (mode === 'study') {
              if (m.statusBox.bottom > h + 0.5 || m.statusBox.top < 0) fail(tag + ': next-move prompt not above the fold (' + Math.round(m.statusBox.top) + '-' + Math.round(m.statusBox.bottom) + ')');
              if (w <= 430 && (m.whyBox.bottom > h + 0.5)) fail(tag + ': why not above the fold (' + Math.round(m.whyBox.bottom) + ')');
              if (m.arrows.length !== 1) fail(tag + ': study arrow missing');
            } else if (m.arrows.length) fail(tag + ': drill arrow shown without Hint');
            if (w === 1280 && h === 720) (laptop[lang + ' ' + mode + ' ' + op.side] = Math.round(m.board.bottom));
          }
        }
      }
    }
    console.log('  viewports: ' + checks + ' checks (4 langs x Study/Drill x White/Black x 6 viewports): board fully visible, prompt above the fold, 0 overflow');
    console.log('  1280x720 board bottom: ' + Object.entries(laptop).map(([k, v]) => k + '=' + v).join(', '));
    if (errors.length) fail('console/page errors: ' + errors.join(' | ')); else console.log('  0 console/page errors');
  }
} catch (e) {
  fail('study-guided regression crashed: ' + (e && e.stack || e));
} finally {
  for (const p of procs) { try { p.kill('SIGKILL'); } catch {} }
}
console.log(failures === 0 ? '  study-guided regression tests passed' : '  ' + failures + ' study-guided regression failure(s)');
process.exit(failures === 0 ? 0 : 1);

