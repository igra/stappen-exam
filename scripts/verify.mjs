// Verification: dataset legality (chess.js), duplicates, topic coverage, i18n completeness, production build.
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { Chess } from 'chess.js';

const root = new URL('..', import.meta.url);
const puzzles = JSON.parse(fs.readFileSync(new URL('src/data/puzzles.json', root), 'utf8'));
const TOPICS = {
  1: ['mateIn1', 'hangingPiece', 'fork', 'backRankMate', 'oneMove'],
  2: ['fork', 'pin', 'discoveredAttack', 'mateIn2', 'capturingDefender', 'intermezzo'],
  3: ['skewer', 'discoveredAttack', 'deflection', 'trappedPiece', 'endgame', 'mateIn2'],
  4: ['interference', 'clearance', 'sacrifice', 'rookEndgame', 'mateIn3', 'defensiveMove'],
};
let failures = 0;
const fail = (m) => { failures++; console.log('  FAIL', m); };

console.log('1) Puzzle validation');
const uci = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const ids = new Set();
let invalid = 0;
for (const p of puzzles) {
  const problems = [];
  for (const k of ['id', 'step', 'topic', 'fen', 'moves', 'rating', 'themes']) if (p[k] === undefined) problems.push('missing ' + k);
  if (ids.has(p.id)) problems.push('duplicate id');
  ids.add(p.id);
  if (!TOPICS[p.step]?.includes(p.topic)) problems.push('unknown step/topic');
  let c;
  try { c = new Chess(p.fen); } catch { problems.push('invalid FEN'); }
  if (c) {
    if (p.moves.length < 2 || p.moves.length % 2 !== 0) problems.push('bad line length');
    try { c.move(uci(p.moves[0])); } catch { problems.push('illegal setup move'); }
    if (c.isGameOver()) problems.push('game over after setup');
    const solverStart = c.fen();
    for (let i = 1; i < p.moves.length; i++) {
      try { c.move(uci(p.moves[i])); } catch { problems.push('illegal move ' + p.moves[i]); break; }
    }
    if (!c.isCheckmate() && (p.moves.length - 1) % 2 === 0) problems.push('line ends on opponent move');
    // ambiguity: first solver move is one of several different mates
    const s = new Chess(solverStart);
    let mates = 0;
    for (const m of s.moves({ verbose: true })) { const t = new Chess(solverStart); t.move(m); if (t.isCheckmate()) mates++; }
    const t0 = new Chess(solverStart); t0.move(uci(p.moves[1]));
    if (t0.isCheckmate() && mates > 1) problems.push('ambiguous mate in 1');
  }
  if (problems.length) { invalid++; fail(`${p.id}: ${problems.join(', ')}`); }
}
// optional: confirm every puzzle is an unmodified record of the Lichess sample
const sample = process.argv[2];
if (sample && fs.existsSync(sample)) {
  const src = new Map();
  for (const line of fs.readFileSync(sample, 'utf8').split('\n').slice(1)) {
    const f = line.split(',');
    if (f.length >= 8) src.set(f[0], { fen: f[1], moves: f[2], rating: Number(f[3]), pop: Number(f[5]), plays: Number(f[6]), themes: f[7] });
  }
  let mismatch = 0;
  for (const p of puzzles) {
    const s = src.get(p.id);
    if (!s || s.fen !== p.fen || s.moves !== p.moves.join(' ') || s.rating !== p.rating || s.themes !== p.themes.join(' ')) { mismatch++; fail(`${p.id}: differs from Lichess source`); }
    else if (s.pop < 85 || s.plays < 250) fail(`${p.id}: below quality threshold`);
  }
  console.log(`  source check against ${sample}: ${puzzles.length - mismatch}/${puzzles.length} identical to Lichess records`);
}
console.log(`  puzzles: ${puzzles.length}, unique ids: ${ids.size}, invalid: ${invalid}`);
for (const step of [1, 2, 3, 4]) {
  const inStep = puzzles.filter((p) => p.step === step);
  const parts = TOPICS[step].map((t) => {
    const n = inStep.filter((p) => p.topic === t).length;
    if (n < 10) fail(`step ${step} topic ${t} has only ${n}`);
    return `${t}=${n}`;
  });
  if (inStep.length < 60 || inStep.length > 72) fail(`step ${step} count ${inStep.length} outside 60-72`);
  console.log(`  step ${step}: ${inStep.length}  (${parts.join(', ')})`);
}

console.log('2) i18n completeness (nl, en, ru)');
const trSrc = fs.readFileSync(new URL('src/i18n/translations.ts', root), 'utf8');
function extract(name) {
  const re = new RegExp(`const ${name}(?::[^=]+)? = \\{([\\s\\S]*?)\\n\\};`);
  const m = trSrc.match(re);
  if (!m) throw new Error('cannot parse ' + name);
  const out = {};
  for (const line of m[1].split('\n')) {
    const km = line.match(/^\s*([A-Za-z0-9_]+):\s*(['"])(.*)\2,\s*$/);
    if (km) out[km[1]] = km[3];
  }
  return out;
}
const dicts = { en: extract('en'), nl: extract('nl'), ru: extract('ru') };
const keys = Object.keys(dicts.en);
for (const lang of ['nl', 'en', 'ru']) {
  const d = dicts[lang];
  const missing = keys.filter((k) => !(k in d) || d[k].trim() === '');
  const extra = Object.keys(d).filter((k) => !keys.includes(k));
  const phMismatch = keys.filter((k) => k in d && JSON.stringify((dicts.en[k].match(/\{\w+\}/g) || []).sort()) !== JSON.stringify((d[k].match(/\{\w+\}/g) || []).sort()));
  if (missing.length) fail(`${lang} missing: ${missing.join(', ')}`);
  if (extra.length) fail(`${lang} extra: ${extra.join(', ')}`);
  if (phMismatch.length) fail(`${lang} placeholder mismatch: ${phMismatch.join(', ')}`);
  console.log(`  ${lang}: ${Object.keys(d).length} keys, missing ${missing.length}, placeholder mismatches ${phMismatch.length}`);
}
// topic labels for every step/topic
for (const step of [1, 2, 3, 4]) for (const t of TOPICS[step]) if (!keys.includes(`topic_${step}_${t}`)) fail(`no label topic_${step}_${t}`);
// every t('...') key used in code exists
const codeFiles = [];
const walk = (dir) => { for (const f of fs.readdirSync(dir)) { const p = dir + '/' + f; if (fs.statSync(p).isDirectory()) { if (f !== 'data') walk(p); } else if (/\.(tsx?|ts)$/.test(f) && !p.endsWith('translations.ts')) codeFiles.push(p); } };
walk(new URL('src', root).pathname);
let usedMissing = 0;
for (const f of codeFiles) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\bt\(\s*'([A-Za-z0-9_]+)'/g)) if (!keys.includes(m[1])) { usedMissing++; fail(`${f}: unknown key ${m[1]}`); }
}
console.log(`  static key usages checked in ${codeFiles.length} files, unknown: ${usedMissing}`);

console.log('3) Production build');
try {
  const out = execSync('npm run build', { cwd: new URL('.', root).pathname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  console.log(out.split('\n').filter((l) => /built in|error|✓/.test(l)).map((l) => '  ' + l.trim()).join('\n'));
  const html = fs.readFileSync(new URL('dist/index.html', root), 'utf8');
  if (/(src|href)="\/(?!\/)/.test(html)) fail('dist/index.html uses absolute asset paths (base is not ./)');
  else console.log('  dist/index.html uses relative asset paths (base: ./)');
} catch (e) {
  fail('build failed: ' + (e.stdout || '') + (e.stderr || ''));
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
