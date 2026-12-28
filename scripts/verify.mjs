// STRICT verification of the whole puzzle bank (zero soft passes):
//  - chess.js legality of every stored line
//  - Step 1: 100% moves.length === 2; Step 4: 0 rookEndgame
//  - Stockfish 17.1: EVERY puzzle's player moves must equal PV1 (Lichess puzzles: depth 14;
//    curated / defense / blocking puzzles: depth 16 MultiPV=2). Any mismatch = FAIL.
//  - defenseMate1: real mate-in-1 threat; defenseMate2: real mate threat in <= 2
//  - blocking: check forces an opponent piece onto a flight square of its own king (smothered motif)
//  - buildExam(): 1000 exams per step, exact topic + subtopic quotas
//  - Step 3: discoveredAttack = true discovered/double check; mateIn2 = sacrificial access mate; pawnEndgame3 = pure K+P
//  - i18n: 100% key parity nl/en/de/ru
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { Chess } from 'chess.js';
import { stripTypeScriptTypes } from 'node:module';

const root = new URL('..', import.meta.url);
const puzzles = JSON.parse(fs.readFileSync(new URL('src/data/puzzles.json', root), 'utf8'));
const TOPICS = {
  1: ['mateIn1', 'backRankMate1', 'winningMaterial1', 'fork1', 'defenseMate1', 'specialRules'],
  2: ['fork', 'pin', 'discoveredAttack', 'mateIn2', 'intermezzo', 'eliminatingDefender', 'defenseMate2', 'rookMate'],
  3: ['discoveredAttack', 'mateIn2', 'skewer', 'trappedPiece', 'deflection', 'defenseTactics3', 'pawnEndgame3'],
  4: ['preparatoryMove', 'interference', 'clearance', 'attraction', 'blocking', 'seventhRankQvsP', 'defense4', 'pawnStrategy4'],
  5: ['prepTactics5', 'pawnBreakthrough5', 'rookEndgame5', 'rookVsPawn5', 'positional5', 'draws5', 'defense5'],
};
const BLUEPRINT = {
  1: { mateIn1: 3, backRankMate1: 2, winningMaterial1: 3, fork1: 2, defenseMate1: 2, specialRules: 3 },
  2: { fork: 2, pin: 2, discoveredAttack: 2, mateIn2: 2, intermezzo: 1, eliminatingDefender: 2, defenseMate2: 2, rookMate: 2 },
  3: { discoveredAttack: 2, mateIn2: 2, skewer: 2, trappedPiece: 2, deflection: 2, defenseTactics3: 2, pawnEndgame3: 3 },
  4: { preparatoryMove: 3, interference: 2, clearance: 2, attraction: 2, blocking: 1, seventhRankQvsP: 2, defense4: 2, pawnStrategy4: 1 },
  5: { prepTactics5: 2, pawnBreakthrough5: 2, rookEndgame5: 3, rookVsPawn5: 2, positional5: 2, draws5: 2, defense5: 2 },
};
const SUBS = {
  specialRules: { castling: 1, enPassant: 1, stalemate: 1 },
  pawnEndgame3: { ruleOfSquare: 1, keySquares: 1 },
  seventhRankQvsP: { queenVsPawn: 1, seventhRank: 1 },
  prepTactics5: { prepDiscovered: 1, prepPin: 1 },
  pawnBreakthrough5: { breakthrough: 1, pawnRace: 1 },
  draws5: { wrongBishop: 1, stalemate: 0, insufficientMaterial: 0, perpetualCheck: 0 },
};

let failures = 0;
const fail = (m) => { failures++; console.log('  FAIL:', m); };
const uci = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const t0 = Date.now();

class Stockfish {
  constructor() {
    this.proc = spawn(process.env.STOCKFISH_PATH ?? '/usr/games/stockfish', [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.buf = ''; this.waiter = null; this.dead = false;
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buf += chunk;
      const lines = this.buf.split('\n'); this.buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line) continue;
        const l = line.trim();
        if (this.waiter) {
          this.waiter.lines.push(l);
          if (l.startsWith(this.waiter.token)) { const w = this.waiter; this.waiter = null; w.resolve(w.lines); }
        }
      }
    });
    this.proc.on('exit', () => { this.dead = true; if (this.waiter) { const w = this.waiter; this.waiter = null; w.reject(new Error('stockfish exited')); } });
  }
  send(cmd) { this.proc.stdin.write(cmd + '\n'); }
  wait(token) { return new Promise((resolve, reject) => { this.waiter = { token, lines: [], resolve, reject }; }); }
  async init() {
    this.send('uci'); const lines = await this.wait('uciok');
    this.version = lines.find((l) => l.startsWith('id name '))?.replace('id name ', '') || 'Stockfish';
    this.send('setoption name Threads value 1');
    this.send('setoption name Hash value 32');
    this.send('isready'); await this.wait('readyok');
  }
  async analyze(fen, depth, multipv) {
    this.send('setoption name MultiPV value ' + multipv);
    this.send('ucinewgame'); this.send('isready'); await this.wait('readyok');
    this.send('position fen ' + fen);
    this.send('go depth ' + depth);
    const lines = await this.wait('bestmove');
    const pvs = {};
    for (const l of lines) {
      if (!l.startsWith('info ') || !l.includes(' pv ')) continue;
      const mi = l.match(/multipv (\d+)/), ms = l.match(/score (cp|mate) (-?\d+)/), mp = l.match(/ pv (.+)$/);
      if (!ms || !mp) continue;
      const idx = mi ? Number(mi[1]) : 1;
      const kind = ms[1], val = Number(ms[2]);
      pvs[idx] = { kind, val, cp: kind === 'mate' ? (val > 0 ? 100000 - val * 100 : -100000 - val * 100) : val, pv: mp[1].trim().split(/\s+/) };
    }
    const bm = lines.find((l) => l.startsWith('bestmove'));
    return { pvs, best: bm ? bm.split(/\s+/)[1] : null };
  }
  close() { try { this.send('quit'); } catch {} this.proc.kill(); }
}

const flipFen = (fen) => { const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; return p.join(' '); };
function hasMateIn1(fen) {
  const c = new Chess(fen);
  if (c.isGameOver()) return false;
  for (const m of c.moves({ verbose: true })) { const t = new Chess(fen); t.move(m); if (t.isCheckmate()) return true; }
  return false;
}
function nullMoveMates(fen) {
  const c = new Chess(fen);
  if (c.isCheck() || c.isGameOver()) return null;
  const f = flipFen(fen);
  let n; try { n = new Chess(f); } catch { return null; }
  if (n.isCheck()) return null; // illegal null move (opponent would be in check = player just moved into...?)
  const out = [];
  for (const m of n.moves({ verbose: true })) { const t = new Chess(f); t.move(m); if (t.isCheckmate()) out.push(m.lan); }
  return out;
}
function legalNullFen(fen) {
  const c = new Chess(fen);
  if (c.isCheck() || c.isGameOver()) return null;
  const f = flipFen(fen);
  try { const n = new Chess(f); if (n.isCheck()) return null; } catch { return null; }
  return f;
}
async function engineMateWithin(sf, fen, n, depth = 16) {
  const c = new Chess(fen);
  if (c.isGameOver()) return false;
  const a = await sf.analyze(fen, depth, 1);
  const p = a.pvs[1];
  return !!(p && p.kind === 'mate' && p.val > 0 && p.val <= n);
}
/** Real mate threat (within n moves) against the player to move in `fen`. */
async function mateThreat(sf, fen, n) {
  const c = new Chess(fen);
  if (c.isCheck()) {
    for (const m of c.moves({ verbose: true })) {
      const t = new Chess(fen); t.move(m);
      if (t.isCheckmate() || t.isGameOver()) continue;
      if (n === 1 ? hasMateIn1(t.fen()) : await engineMateWithin(sf, t.fen(), n)) return { threat: true, how: 'inCheck' };
    }
    return { threat: false, how: 'inCheck' };
  }
  const nm = nullMoveMates(fen);
  if (nm && nm.length) return { threat: true, how: 'nullMove mate-in-1' };
  if (n >= 2) {
    const f = legalNullFen(fen);
    if (f) {
      const a = await sf.analyze(f, 16, 1);
      const p = a.pvs[1];
      if (p && p.kind === 'mate' && p.val > 0 && p.val <= 2) return { threat: true, how: 'nullMove SF mate ' + p.val };
    }
  }
  return { threat: false, how: 'none' };
}
/** After the player's defensive move: opponent (to move) still has a forced mate within n? */
async function stillThreatened(sf, fen, n) {
  const c = new Chess(fen);
  if (c.isGameOver()) return false;
  if (n === 1) return hasMateIn1(fen);
  return engineMateWithin(sf, fen, n);
}

// ---------- 1) legality & syllabus rules ----------
console.log('1) chess.js legality & syllabus rules');
const ids = new Set(), fens = new Set();
let invalid = 0, step1Multi = 0, step4Rook = 0;
for (const p of puzzles) {
  const problems = [];
  for (const k of ['id', 'step', 'topic', 'fen', 'moves', 'rating', 'themes']) if (p[k] === undefined) problems.push('missing ' + k);
  if (ids.has(p.id)) problems.push('duplicate id'); ids.add(p.id);
  if (fens.has(p.fen)) problems.push('duplicate fen'); fens.add(p.fen);
  if (!TOPICS[p.step]?.includes(p.topic)) problems.push('unknown step/topic ' + p.step + '/' + p.topic);
  if (p.step === 1 && p.moves.length !== 2) { step1Multi++; problems.push('Step 1 moves.length=' + p.moves.length); }
  if (p.step === 4 && (p.topic === 'rookEndgame' || p.themes.includes('rookEndgame'))) { step4Rook++; problems.push('Step 4 rookEndgame'); }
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
    if ((p.topic === 'mateIn1' || p.topic === 'backRankMate1') && !(p.moves.length === 2 && c.isCheckmate())) problems.push('not mate in 1');
    if (p.topic === 'mateIn2' && !(p.moves.length === 4 && c.isCheckmate())) problems.push('not mate in 2');
    try {
      const t0c = new Chess(solverStart); t0c.move(uci(p.moves[1]));
      if (t0c.isCheckmate()) {
        let mates = 0;
        for (const m of new Chess(solverStart).moves({ verbose: true })) { const t = new Chess(solverStart); t.move(m); if (t.isCheckmate()) mates++; }
        if (mates > 1) problems.push('ambiguous mate in 1');
      }
    } catch {}
  }
  if (problems.length) { invalid++; fail(`${p.id}: ${problems.join(', ')}`); }
}
if (step1Multi !== 0) fail('Step 1 has puzzles with moves.length !== 2: ' + step1Multi);
if (step4Rook !== 0) fail('Step 4 has rookEndgame puzzles: ' + step4Rook);
console.log(`  puzzles: ${puzzles.length}, unique IDs: ${ids.size}, unique FENs: ${fens.size}, invalid: ${invalid}`);
console.log(`  Step 1 puzzles with moves.length !== 2: ${step1Multi} (must be 0)`);
console.log(`  Step 4 rookEndgame puzzles: ${step4Rook} (must be 0)`);
for (const step of [1, 2, 3, 4, 5]) {
  const inStep = puzzles.filter((p) => p.step === step);
  const parts = TOPICS[step].map((t) => {
    const n = inStep.filter((p) => p.topic === t).length;
    const min = 12;
    if (n < min) fail(`step ${step} topic ${t} has ${n} puzzles (minimum ${min})`);
    return `${t}=${n}`;
  });
  console.log(`  Step ${step}: ${inStep.length} (${parts.join(', ')})`);
}
for (const p of puzzles) if (p.topic === 'attractionBlocking') fail('legacy topic attractionBlocking still present: ' + p.id);
// subtopic labels
const subCount = {};
for (const p of puzzles) if (SUBS[p.topic]) {
  if (!p.subtopic || !(p.subtopic in SUBS[p.topic])) fail(`${p.id} (${p.topic}) missing/invalid subtopic: ${p.subtopic}`);
  const k = p.topic + '/' + p.subtopic; subCount[k] = (subCount[k] || 0) + 1;
}
console.log('  subtopics: ' + Object.entries(subCount).map(([k, v]) => `${k}=${v}`).join(', '));

// Step 1 twofold attack: two legal attackers, one legal defender.
{
  const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const list = puzzles.filter((p) => p.step === 1 && p.topic === 'fork1');
  for (const p of list) {
    const c = new Chess(p.fen);
    c.move(uci(p.moves[0]));
    const move = uci(p.moves[1]);
    const attackers = c.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured);
    const first = c.move(move);
    const recaptures = c.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured);
    if (attackers.length !== 2 || recaptures.length !== 1 || !first.captured) {
      fail(`Step 1 twofold attack ${p.id}: expected two attackers and one defender`);
      continue;
    }
    const defense = c.move(recaptures[0]);
    const help = c.moves({ verbose: true }).find((m) => m.to === move.to && m.captured);
    const netWithoutHelp = value[first.captured] - value[first.piece];
    if (!help || netWithoutHelp > 0 || netWithoutHelp + value[defense.piece] <= 0) {
      fail(`Step 1 twofold attack ${p.id}: second attacker must make the exchange profitable`);
    }
  }
  console.log(`  Step 1 twofold attack: ${list.length} target/recapture patterns checked`);
}

// Step 4 pawn strategy consists of pure pawn endings; every exam selects one.
{
  const list = puzzles.filter((p) => p.step === 4 && p.topic === 'pawnStrategy4');
  for (const p of list) {
    const c = new Chess(p.fen); c.move(uci(p.moves[0]));
    if (/[^kpKP1-8\/]/.test(c.fen().split(' ')[0]) || !p.themes.includes('pawnEndgame')) {
      fail(`Step 4 pawn strategy ${p.id}: must start as a pure pawn ending`);
    }
  }
}

// ---------- 1b) Step 3 coach feedback invariants ----------
console.log('1b) Step 3 invariants: discovered/double check, sacrificial access mate in 2, pawn endgames');
{
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  // discovered check / double check on moves[1]: king in check, and still in check after removing the piece that moved
  const dc = puzzles.filter((p) => p.step === 3 && p.topic === 'discoveredAttack');
  let dcOk = 0, nDisc = 0, nDouble = 0;
  for (const p of dc) {
    const c = new Chess(p.fen); c.move(uci(p.moves[0]));
    const m = c.move(uci(p.moves[1]));
    let why = '';
    if (!c.isCheck()) why = 'moves[1] ' + m.san + ' is not a check';
    else {
      const king = c.findPiece({ type: 'k', color: c.turn() })[0];
      const direct = c.attackers(king, m.color).includes(m.to);
      c.remove(m.to);
      const uncovered = c.isCheck();
      if (!uncovered) why = 'moves[1] ' + m.san + ' is a direct check, not a discovered/double check';
      else if (direct) nDouble++; else nDisc++;
    }
    if (why) fail(`step3 discoveredAttack ${p.id}: ${why}`); else dcOk++;
  }
  if (dc.length !== 12) fail(`step3 discoveredAttack has ${dc.length} puzzles`);
  console.log(`  step3 discoveredAttack: ${dcOk}/${dc.length} are true discovered or double checks on moves[1] (${nDisc} discovered check, ${nDouble} double check)`);

  // access mate in 2: sacrifice on moves[1], captured on moves[2] on the same square, net material loss, shielded king
  const am = puzzles.filter((p) => p.step === 3 && p.topic === 'mateIn2');
  let amOk = 0;
  for (const p of am) {
    const why = [];
    if (!p.themes.includes('sacrifice')) why.push('no sacrifice theme');
    if (p.moves.length !== 4) why.push('moves.length=' + p.moves.length);
    const c = new Chess(p.fen); c.move(uci(p.moves[0]));
    const opp = c.turn() === 'w' ? 'b' : 'w';
    const ksq = c.findPiece({ type: 'k', color: opp })[0];
    let shield = 0;
    for (const row of c.board()) for (const q of row) if (q && q.color === opp && q.type !== 'k') {
      const dx = Math.abs(q.square.charCodeAt(0) - ksq.charCodeAt(0)), dy = Math.abs(+q.square[1] - +ksq[1]);
      if (dx <= 1 && dy <= 1) shield++;
    }
    if (shield < 2) why.push('enemy king not shielded (' + shield + ' adjacent friendly pieces/pawns)');
    if (p.moves.length === 4) {
      const m1 = c.move(uci(p.moves[1]));
      if (!'qrbn'.includes(m1.piece) || m1.promotion) why.push('moves[1] is not a piece sacrifice (' + m1.san + ')');
      const r2 = c.move(uci(p.moves[2]));
      if (r2.to !== m1.to || r2.captured !== m1.piece) why.push('moves[2] ' + r2.san + ' does not capture the piece on ' + m1.to);
      const net = VAL[m1.piece] - (m1.captured ? VAL[m1.captured] : 0);
      if (net <= 0) why.push('no net material sacrifice (net ' + net + ')');
      c.move(uci(p.moves[3]));
      if (!c.isCheckmate()) why.push('does not end in mate');
    }
    if (why.length) fail(`step3 mateIn2 ${p.id}: ${why.join('; ')}`); else amOk++;
  }
  if (am.length !== 12) fail(`step3 mateIn2 has ${am.length} puzzles`);
  console.log(`  step3 mateIn2 (access): ${amOk}/${am.length} are sacrificial access mates (sacrifice, capture of the sacrificed piece on moves[2], net loss, shielded king)`);

  // pawn endgames: pure K+P positions, 6 ruleOfSquare + 6 keySquares, multi-move solutions
  const pe = puzzles.filter((p) => p.step === 3 && p.topic === 'pawnEndgame3');
  let peOk = 0;
  for (const p of pe) {
    const why = [];
    if (!p.themes.includes('pawnEndgame')) why.push('no pawnEndgame theme');
    if (/[^kpKP1-8\/]/.test(p.fen.split(' ')[0])) why.push('not a pure K+P position');
    const c = new Chess(p.fen); c.move(uci(p.moves[0]));
    if (/[^kpKP1-8\/]/.test(c.fen().split(' ')[0])) why.push('not a pure K+P position after setup');
    if (p.moves.length < 6) why.push('solution shorter than 2 player moves');
    if (why.length) fail(`step3 pawnEndgame3 ${p.id}: ${why.join('; ')}`); else peOk++;
  }
  const sq = pe.filter((p) => p.subtopic === 'ruleOfSquare').length, ks = pe.filter((p) => p.subtopic === 'keySquares').length;
  if (sq !== 6 || ks !== 6) fail(`step3 pawnEndgame3 split ruleOfSquare=${sq} keySquares=${ks} (expected 6/6)`);
  console.log(`  step3 pawnEndgame3: ${peOk}/${pe.length} pure K+P with multi-move solutions (ruleOfSquare=${sq}, keySquares=${ks}), ratings ${Math.min(...pe.map((p) => p.rating))}-${Math.max(...pe.map((p) => p.rating))}`);

  // Step 5 structural checks
  const s5pe = puzzles.filter((p) => p.step === 5 && p.topic === 'pawnBreakthrough5');
  let s5peOk = 0;
  for (const p of s5pe) {
    const c = new Chess(p.fen); c.move(uci(p.moves[0]));
    if (/[^kpKP1-8\/]/.test(c.fen().split(' ')[0]) || p.moves.length < 6) fail(`step5 pawnBreakthrough5 ${p.id}: not pure K+P multi-move`);
    else s5peOk++;
  }
  const s5re = puzzles.filter((p) => p.step === 5 && p.topic === 'rookEndgame5');
  let s5reOk = 0;
  for (const p of s5re) {
    const c = new Chess(p.fen); c.move(uci(p.moves[0]));
    const b = c.fen().split(' ')[0];
    if (/[^krpKRP1-8\/]/.test(b) || !b.includes('R') || !b.includes('r')) fail(`step5 rookEndgame5 ${p.id}: not pure K+R+P`);
    else s5reOk++;
  }
  const s5rvp = puzzles.filter((p) => p.step === 5 && p.topic === 'rookVsPawn5');
  let s5rvpOk = 0;
  for (const p of s5rvp) {
    const c = new Chess(p.fen); c.move(uci(p.moves[0]));
    const b = c.fen().split(' ')[0];
    if (/[^krpKRP1-8\/]/.test(b) || !((b.includes('R') && !b.includes('r')) || (b.includes('r') && !b.includes('R')))) fail(`step5 rookVsPawn5 ${p.id}: not K+R vs K+P`);
    else s5rvpOk++;
  }
  console.log(`  step5 endgames: pawnBreakthrough5=${s5peOk}/${s5pe.length}, rookEndgame5=${s5reOk}/${s5re.length}, rookVsPawn5=${s5rvpOk}/${s5rvp.length}`);
}


// ---------- 1c) GB-16 motif invariants ----------
console.log('1c) Motif invariants: Step 4 attraction, Step 5 prepTactics5 (prepPin/prepDiscovered), Step 5 draws5');
{
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const fx = (s) => s.charCodeAt(0) - 97, fy = (s) => +s[1] - 1;
  const sqn = (x, y) => String.fromCharCode(97 + x) + (y + 1);
  const at = (c, s) => c.get(s) || null;
  const attacksFrom = (c, s) => { const pc = at(c, s); if (!pc) return []; const out = []; for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { const t = sqn(x, y); if (t !== s && c.attackers(t, pc.color).includes(s)) out.push(t); } return out; };
  const dir = (a, b) => { const dx = fx(b) - fx(a), dy = fy(b) - fy(a); if (!dx && !dy) return null; if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return null; return [Math.sign(dx), Math.sign(dy)]; };
  const rayBeyond = (from, through) => { const d = dir(from, through); if (!d) return []; const out = []; let i = fx(through) + d[0], j = fy(through) + d[1]; while (i >= 0 && i < 8 && j >= 0 && j < 8) { out.push(sqn(i, j)); i += d[0]; j += d[1]; } return out; };
  const states = (p) => { const out = [new Chess(p.fen)]; const c = new Chess(p.fen); for (const m of p.moves) { c.move(uci(m)); out.push(new Chess(c.fen())); } return out; };
  const sliderOk = (type, d) => { const diag = d[0] !== 0 && d[1] !== 0; return type === 'q' || (type === 'b' && diag) || (type === 'r' && !diag); };

  const attr = puzzles.filter((p) => p.step === 4 && p.topic === 'attraction');
  let attrOk = 0;
  for (const p of attr) {
    const why = [];
    if (p.moves.length !== 6) why.push('moves.length=' + p.moves.length);
    else {
      const st = states(p);
      const opp = st[1].turn() === 'w' ? 'b' : 'w';
      const m1 = new Chess(st[1].fen()).move(uci(p.moves[1]));
      const m2 = new Chess(st[2].fen()).move(uci(p.moves[2]));
      const m3 = new Chess(st[3].fen()).move(uci(p.moves[3]));
      const lured = at(st[3], m2.to);
      if (m2.to !== m1.to) why.push(`moves[2] ${m2.san} does not recapture/move onto the square of moves[1] (${m1.to})`);
      if (!lured || lured.color !== opp) why.push('no enemy piece lured');
      else if (lured.type === 'p') why.push('lured piece is a pawn');
      const targets = attacksFrom(st[4], m3.to).filter((t) => { const q = at(st[4], t); return q && q.color === opp; });
      if (targets.length < 2) why.push(`moves[3] ${m3.san} attacks only ${targets.length} enemy piece(s)`);
      if (!targets.includes(m2.to)) why.push(`moves[3] ${m3.san} does not attack the lured piece on ${m2.to}`);
      if (targets.filter((t) => { const q = at(st[4], t); return q.type === 'k' || VAL[q.type] >= 3; }).length < 2) why.push('fewer than 2 valuable targets');
    }
    if (why.length) fail(`step4 attraction ${p.id}: ${why.join('; ')}`); else attrOk++;
  }
  console.log(`  step4 attraction: ${attrOk}/${attr.length} lure an enemy piece/king (moves[1]->moves[2]) and follow up on moves[3] with a double attack on >=2 targets incl. the lured piece`);

  const prep = puzzles.filter((p) => p.step === 5 && p.topic === 'prepTactics5');
  let pinOk = 0, discOk = 0;
  for (const p of prep) {
    const why = [];
    if (p.moves.length !== 6) why.push('moves.length=' + p.moves.length);
    else if (p.subtopic === 'prepPin') {
      const st = states(p);
      const m3 = new Chess(st[3].fen()).move(uci(p.moves[3]));
      const opp = m3.color === 'w' ? 'b' : 'w';
      if (!'qrb'.includes(m3.piece)) why.push(`moves[3] ${m3.san} is not a sliding piece`);
      const pins = [];
      for (const t of attacksFrom(st[4], m3.to)) {
        const q = at(st[4], t); if (!q || q.color !== opp || q.type === 'k') continue;
        const d = dir(m3.to, t); if (!d || !sliderOk(m3.piece, d)) continue;
        for (const b of rayBeyond(m3.to, t)) { const r = at(st[4], b); if (!r) continue; if (r.color === opp && (r.type === 'k' || VAL[r.type] > VAL[q.type])) pins.push(t); break; }
      }
      if (!pins.length) why.push(`moves[3] ${m3.san} creates no pin (fork?)`);
      if (st[4].isCheck() && !pins.length) why.push('direct check without pin');
      if (why.length) fail(`step5 prepPin ${p.id}: ${why.join('; ')}`); else pinOk++;
    } else {
      const st = states(p);
      const before = st[3]; const c = new Chess(before.fen());
      const m3 = c.move(uci(p.moves[3]));
      const me = m3.color, opp = me === 'w' ? 'b' : 'w';
      let found = false;
      for (const row of before.board()) for (const q of row) {
        if (!q || q.color !== me || !'qrb'.includes(q.type) || q.square === m3.from) continue;
        const bAtt = attacksFrom(before, q.square);
        if (!bAtt.includes(m3.from)) continue;
        for (const t of attacksFrom(c, q.square)) {
          if (bAtt.includes(t)) continue;
          const e = at(c, t); if (!e || e.color !== opp) continue;
          const d1 = dir(q.square, m3.from), d2 = dir(m3.from, t);
          if (!d1 || !d2 || d1[0] !== d2[0] || d1[1] !== d2[1]) continue;
          if (e.type === 'k' || VAL[e.type] >= 3) found = true;
        }
      }
      if (!found) why.push(`moves[3] ${m3.san} unveils no discovered attack`);
      if (why.length) fail(`step5 prepDiscovered ${p.id}: ${why.join('; ')}`); else discOk++;
    }
  }
  console.log(`  step5 prepTactics5: prepPin ${pinOk}/6 genuine pins on moves[3], prepDiscovered ${discOk}/6 genuine discovered attacks on moves[3]`);

  const draws = puzzles.filter((p) => p.step === 5 && p.topic === 'draws5');
  let dOk = 0;
  for (const p of draws) {
    if (p.moves.length !== 2) { fail(`step5 draws5 ${p.id}: moves.length=${p.moves.length} (expected 2: setup + one draw-saving move)`); } else dOk++;
  }
  let wbOk = 0;
  for (const p of draws.filter((x) => x.subtopic === 'wrongBishop')) {
    const c = new Chess(p.fen); for (const m of p.moves) c.move(uci(m));
    const pcs = c.board().flat().filter((x) => x && x.type !== 'k');
    const b = pcs.filter((x) => x.type === 'b'), pw = pcs.filter((x) => x.type === 'p'), n = pcs.filter((x) => x.type === 'n');
    const why = [];
    if (pcs.length !== 3 || b.length !== 1 || pw.length !== 1 || n.length !== 1 || b[0].color !== pw[0].color || n[0].color === b[0].color) why.push('material is not wrong bishop + rook pawn vs sacrificing knight');
    else {
      const f = pw[0].square[0]; if (f !== 'a' && f !== 'h') why.push('pawn is not a rook pawn');
      const corner = f + (pw[0].color === 'w' ? '8' : '1');
      const col = (s) => ('abcdefgh'.indexOf(s[0]) + Number(s[1])) % 2;
      if (col(corner) === col(b[0].square)) why.push('bishop is not the wrong bishop');
    }
    if (why.length) fail('step5 wrongBishop ' + p.id + ': ' + why.join('; ')); else wbOk++;
  }
  if (wbOk < 4) fail('step5 draws5: only ' + wbOk + ' wrongBishop puzzles');
  console.log('  step5 draws5 wrongBishop: ' + wbOk + '/4 genuine wrong bishop + rook pawn draws (knight sac on the extra pawn)');
  console.log(`  step5 draws5: ${dOk}/${draws.length} are one-player-move draw puzzles (moves.length === 2)`);
}

// ---------- 2) Stockfish ----------
const sf = new Stockfish();
await sf.init();
console.log(`2) Stockfish PV1 check of EVERY puzzle — engine: ${sf.version}`);
if (!/Stockfish 17/.test(sf.version)) fail('unexpected engine version ' + sf.version);
const isDeep = (p) => p.id.startsWith('cur_') || p.topic === 'defenseMate1' || p.topic === 'defenseMate2' || p.topic === 'blocking' || p.topic === 'draws5' || p.topic === 'defense5' || p.topic === 'defenseTactics3' || p.topic === 'pawnStrategy4';
let deepPass = 0, deepTotal = 0, liPass = 0, liTotal = 0;
for (const p of puzzles) {
  const deep = isDeep(p);
  const isUniqueRookMate = /^cur_s2_rm1[3-8]$/.test(p.id);
  const depth = (p.subtopic === 'queenVsPawn' || isUniqueRookMate) ? 18 : deep ? 16 : 14, mpv = deep ? 2 : 1;
  if (deep) deepTotal++; else liTotal++;
  const c = new Chess(p.fen); c.move(uci(p.moves[0]));
  let ok = true;
  for (let i = 1; i < p.moves.length; i += 2) {
    const a = await sf.analyze(c.fen(), depth, mpv);
    const pv1 = a.pvs[1];
    const bestMove = pv1?.pv[0] ?? a.best;
    if (bestMove !== p.moves[i]) {
      ok = false;
      fail(`${p.id} (${p.step}:${p.topic}) move #${i} ${p.moves[i]} != SF PV1 ${bestMove} (depth ${depth}${mpv === 2 ? ', MultiPV=2' : ''})`);
    }
    if (p.topic === 'pawnStrategy4' && a.pvs[2]) {
      const pv2 = a.pvs[2];
      if (pv1.cp < 300 || pv2.cp > 100) {
        ok = false;
        fail(`${p.id} (pawnStrategy4) move #${i} not strictly unique: PV1=${bestMove}(${pv1.cp}cp) vs PV2=${pv2.pv[0]}(${pv2.cp}cp)`);
      }
    }
    if (p.subtopic === 'queenVsPawn' && a.pvs[2]) {
      const pv2 = a.pvs[2];
      const isDraw = p.promptKey === 'prompt_saveDraw';
      const uniqueOk = isDraw
        ? (Math.abs(pv1.cp) <= 20 && pv2.cp <= -300)
        : (pv1.cp >= 400 && pv2.cp <= 100);
      if (!uniqueOk) {
        ok = false;
        fail(`${p.id} (queenVsPawn) move #${i} not strictly unique: PV1=${bestMove}(${pv1.cp}cp) vs PV2=${pv2.pv[0]}(${pv2.cp}cp)`);
      }
    }
    if (isUniqueRookMate && a.pvs[2]) {
      const pv2 = a.pvs[2];
      const uniqueOk = pv1.kind === 'mate' && pv1.val > 0 && pv2.cp <= 100;
      if (!uniqueOk) {
        ok = false;
        fail(`${p.id} (rookMate) move #${i} not strictly unique: PV1=${bestMove}(${pv1.kind === 'mate' ? '#' + pv1.val : pv1.cp + 'cp'}) vs PV2=${pv2.pv[0]}(${pv2.kind === 'mate' ? '#' + pv2.val : pv2.cp + 'cp'})`);
      }
    }
    c.move(uci(p.moves[i]));
    if (i + 1 < p.moves.length) {
      // opponent reply must be the stored one if it is forced; otherwise accept stored legal reply (Lichess best defense)
      c.move(uci(p.moves[i + 1]));
    }
  }
  if (ok) { if (deep) deepPass++; else liPass++; }
}
console.log(`  curated/defense/blocking (depth 16, MultiPV=2): ${deepPass}/${deepTotal} match PV1`);
console.log(`  other Lichess puzzles (depth 14): ${liPass}/${liTotal} match PV1`);

// ---------- 3) mate-threat defense ----------
console.log('3) Real mate-threat check for defenseMate1 (mate in 1) and defenseMate2 (mate in <= 2)');
for (const [topic, n] of [['defenseMate1', 1], ['defenseMate2', 2]]) {
  const list = puzzles.filter((p) => p.topic === topic);
  if (list.length !== 12) fail(`${topic}: ${list.length} puzzles (expected 12)`);
  let pass = 0;
  for (const p of list) {
    const c = new Chess(p.fen); c.move(uci(p.moves[0]));
    const start = c.fen();
    // Step 1 trains preventing a threatened mate, not getting out of an existing check.
    if (topic === 'defenseMate1' && c.isCheck()) {
      fail(`${topic} ${p.id}: player is already in check, not defending a mate threat`);
      continue;
    }
    if (topic === 'defenseMate1' && p.id.startsWith('cur_s1_dm_')) {
      const safe = c.moves({ verbose: true }).filter(m => {
        const after = new Chess(start); after.move(m);
        return !hasMateIn1(after.fen());
      });
      if (safe.length !== 1 || safe[0].lan !== p.moves[1]) {
        fail(`${topic} ${p.id}: expected a single legal move preventing mate in one`);
      }
    }
    const th = await mateThreat(sf, start, n);
    c.move(uci(p.moves[1]));
    const still = await stillThreatened(sf, c.fen(), n);
    const bad = p.themes.includes('pawnEndgame') && !th.threat;
    if (th.threat && !still && !c.isCheckmate()) { pass++; console.log(`  ok ${topic} ${p.id}: threat=${th.how}, stopped by ${p.moves[1]}`); }
    else fail(`${topic} ${p.id}: threat=${th.threat} (${th.how}), still threatened after solution=${still}${bad ? ', pawnEndgame' : ''}`);
  }
  console.log(`  ${topic}: ${pass}/${list.length} have a real mate threat (within ${n}) that the solution stops`);
}

// ---------- 4) blocking motif ----------
console.log('4) Step 4 blocking motif (opponent piece forced onto a flight square of its own king)');
{
  const list = puzzles.filter((p) => p.topic === 'blocking');
  let pass = 0;
  const ADJ = (a, b) => { const dx = Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), dy = Math.abs(+a[1] - +b[1]); return dx <= 1 && dy <= 1 && dx + dy > 0; };
  const kingSq = (c, color) => { for (const row of c.board()) for (const q of row) if (q && q.type === 'k' && q.color === color) return q.square; };
  for (const p of list) {
    const c = new Chess(p.fen); c.move(uci(p.moves[0]));
    const opp = c.turn() === 'w' ? 'b' : 'w';
    const m1 = c.move(uci(p.moves[1]));
    let why = '';
    if (!c.isCheck()) why = 'first move is not a check';
    const replies = c.moves({ verbose: true });
    const r = why ? null : c.move(uci(p.moves[2]));
    if (r && r.piece === 'k') why = 'opponent replied with the king';
    if (r && !why && !ADJ(r.to, kingSq(c, opp))) why = 'reply does not land on a king flight square';
    if (r && !why && replies.length > 2) why = 'reply not forced (' + replies.length + ' legal replies)';
    const end = new Chess(p.fen); for (const m of p.moves) end.move(uci(m));
    if (!why && !end.isCheckmate()) why = 'line does not end in mate';
    if (!why && !p.themes.includes('smotheredMate')) why = 'not a smothered/blocking motif';
    if (why) fail(`blocking ${p.id}: ${why}`); else { pass++; }
    void m1;
  }
  console.log(`  blocking: ${pass}/${list.length} verified as blocking (smothered) motif`);
  const attr = puzzles.filter((p) => p.topic === 'attraction');
  const attrBad = attr.filter((p) => !p.themes.includes('attraction'));
  if (attrBad.length) fail('attraction puzzles without attraction theme: ' + attrBad.map((p) => p.id).join(','));
  console.log(`  attraction: ${attr.length} puzzles, ${attr.length - attrBad.length} tagged attraction`);
}
sf.close();

// ---------- 5) buildExam quotas ----------
console.log('5) buildExam() quota compliance: 1000 exams per step');
{
  const tmp = new URL('../node_modules/.tmp/', import.meta.url);
  fs.mkdirSync(tmp, { recursive: true });
  let sel;
  try {
    for (const name of ['types', 'selection']) {
      const input = fs.readFileSync(new URL(`src/lib/${name}.ts`, root), 'utf8');
      const output = stripTypeScriptTypes(input).replaceAll("'./types'", "'./types.mjs'");
      fs.writeFileSync(new URL(`${name}.mjs`, tmp), output);
    }
    sel = await import(new URL('selection.mjs?v=' + Date.now(), tmp).href);
  } catch (e) { fail('cannot compile selection.ts: ' + e.message); }
  if (sel) {
    for (const step of [1, 2, 3, 4, 5]) {
      const bp = sel.EXAM_BLUEPRINT[step];
      if (JSON.stringify(bp) !== JSON.stringify(BLUEPRINT[step])) fail(`step ${step} blueprint differs from expected: ${JSON.stringify(bp)}`);
      if (Object.values(bp).reduce((a, b) => a + b, 0) !== 15) fail(`step ${step} blueprint does not sum to 15`);
      let ok = 0;
      let recent = [];
      for (let k = 0; k < 1000; k++) {
        // alternate: fresh exam, and exam with many recently-seen ids (stress the fallback paths)
        const exam = sel.buildExam(puzzles, step, k % 2 ? recent : []);
        let good = true;
        if (exam.length !== 15) { good = false; fail(`step ${step} exam #${k} has ${exam.length} puzzles`); }
        if (new Set(exam.map((p) => p.id)).size !== exam.length) { good = false; fail(`step ${step} exam #${k} has duplicates`); }
        if (exam.some((p) => p.step !== step)) { good = false; fail(`step ${step} exam #${k} contains other step`); }
        for (const [topic, q] of Object.entries(BLUEPRINT[step])) {
          const n = exam.filter((p) => p.topic === topic).length;
          if (n !== q) { good = false; fail(`step ${step} exam #${k}: topic ${topic} count ${n} != quota ${q}`); }
        }
        for (const [topic, subs] of Object.entries(SUBS)) {
          if (!TOPICS[step].includes(topic)) continue;
          for (const [s, min] of Object.entries(subs)) {
            const n = exam.filter((p) => p.topic === topic && p.subtopic === s).length;
            if (n < min) { good = false; fail(`step ${step} exam #${k}: ${topic}/${s} count ${n} < ${min}`); }
          }
        }
        if (step === 4 && !(exam.some((p) => p.topic === 'attraction') && exam.some((p) => p.topic === 'blocking'))) { good = false; fail(`step 4 exam #${k} misses attraction or blocking`); }
        if (good) ok++;
        recent = [...recent, ...exam.map((p) => p.id)].slice(-60);
      }
      console.log(`  Step ${step}: ${ok}/1000 exams satisfy topic + subtopic quotas`);
    }
  }
}

// ---------- 6) i18n ----------
console.log('6) i18n key parity (nl, en, de, ru)');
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
const dicts = { en: extract('en'), nl: extract('nl'), de: extract('de'), ru: extract('ru') };
const allKeys = new Set([...Object.keys(dicts.en), ...Object.keys(dicts.nl), ...Object.keys(dicts.de), ...Object.keys(dicts.ru)]);
for (const lang of ['nl', 'en', 'de', 'ru']) {
  const d = dicts[lang];
  const missing = [...allKeys].filter((k) => !(k in d) || d[k].trim() === '');
  const phMismatch = [...allKeys].filter((k) => k in d && k in dicts.en && JSON.stringify((dicts.en[k].match(/\{\w+\}/g) || []).sort()) !== JSON.stringify((d[k].match(/\{\w+\}/g) || []).sort()));
  if (missing.length) fail(`${lang} missing: ${missing.join(', ')}`);
  if (phMismatch.length) fail(`${lang} placeholder mismatch: ${phMismatch.join(', ')}`);
  console.log(`  ${lang}: ${Object.keys(d).length} keys, missing ${missing.length}, placeholder mismatches ${phMismatch.length}`);
}
for (const step of [1, 2, 3, 4, 5]) for (const t of TOPICS[step]) if (!allKeys.has(`topic_${step}_${t}`)) fail(`no label topic_${step}_${t}`);
if ([...allKeys].some((k) => k.includes('attractionBlocking'))) fail('legacy i18n key attractionBlocking still present');
for (const p of puzzles) if (p.promptKey && !allKeys.has(p.promptKey)) fail(`no promptKey ${p.promptKey}`);


// ---------- 7) History compatibility regression test for retired puzzles ----------
console.log('7) Retired puzzle history-review regression test (cur_s4_qvp1..6, defenseMate1 x8, cur_s2_rm07..12)');
{
  const retired = JSON.parse(fs.readFileSync(new URL('src/data/retiredPuzzles.json', root), 'utf8'));
  const activeIds = new Set(puzzles.map((p) => p.id));
  const retiredIds = ['cur_s4_qvp1', 'cur_s4_qvp2', 'cur_s4_qvp3', 'cur_s4_qvp4', 'cur_s4_qvp5', 'cur_s4_qvp6',
    'eEYmJ', 'nr5Ta', 'WlOHH', 'z06TZ', 'Uf9iE', 'H5gFP', 'Lc5V8', 'X3vam',
    'cur_s2_rm07', 'cur_s2_rm08', 'cur_s2_rm09', 'cur_s2_rm10', 'cur_s2_rm11', 'cur_s2_rm12'];
  const replacementIds = ['cur_s4_qvp7', 'cur_s4_qvp8', 'cur_s4_qvp9', 'cur_s4_qvp10', 'cur_s4_qvp11', 'cur_s4_qvp12',
    ...Array.from({ length: 8 }, (_, i) => 'cur_s1_dm_' + String(i + 1).padStart(2, '0')),
    'cur_s2_rm13', 'cur_s2_rm14', 'cur_s2_rm15', 'cur_s2_rm16', 'cur_s2_rm17', 'cur_s2_rm18'];
  if (retired.length !== 20 || new Set(retired.map((p) => p.id)).size !== 20) fail('retiredPuzzles.json must contain exactly 20 unique puzzles, got ' + retired.length);

  for (const id of retiredIds) {
    if (activeIds.has(id)) fail(`retired puzzle ${id} must not be in active puzzles.json`);
    if (!retired.some((p) => p.id === id)) fail(`retired puzzle ${id} missing from src/data/retiredPuzzles.json`);
  }
  for (const id of replacementIds) {
    if (!activeIds.has(id)) fail(`replacement puzzle ${id} missing from active puzzles.json`);
  }

  // Compile puzzleEngine.ts + historyLookup.ts and verify pre-update saved exam resolution
  const tmp = new URL('../node_modules/.tmp/', import.meta.url);
  fs.mkdirSync(tmp, { recursive: true });
  for (const name of ['puzzleEngine', 'historyLookup']) {
    const input = fs.readFileSync(new URL(`src/lib/${name}.ts`, root), 'utf8');
    const output = stripTypeScriptTypes(input)
      .replaceAll("'./types'", "'./types.mjs'")
      .replaceAll("'./puzzleEngine'", "'./puzzleEngine.mjs'");
    fs.writeFileSync(new URL(`${name}.mjs`, tmp), output);
  }
  const hl = await import(new URL('historyLookup.mjs?v=' + Date.now(), tmp).href);

  // Reproduce exact pre-update exam case: cur_s4_qvp1 with original board and wrong move h7b7
  const origQvp1StartFen = '8/7Q/8/3K4/8/8/4p3/3k4 w - - 0 2';
  const preUpdateRecord = {
    id: 'legacy-exam-1',
    step: 4,
    date: '2026-12-20T12:00:00.000Z',
    score: 14,
    total: 15,
    passed: true,
    topicStats: { seventhRankQvsP: { correct: 1, total: 2 } },
    missed: ['cur_s4_qvp1'],
    missedDetails: [
      {
        puzzleId: 'cur_s4_qvp1',
        wrongMove: { from: 'h7', to: 'b7' },
        wrongFen: origQvp1StartFen,
      },
    ],
  };

  const resolved = hl.resolveMissedFromRecord(preUpdateRecord, puzzles, retired);
  if (resolved.length !== 1 || resolved[0].puzzle.id !== 'cur_s4_qvp1') {
    fail('history regression: failed to resolve retired cur_s4_qvp1');
  } else {
    const tabs = hl.computeReviewTabs(resolved[0].puzzle, resolved[0].wrongMove, resolved[0].wrongFen);
    const fenKey = (f) => f.split(' ').slice(0, 4).join(' ');
    if (tabs.missedPly !== 0) fail(`history regression: cur_s4_qvp1 missedPly=${tabs.missedPly} (expected 0)`);
    if (fenKey(tabs.positionFen) !== fenKey(origQvp1StartFen)) {
      fail(`history regression: Position FEN mismatch: ${tabs.positionFen} vs ${origQvp1StartFen}`);
    }
    if (tabs.solutionMove.from !== 'h7' || tabs.solutionMove.to !== 'd3') {
      fail(`history regression: Solution move mismatch: ${tabs.solutionMove.from}${tabs.solutionMove.to} (expected h7d3)`);
    }
    // Verify both Solution move and Your move are legal on the same Position FEN
    const cSol = new Chess(tabs.positionFen);
    const mSol = cSol.move({ from: tabs.solutionMove.from, to: tabs.solutionMove.to });
    if (cSol.fen() !== tabs.solutionFen) fail('history regression: Solution FEN does not match playing solution move on Position FEN');
    const cWrong = new Chess(tabs.positionFen);
    const mWrong = cWrong.move({ from: 'h7', to: 'b7' });
    if (cWrong.fen() !== tabs.mistakeFen) fail('history regression: Your move FEN does not match playing h7b7 on Position FEN');
    void mSol; void mWrong;
  }

  // Reproduce exact pre-update Step 2 exam case: cur_s2_rm07 with original board and wrong move g2h2
  const origRm07StartFen = '7k/8/5K2/8/8/8/6R1/8 w - - 1 2';
  const preUpdateStep2Record = {
    id: 'legacy-exam-step2-rm07',
    step: 2,
    date: '2026-12-22T12:00:00.000Z',
    score: 14,
    total: 15,
    passed: true,
    topicStats: { rookMate: { correct: 1, total: 2 } },
    missed: ['cur_s2_rm07'],
    missedDetails: [
      {
        puzzleId: 'cur_s2_rm07',
        wrongMove: { from: 'g2', to: 'h2' },
        wrongFen: origRm07StartFen,
      },
    ],
  };

  const resolvedRm07 = hl.resolveMissedFromRecord(preUpdateStep2Record, puzzles, retired);
  if (resolvedRm07.length !== 1 || resolvedRm07[0].puzzle.id !== 'cur_s2_rm07') {
    fail('history regression: failed to resolve retired cur_s2_rm07');
  } else {
    const tabs = hl.computeReviewTabs(resolvedRm07[0].puzzle, resolvedRm07[0].wrongMove, resolvedRm07[0].wrongFen);
    const fenKey = (f) => f.split(' ').slice(0, 4).join(' ');
    if (tabs.missedPly !== 0) fail(`history regression: cur_s2_rm07 missedPly=${tabs.missedPly} (expected 0)`);
    if (fenKey(tabs.positionFen) !== fenKey(origRm07StartFen)) {
      fail(`history regression: cur_s2_rm07 Position FEN mismatch: ${tabs.positionFen} vs ${origRm07StartFen}`);
    }
    if (tabs.solutionMove.from !== 'f6' || tabs.solutionMove.to !== 'f7') {
      fail(`history regression: cur_s2_rm07 Solution move mismatch: ${tabs.solutionMove.from}${tabs.solutionMove.to} (expected f6f7)`);
    }
    const cSol = new Chess(tabs.positionFen);
    cSol.move({ from: tabs.solutionMove.from, to: tabs.solutionMove.to });
    if (cSol.fen() !== tabs.solutionFen) fail('history regression: cur_s2_rm07 Solution FEN does not match playing solution move on Position FEN');
    const cWrong = new Chess(tabs.positionFen);
    cWrong.move({ from: 'g2', to: 'h2' });
    if (cWrong.fen() !== tabs.mistakeFen) fail('history regression: cur_s2_rm07 Your move FEN does not match playing g2h2 on Position FEN');
  }

  // Verify every retired puzzle against both saved record formats, including exact board states.
  for (const rp of retired) {
    const c = new Chess(rp.fen);
    c.move(uci(rp.moves[0]));
    const startFen = c.fen();
    const wrong = c.moves({ verbose: true }).find(m => m.lan !== rp.moves[1]);
    const wrongMove = wrong && { from: wrong.from, to: wrong.to, promotion: wrong.promotion };
    const rec = {
      id: 'legacy-' + rp.id, step: rp.step, date: '2026-12-20T12:00:00.000Z',
      score: 14, total: 15, passed: true, topicStats: {},
      missed: [rp.id], missedDetails: [{ puzzleId: rp.id, wrongFen: startFen, wrongMove }],
    };
    const res = hl.resolveMissedFromRecord(rec, puzzles, retired);
    if (res.length !== 1 || res[0].puzzle.fen !== rp.fen) {
      fail(`history regression: ${rp.id} did not resolve original FEN`);
      continue;
    }
    const tabs = hl.computeReviewTabs(res[0].puzzle, res[0].wrongMove, res[0].wrongFen);
    if (tabs.positionFen !== startFen) fail(`history regression: ${rp.id} positionFen mismatch`);
    c.move(uci(rp.moves[1]));
    if (tabs.solutionFen !== c.fen()) fail(`history regression: ${rp.id} solutionFen mismatch`);
    if (wrongMove) {
      const wrongBoard = new Chess(startFen); wrongBoard.move(wrongMove);
      if (tabs.mistakeFen !== wrongBoard.fen()) fail(`history regression: ${rp.id} mistakeFen mismatch`);
    }
    const legacy = hl.resolveMissedFromRecord({ ...rec, missedDetails: undefined }, puzzles, retired);
    if (legacy.length !== 1 || legacy[0].puzzle.fen !== rp.fen) fail(`history regression: ${rp.id} legacy ID did not resolve`);
  }
  console.log(`  ${retired.length} retired puzzles: excluded from active bank, resolved in history review with matching Position/Solution/Your move`);
  // Corrupted history record guard: illegal wrongMove / bad wrongFen must not throw
  {
    const p0 = puzzles[0];
    const pc = new Chess(p0.fen); pc.move(uci(p0.moves[0]));
    const startFen = pc.fen();
    const cases = [
      [{ from: 'a1', to: 'h8' }, startFen, 'illegal wrongMove'],
      [{ from: 'e2', to: 'e4' }, 'garbage-fen', 'garbage wrongFen'],
      [{ from: 'e2', to: 'e4' }, 123, 'non-string wrongFen'],
      [{ from: 'e2', to: 'e4' }, new Chess().fen(), 'unrelated valid wrongFen'],
    ];
    for (const [wm, wf, label] of cases) {
      try {
        const t = hl.computeReviewTabs(p0, wm, wf);
        if (t.positionFen !== startFen || t.missedPly !== 0 || !t.solutionFen || t.mistakeFen !== undefined) fail(`corrupt guard: ${label} returned bad tabs`);
      } catch (e) { fail(`corrupt guard: ${label} threw ${e.message}`); }
    }
    // valid later-ply mistake must still show Your move
    const deep = puzzles.find(p => p.moves.length >= 4);
    const dc = new Chess(deep.fen); dc.move(uci(deep.moves[0])); dc.move(uci(deep.moves[1])); dc.move(uci(deep.moves[2]));
    const ply2 = dc.fen();
    const dw = dc.moves({ verbose: true }).find(m => m.lan !== deep.moves[3]);
    if (dw) {
      const t = hl.computeReviewTabs(deep, { from: dw.from, to: dw.to, promotion: dw.promotion }, ply2);
      const exp = new Chess(ply2); exp.move({ from: dw.from, to: dw.to, promotion: dw.promotion });
      if (t.missedPly !== 2 || t.positionFen !== ply2 || t.mistakeFen !== exp.fen()) fail(`corrupt guard: valid later-ply mistake (${deep.id}) broken`);
    } else fail('corrupt guard: no later-ply test move');
    console.log('  corrupted history records (illegal move, garbage/non-string/unrelated wrongFen) degrade safely; valid later-ply mistake preserved');
  }
}


// ---------- 8) Openings dataset validation (unified catalog #19) ----------
console.log('8) Openings dataset (unified sides, beginner learning order, legacy IDs, 4-language parity)');
{
  const openings = JSON.parse(fs.readFileSync(new URL('src/data/openings.json', root), 'utf8'));
  const requiredLangs = ['nl', 'en', 'de', 'ru'];
  const seenOpeningIds = new Set();
  const seenLineIds = new Set();
  let lineCount = 0;
  let plyCount = 0;

  if (!Array.isArray(openings) || openings.length === 0) fail('openings.json is empty');

  // Beginner-oriented learning sequence, approved for #23.
  const expectedOrder = ['italian', 'spanish', 'scotch', 'london', 'queens-gambit', 'petrov', 'caro-kann', 'french', 'sicilian', 'slav'];
  const mainOpenings = openings.filter((o) => o.category === 'opening');
  const gotOrder = mainOpenings.map((o) => o.id);
  if (JSON.stringify(gotOrder) !== JSON.stringify(expectedOrder)) {
    fail(`main openings order mismatch: got ${JSON.stringify(gotOrder)}, expected ${JSON.stringify(expectedOrder)}`);
  }

  for (const op of openings) {
    if (!op.id || seenOpeningIds.has(op.id)) fail(`duplicate/missing opening id: ${op.id}`);
    seenOpeningIds.add(op.id);
    if (op.category !== 'opening' && op.category !== 'trap') fail(`opening ${op.id}: invalid category ${op.category}`);
    for (const l of requiredLangs) {
      if (!op.title || typeof op.title[l] !== 'string' || !op.title[l].trim()) {
        fail(`opening ${op.id}: missing title[${l}]`);
      }
    }
    try {
      new Chess(op.previewFen);
    } catch {
      fail(`opening ${op.id}: invalid previewFen`);
    }
    if (!op.sides || typeof op.sides !== 'object') {
      fail(`opening ${op.id}: missing sides object`);
      continue;
    }
    if (op.category === 'opening') {
      if (!Array.isArray(op.sides.w) || op.sides.w.length === 0) fail(`opening ${op.id}: missing White lines`);
      if (!Array.isArray(op.sides.b) || op.sides.b.length === 0) fail(`opening ${op.id}: missing Black lines`);
    } else {
      const hasAny = (Array.isArray(op.sides.w) && op.sides.w.length > 0) || (Array.isArray(op.sides.b) && op.sides.b.length > 0);
      if (!hasAny) fail(`trap ${op.id}: no lines for either side`);
    }

    for (const side of ['w', 'b']) {
      const lines = op.sides[side];
      if (!lines) continue;
      if (!Array.isArray(lines) || lines.length === 0) fail(`opening ${op.id}: empty lines for side ${side}`);
      for (const line of lines) {
        if (!line.id || seenLineIds.has(line.id)) fail(`duplicate/missing line id: ${line.id}`);
        seenLineIds.add(line.id);
        for (const l of requiredLangs) {
          if (!line.title || typeof line.title[l] !== 'string' || !line.title[l].trim()) {
            fail(`line ${line.id}: missing title[${l}]`);
          }
        }
        const c = new Chess();
        if (!Array.isArray(line.moves) || line.moves.length < 8) fail(`line ${line.id}: too few moves`);
        for (let i = 0; i < line.moves.length; i++) {
          const turn = c.turn();
          const mv = line.moves[i];
          const applied = c.move(mv.san);
          if (!applied) {
            fail(`line ${line.id}: illegal move #${i + 1} (${mv.san})`);
            break;
          }
          if (turn === side) {
            for (const l of requiredLangs) {
              if (!mv.why || typeof mv.why[l] !== 'string' || !mv.why[l].trim()) {
                fail(`line ${line.id}: move #${i + 1} (${mv.san}) missing why[${l}]`);
              }
            }
          }
          plyCount++;
        }
        lineCount++;
      }
    }
  }

  // Verify ALL 28 legacy line IDs are preserved verbatim (including Fried Liver / Polerio under Italian)
  const legacyLineIds = [
    'italian-giuoco-piano', 'italian-pianissimo', 'italian-two-knights',
    'london-classical', 'london-vs-bf5',
    'qg-declined', 'qg-accepted',
    'sicilian-open', 'sicilian-bowdler', 'sicilian-closed',
    'caro-classical', 'caro-advance',
    'french-advance', 'french-exchange',
    'slav-main', 'slav-quiet',
    'def-italian-bc5', 'def-italian-nf6',
    'def-london-c5', 'def-london-qb6',
    'def-qg-qgd', 'def-qg-c5-break',
    'trap-scholar-qh5', 'trap-scholar-bc4',
    'trap-fl-sac', 'trap-fl-na5', 'trap-fld-polerio',
    'trap-legal-main',
  ];
  for (const id of legacyLineIds) {
    if (!seenLineIds.has(id)) fail(`legacy line ID lost (breaks progress): ${id}`);
  }

  // Classical expansion: preserve all published repertoire IDs.
  for (const id of ["italian-w-evans", "italian-b-evans", "italian-b-classical-center", "spanish-w-exchange", "spanish-b-exchange", "spanish-w-open", "spanish-b-open", "scotch-w-gambit", "scotch-b-gambit", "london-w-indian", "london-b-indian", "queens-gambit-b-accepted", "queens-gambit-w-exchange", "queens-gambit-b-exchange", "petrov-w-steinitz"]) if (!seenLineIds.has(id)) fail(`classical line ID lost: ${id}`);

  // Four-family classical expansion: retain stable progress IDs.
  for (const id of ["caro-b-exchange", "caro-b-panov", "caro-w-classical", "caro-w-panov", "french-b-classical", "french-b-tarrasch", "french-b-winawer", "french-w-exchange", "french-w-tarrasch", "french-w-winawer", "sicilian-b-alapin", "sicilian-b-dragon", "sicilian-w-closed", "sicilian-w-dragon", "slav-b-exchange", "slav-b-semi-slav", "slav-w-quiet", "slav-w-semi-slav"]) if (!seenLineIds.has(id)) fail(`classical line ID lost: ${id}`);

  // Verify Fried Liver / Polerio lines live inside Italian Game
  const italian = openings.find((o) => o.id === 'italian');
  const itWhiteIds = new Set((italian?.sides?.w ?? []).map((l) => l.id));
  const itBlackIds = new Set((italian?.sides?.b ?? []).map((l) => l.id));
  if (!itWhiteIds.has('trap-fl-sac') || !itWhiteIds.has('trap-fl-na5')) {
    fail('Fried Liver White lines must be inside Italian Game sides.w');
  }
  if (!itBlackIds.has('trap-fld-polerio')) {
    fail('Fried Liver Polerio Black line must be inside Italian Game sides.b');
  }

  console.log(`  ${openings.length} openings/traps (${mainOpenings.length} unified main + ${openings.length - mainOpenings.length} traps), ${lineCount} lines, ${plyCount} plies validated across nl/en/de/ru; all ${legacyLineIds.length} legacy line IDs preserved`);
}

// ---------- 9) Openings UI regression (browser) ----------
{
  const r = spawn(process.execPath, [new URL('scripts/verify-openings-ui.mjs', root).pathname], { stdio: 'inherit' });
  const code = await new Promise((res) => r.on('exit', res));
  if (code !== 0) fail('openings UI regression tests failed');
}

// ---------- 10) Study guided board vs unguided Drill (browser, Issue #15) ----------
{
  const r = spawn(process.execPath, [new URL('scripts/verify-study-guided.mjs', root).pathname], { stdio: 'inherit' });
  const code = await new Promise((res) => r.on('exit', res));
  if (code !== 0) fail('study guided regression tests failed');
}

// ---------- 11) Study move navigation (browser, Issue #18) ----------
{
  const r = spawn(process.execPath, [new URL('scripts/verify-study-nav.mjs', root).pathname], { stdio: 'inherit' });
  const code = await new Promise((res) => r.on('exit', res));
  if (code !== 0) fail('study navigation regression tests failed');
}

// ---------- 12) Steps Practice Hint & controls layout (browser, Issue #26) ----------
{
  const r = spawn(process.execPath, [new URL('scripts/verify-practice-layout.mjs', root).pathname], { stdio: 'inherit' });
  const code = await new Promise((res) => r.on('exit', res));
  if (code !== 0) fail('practice layout regression tests failed');
}

console.log(`elapsed: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
