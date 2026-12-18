// Builds src/data/puzzles.json aligned with the official KNSB Stappenmethode Steps 1-4 syllabus.
// Uses real Lichess CC0 puzzles + curated textbook endgame/rule positions, verified with chess.js + Stockfish 17.1 (MultiPV=2, depth 16).
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { Chess } from 'chess.js';

const CAND_PATH = process.argv[2] || '/tmp/lichess_candidates.json';
const OUT_PATH = new URL('../src/data/puzzles.json', import.meta.url);
const SF_DEPTH = 16;

class Stockfish {
  constructor() {
    this.proc = spawn('/usr/games/stockfish', [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.buf = '';
    this.waiter = null;
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buf += chunk;
      const lines = this.buf.split('\n');
      this.buf = lines.pop() ?? '';
      for (const line of lines) {
        const l = line.trim();
        if (this.waiter) {
          this.waiter.lines.push(l);
          if (l.startsWith(this.waiter.token)) {
            const w = this.waiter;
            this.waiter = null;
            w.resolve(w.lines);
          }
        }
      }
    });
  }
  send(cmd) { this.proc.stdin.write(cmd + '\n'); }
  wait(token) { return new Promise((resolve) => { this.waiter = { token, lines: [], resolve }; }); }
  async init() {
    this.send('uci'); const uciLines = await this.wait('uciok');
    this.version = uciLines.find((l) => l.startsWith('id name '))?.replace('id name ', '') || 'Stockfish';
    this.send('setoption name Threads value 1');
    this.send('setoption name Hash value 16');
    this.send('setoption name MultiPV value 2');
    this.send('isready'); await this.wait('readyok');
  }
  async analyze(fen, depth = SF_DEPTH) {
    this.send('ucinewgame'); this.send('isready'); await this.wait('readyok');
    this.send('position fen ' + fen);
    this.send('go depth ' + depth);
    const lines = await this.wait('bestmove');
    const pvs = {};
    for (const l of lines) {
      if (l.startsWith('info ') && l.includes(' multipv ') && l.includes(' pv ')) {
        const mi = l.match(/multipv (\d+)/);
        const ms = l.match(/score (cp|mate) (-?\d+)/);
        const mp = l.match(/ pv (.+)$/);
        if (mi && ms && mp) {
          const idx = Number(mi[1]);
          const kind = ms[1], val = Number(ms[2]);
          const cp = kind === 'mate'
            ? (val > 0 ? 100000 - Math.abs(val) * 1000 : -100000 + Math.abs(val) * 1000)
            : val;
          pvs[idx] = { kind, val, cp, pv: mp[1].trim().split(/\s+/) };
        }
      }
    }
    return pvs;
  }
  close() { this.send('quit'); }
}

const uci = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });

function checkLegal(fen, moves) {
  let c;
  try { c = new Chess(fen); } catch { return { ok: false, why: 'bad fen' }; }
  if (moves.length < 2 || moves.length % 2 !== 0) return { ok: false, why: 'bad length' };
  try { c.move(uci(moves[0])); } catch { return { ok: false, why: 'illegal setup' }; }
  if (c.isGameOver()) return { ok: false, why: 'game over after setup' };
  const startFen = c.fen();
  for (let i = 1; i < moves.length; i++) {
    try { c.move(uci(moves[i])); } catch { return { ok: false, why: 'illegal move ' + moves[i] }; }
  }
  const mate = c.isCheckmate();
  const t0 = new Chess(startFen);
  t0.move(uci(moves[1]));
  if (t0.isCheckmate()) {
    const s = new Chess(startFen);
    let mates = 0;
    for (const m of s.moves({ verbose: true })) {
      const t = new Chess(startFen); t.move(m);
      if (t.isCheckmate()) mates++;
    }
    if (mates > 1) return { ok: false, why: 'ambiguous mate in 1' };
  }
  return { ok: true, startFen, mate };
}

async function sfUnique(sf, startFen, expectedMove, mode = 'win') {
  const pvs = await sf.analyze(startFen, SF_DEPTH);
  const pv1 = pvs[1], pv2 = pvs[2];
  if (!pv1 || pv1.pv[0] !== expectedMove) return { ok: false, pv1, pv2, why: 'not PV1' };
  if (!pv2) return { ok: true, pv1, pv2, gap: 99999 };
  const gap = pv1.cp - pv2.cp;
  if (mode === 'mate') {
    const ok = pv1.kind === 'mate' && pv1.val > 0 && (pv2.kind !== 'mate' || pv2.val <= 0 || pv2.val > pv1.val);
    return { ok, pv1, pv2, gap };
  }
  if (mode === 'stalemate') {
    const ok = Math.abs(pv1.cp) <= 50 && pv2.cp <= -300;
    return { ok, pv1, pv2, gap };
  }
  if (mode === 'defense') {
    const ok = pv1.cp >= -50 && pv2.cp <= -250 && gap >= 200;
    return { ok, pv1, pv2, gap };
  }
  return { ok: gap >= 200, pv1, pv2, gap };
}

// Curated textbook positions (all verified by Stockfish 17.1 MultiPV=2 depth 16)
const CURATED_S1_CASTLING = [
  { id: 'cur_s1_cast1', step: 1, topic: 'specialRules', rating: 760, promptKey: 'prompt_castle', themes: ['castling', 'mateIn1', 'oneMove'], fen: '8/8/8/8/R4k2/2N1p1p1/8/4K2R b K - 0 1', moves: ['f4f3', 'e1g1'], sfMode: 'mate' },
  { id: 'cur_s1_cast2', step: 1, topic: 'specialRules', rating: 780, promptKey: 'prompt_castle', themes: ['castling', 'mateIn1', 'oneMove'], fen: '8/8/8/8/3k3R/2p1p1N1/8/R3K3 b Q - 0 1', moves: ['d4d3', 'e1c1'], sfMode: 'mate' },
  { id: 'cur_s1_cast3', step: 1, topic: 'specialRules', rating: 800, promptKey: 'prompt_castle', themes: ['castling', 'mateIn1', 'oneMove'], fen: '4k2r/8/2n1P1P1/r4K2/8/8/8/8 w k - 0 1', moves: ['f5f6', 'e8g8'], sfMode: 'mate' },
];

const CURATED_S1_STALEMATE = [
  { id: 'cur_s1_pat1', step: 1, topic: 'specialRules', rating: 720, promptKey: 'prompt_avoidStalemate', themes: ['endgame', 'mateIn1', 'oneMove', 'stalemate'], fen: '6k1/R7/6K1/8/8/8/8/8 b - - 0 1', moves: ['g8h8', 'a7a8'], sfMode: 'mate' },
  { id: 'cur_s1_pat2', step: 1, topic: 'specialRules', rating: 740, promptKey: 'prompt_avoidStalemate', themes: ['endgame', 'mateIn1', 'oneMove', 'stalemate'], fen: '1k6/7R/1K6/8/8/8/8/8 b - - 0 1', moves: ['b8a8', 'h7h8'], sfMode: 'mate' },
  { id: 'cur_s1_pat3', step: 1, topic: 'specialRules', rating: 850, promptKey: 'prompt_forceStalemate', themes: ['endgame', 'oneMove', 'stalemate'], fen: '8/8/8/8/8/4pk1p/1R2q2P/7K b - - 0 1', moves: ['e2f2', 'b2f2'], sfMode: 'stalemate' },
  { id: 'cur_s1_pat4', step: 1, topic: 'specialRules', rating: 860, promptKey: 'prompt_forceStalemate', themes: ['endgame', 'oneMove', 'stalemate'], fen: 'k7/p2Q2r1/P1KP4/8/8/8/8/8 w - - 0 1', moves: ['d7c7', 'g7c7'], sfMode: 'stalemate' },
];

const CURATED_S2_ROOKMATE = [
  { id: 'cur_s2_rm01', step: 2, topic: 'rookMate', rating: 960, themes: ['endgame', 'mateIn1', 'rookMate'], fen: '4k3/R7/3K4/8/8/8/8/8 b - - 0 1', moves: ['e8d8', 'a7a8'], sfMode: 'mate' },
  { id: 'cur_s2_rm02', step: 2, topic: 'rookMate', rating: 970, themes: ['endgame', 'mateIn1', 'rookMate'], fen: '8/8/8/8/8/5K2/7R/6k1 b - - 0 1', moves: ['g1f1', 'h2h1'], sfMode: 'mate' },
  { id: 'cur_s2_rm03', step: 2, topic: 'rookMate', rating: 980, themes: ['endgame', 'mateIn1', 'rookMate'], fen: '8/8/8/2K5/k7/8/1R6/8 b - - 0 1', moves: ['a4a5', 'b2a2'], sfMode: 'mate' },
  { id: 'cur_s2_rm04', step: 2, topic: 'rookMate', rating: 990, themes: ['endgame', 'mateIn1', 'rookMate'], fen: '8/8/6R1/8/7k/5K2/8/8 b - - 0 1', moves: ['h4h3', 'g6h6'], sfMode: 'mate' },
  { id: 'cur_s2_rm05', step: 2, topic: 'rookMate', rating: 1000, themes: ['endgame', 'mateIn1', 'rookMate'], fen: '8/8/8/8/8/4k3/1r6/3K4 w - - 0 1', moves: ['d1e1', 'b2b1'], sfMode: 'mate' },
  { id: 'cur_s2_rm06', step: 2, topic: 'rookMate', rating: 1010, themes: ['endgame', 'mateIn1', 'rookMate'], fen: '8/r7/8/8/8/7k/8/6K1 w - - 0 1', moves: ['g1h1', 'a7a1'], sfMode: 'mate' },
  { id: 'cur_s2_rm07', step: 2, topic: 'rookMate', rating: 1080, themes: ['endgame', 'mateIn2', 'rookMate'], fen: '6k1/8/5K2/8/8/8/6R1/8 b - - 0 1', moves: ['g8h8', 'f6f7', 'h8h7', 'g2h2'], sfMode: 'mate' },
  { id: 'cur_s2_rm08', step: 2, topic: 'rookMate', rating: 1100, themes: ['endgame', 'mateIn2', 'rookMate'], fen: '1k6/8/2K5/8/8/8/1R6/8 b - - 0 1', moves: ['b8a8', 'c6c7', 'a8a7', 'b2a2'], sfMode: 'mate' },
  { id: 'cur_s2_rm09', step: 2, topic: 'rookMate', rating: 1120, themes: ['endgame', 'mateIn2', 'rookMate'], fen: '8/1r6/8/8/8/2k5/8/1K6 w - - 0 1', moves: ['b1a1', 'c3c2', 'a1a2', 'b7a7'], sfMode: 'mate' },
  { id: 'cur_s2_rm10', step: 2, topic: 'rookMate', rating: 1140, themes: ['endgame', 'mateIn2', 'rookMate'], fen: '8/6r1/8/8/8/5k2/8/6K1 w - - 0 1', moves: ['g1h1', 'f3f2', 'h1h2', 'g7h7'], sfMode: 'mate' },
  { id: 'cur_s2_rm11', step: 2, topic: 'rookMate', rating: 1160, themes: ['endgame', 'mateIn2', 'rookMate'], fen: '8/7k/5K2/8/8/8/8/6R1 b - - 0 1', moves: ['h7h8', 'f6f7', 'h8h7', 'g1h1'], sfMode: 'mate' },
  { id: 'cur_s2_rm12', step: 2, topic: 'rookMate', rating: 1180, themes: ['endgame', 'mateIn2', 'rookMate'], fen: '8/k7/2K5/8/8/8/8/1R6 b - - 0 1', moves: ['a7a8', 'c6c7', 'a8a7', 'b1a1'], sfMode: 'mate' },
];

const CURATED_S3_PAWNENDGAME = [
  // 6 Rule of the Square (het vierkant)
  { id: 'cur_s3_sq01', step: 3, topic: 'pawnEndgame3', rating: 1320, themes: ['endgame', 'pawnEndgame', 'ruleOfSquare'], fen: '6k1/8/8/p3K3/8/8/8/8 b - - 0 1', moves: ['a5a4', 'e5d4'], sfMode: 'defense' },
  { id: 'cur_s3_sq02', step: 3, topic: 'pawnEndgame3', rating: 1340, themes: ['endgame', 'pawnEndgame', 'ruleOfSquare'], fen: '8/8/6k1/8/P7/8/8/2K5 b - - 0 1', moves: ['g6f6', 'a4a5'], sfMode: 'win' },
  { id: 'cur_s3_sq03', step: 3, topic: 'pawnEndgame3', rating: 1360, themes: ['endgame', 'pawnEndgame', 'ruleOfSquare'], fen: '8/8/8/8/3k3P/8/8/6K1 w - - 0 1', moves: ['h4h5', 'd4e5'], sfMode: 'defense' },
  { id: 'cur_s3_sq04', step: 3, topic: 'pawnEndgame3', rating: 1390, themes: ['endgame', 'pawnEndgame', 'ruleOfSquare'], fen: '8/8/8/k7/8/8/7P/6K1 b - - 0 1', moves: ['a5b5', 'h2h4'], sfMode: 'win' },
  { id: 'cur_s3_sq05', step: 3, topic: 'pawnEndgame3', rating: 1410, themes: ['endgame', 'pawnEndgame', 'ruleOfSquare'], fen: '7k/8/8/1p3K2/8/8/8/8 b - - 0 1', moves: ['b5b4', 'f5e4'], sfMode: 'defense' },
  { id: 'cur_s3_sq06', step: 3, topic: 'pawnEndgame3', rating: 1430, themes: ['endgame', 'pawnEndgame', 'ruleOfSquare'], fen: '1k6/8/8/2K3p1/8/8/8/8 b - - 0 1', moves: ['g5g4', 'c5d4'], sfMode: 'defense' },
  // 6 Key Squares & Opposition (sleutelvelden)
  { id: 'cur_s3_ks01', step: 3, topic: 'pawnEndgame3', rating: 1440, themes: ['endgame', 'pawnEndgame', 'keySquares'], fen: '8/3k4/8/3K4/4P3/8/8/8 b - - 0 1', moves: ['d7e7', 'd5e5'], sfMode: 'win' },
  { id: 'cur_s3_ks02', step: 3, topic: 'pawnEndgame3', rating: 1460, themes: ['endgame', 'pawnEndgame', 'keySquares'], fen: '8/8/4k3/8/8/3PK3/8/8 w - - 0 1', moves: ['e3d4', 'e6d6'], sfMode: 'defense' },
  { id: 'cur_s3_ks03', step: 3, topic: 'pawnEndgame3', rating: 1480, themes: ['endgame', 'pawnEndgame', 'keySquares'], fen: '8/2k5/8/2PK4/8/8/8/8 w - - 0 1', moves: ['c5c6', 'c7c8'], sfMode: 'defense' },
  { id: 'cur_s3_ks04', step: 3, topic: 'pawnEndgame3', rating: 1500, themes: ['endgame', 'pawnEndgame', 'keySquares'], fen: '8/8/8/4p3/3k4/8/3K4/8 w - - 0 1', moves: ['d2e2', 'd4e4'], sfMode: 'win' },
  { id: 'cur_s3_ks05', step: 3, topic: 'pawnEndgame3', rating: 1520, themes: ['endgame', 'pawnEndgame', 'keySquares'], fen: '8/8/8/8/2pk4/8/2K5/8 b - - 0 1', moves: ['c4c3', 'c2c1'], sfMode: 'defense' },
  { id: 'cur_s3_ks06', step: 3, topic: 'pawnEndgame3', rating: 1540, themes: ['endgame', 'pawnEndgame', 'keySquares'], fen: '8/8/3k4/8/4K3/3P4/8/8 b - - 0 1', moves: ['d6c6', 'e4e5'], sfMode: 'win' },
];

const CURATED_S4_QVSP = [
  { id: 'cur_s4_qvp1', step: 4, topic: 'seventhRankQvsP', rating: 1640, themes: ['endgame', 'queenEndgame', 'advancedPawn'], fen: '8/8/2K5/8/8/4Q3/5pk1/8 w - - 0 1', moves: ['e3e2', 'g2g1'], sfMode: 'defense' },
  { id: 'cur_s4_qvp2', step: 4, topic: 'seventhRankQvsP', rating: 1660, themes: ['endgame', 'queenEndgame', 'advancedPawn'], fen: '8/8/5K2/8/8/3Q4/1kp5/8 w - - 0 1', moves: ['d3d2', 'b2b1'], sfMode: 'defense' },
  { id: 'cur_s4_qvp3', step: 4, topic: 'seventhRankQvsP', rating: 1680, themes: ['endgame', 'queenEndgame', 'advancedPawn'], fen: '8/8/5K2/8/8/3Q4/p7/1k6 w - - 0 1', moves: ['d3b3', 'b1a1'], sfMode: 'defense' },
  { id: 'cur_s4_qvp4', step: 4, topic: 'seventhRankQvsP', rating: 1700, themes: ['endgame', 'queenEndgame', 'advancedPawn'], fen: '6K1/7P/4q3/8/8/1k6/8/8 b - - 0 1', moves: ['e6g6', 'g8h8'], sfMode: 'defense' },
  { id: 'cur_s4_qvp5', step: 4, topic: 'seventhRankQvsP', rating: 1750, themes: ['endgame', 'queenEndgame', 'advancedPawn'], fen: '1K6/P7/3q4/8/8/5k2/8/8 b - - 0 1', moves: ['d6b6', 'b8a8'], sfMode: 'defense' },
  { id: 'cur_s4_qvp6', step: 4, topic: 'seventhRankQvsP', rating: 1770, themes: ['endgame', 'queenEndgame', 'advancedPawn'], fen: '8/8/1K6/8/8/4Q3/7p/6k1 w - - 0 1', moves: ['e3g3', 'g1h1'], sfMode: 'defense' },
];

const cands = JSON.parse(fs.readFileSync(CAND_PATH, 'utf8'));
const sf = new Stockfish();
await sf.init();
console.log('Engine:', sf.version, 'MultiPV=2 depth=' + SF_DEPTH);

const usedIds = new Set();
const usedFens = new Set();
const out = [];
let sfVerified = 0;

function addPuzzle(p) {
  usedIds.add(p.id);
  usedFens.add(p.fen);
  const rec = { id: p.id, step: p.step, topic: p.topic, fen: p.fen, moves: p.moves, rating: p.rating, themes: p.themes };
  if (p.promptKey) rec.promptKey = p.promptKey;
  out.push(rec);
}

async function addCurated(list, label) {
  let okCount = 0;
  for (const p of list) {
    const leg = checkLegal(p.fen, p.moves);
    if (!leg.ok) throw new Error(`Curated ${p.id} illegal: ${leg.why}`);
    const u = await sfUnique(sf, leg.startFen, p.moves[1], p.sfMode);
    if (!u.ok) {
      throw new Error(`Curated ${p.id} FAILED SF MultiPV=2: exp=${p.moves[1]} PV1=${u.pv1?.pv[0]}(${u.pv1?.kind}:${u.pv1?.val}) PV2=${u.pv2?.pv[0]}(${u.pv2?.kind}:${u.pv2?.val}) gap=${u.gap}`);
    }
    if (p.moves.length === 4) {
      const c2 = new Chess(leg.startFen);
      c2.move(uci(p.moves[1]));
      c2.move(uci(p.moves[2]));
      const u2 = await sfUnique(sf, c2.fen(), p.moves[3], 'mate');
      if (!u2.ok) throw new Error(`Curated ${p.id} move 2 FAILED SF`);
    }
    sfVerified++;
    okCount++;
    addPuzzle(p);
  }
  console.log(`  curated ${label}: ${okCount}/${list.length} PASSED Stockfish MultiPV=2`);
}

async function pickLichess(bucketName, step, topic, count, opts = {}) {
  const pool = [...(cands[bucketName] || [])].sort((a, b) => b.pop - a.pop || b.plays - a.plays);
  let picked = 0;
  for (const raw of pool) {
    if (picked >= count) break;
    if (usedIds.has(raw.id) || usedFens.has(raw.fen)) continue;
    const moves = opts.truncate2 ? raw.moves.slice(0, 2) : raw.moves;
    if (opts.exactLen && moves.length !== opts.exactLen) continue;
    if (opts.noRookEndgame && raw.themes.includes('rookEndgame')) continue;
    const leg = checkLegal(raw.fen, moves);
    if (!leg.ok) continue;
    if (opts.mustEndMate && !leg.mate) continue;
    if (opts.sfMode) {
      const u = await sfUnique(sf, leg.startFen, moves[1], opts.sfMode);
      if (!u.ok) continue;
      sfVerified++;
    }
    addPuzzle({
      id: raw.id, step, topic, fen: raw.fen, moves, rating: raw.rating, themes: raw.themes,
      promptKey: opts.promptKey,
    });
    picked++;
  }
  console.log(`  lichess step ${step} ${topic} (${bucketName}): ${picked}/${count}`);
  if (picked < count) throw new Error(`Insufficient puzzles for step ${step} ${topic}: got ${picked}/${count}`);
}

// === STEP 1 (72 puzzles = 6 x 12, 100% moves.length === 2!) ===
await pickLichess('s1_mateIn1', 1, 'mateIn1', 12, { exactLen: 2, mustEndMate: true });
await pickLichess('s1_backRankMate1', 1, 'backRankMate1', 12, { exactLen: 2, mustEndMate: true });
await pickLichess('s1_winningMaterial1', 1, 'winningMaterial1', 12, { exactLen: 2, sfMode: 'win' });
await pickLichess('s1_fork_cand', 1, 'fork1', 12, { truncate2: true, sfMode: 'win' });
await pickLichess('s1_def_cand', 1, 'defenseMate1', 12, { truncate2: true, sfMode: 'defense' });
await pickLichess('s1_castling1', 1, 'specialRules', 1, { exactLen: 2, sfMode: 'win', promptKey: 'prompt_castle' });
await addCurated(CURATED_S1_CASTLING, 's1_castling');
await pickLichess('s1_enPassant1', 1, 'specialRules', 4, { exactLen: 2, sfMode: 'win', promptKey: 'prompt_enPassant' });
await addCurated(CURATED_S1_STALEMATE, 's1_stalemate');

// === STEP 2 (96 puzzles = 8 x 12) ===
await pickLichess('s2_fork', 2, 'fork', 12);
await pickLichess('s2_pin', 2, 'pin', 12);
await pickLichess('s2_discoveredAttack', 2, 'discoveredAttack', 12);
await pickLichess('s2_mateIn2', 2, 'mateIn2', 12, { exactLen: 4, mustEndMate: true });
await pickLichess('s2_intermezzo', 2, 'intermezzo', 12);
await pickLichess('s2_elim_cap', 2, 'eliminatingDefender', 6);
await pickLichess('s2_elim_deflect', 2, 'eliminatingDefender', 6);
await pickLichess('s2_defenseMate2', 2, 'defenseMate2', 12, { sfMode: 'defense' });
await addCurated(CURATED_S2_ROOKMATE, 's2_rookMate');

// === STEP 3 (84 puzzles = 7 x 12) ===
await pickLichess('s3_discoveredAttack', 3, 'discoveredAttack', 12);
await pickLichess('s3_mateIn2', 3, 'mateIn2', 12, { exactLen: 4, mustEndMate: true });
await pickLichess('s3_skewer', 3, 'skewer', 12);
await pickLichess('s3_trappedPiece', 3, 'trappedPiece', 12);
await pickLichess('s3_deflection', 3, 'deflection', 12);
await pickLichess('s3_defenseTactics3', 3, 'defenseTactics3', 12);
await addCurated(CURATED_S3_PAWNENDGAME, 's3_pawnEndgame3');

// === STEP 4 (72 puzzles = 6 x 12, ZERO rookEndgame!) ===
await pickLichess('s4_preparatoryMove', 4, 'preparatoryMove', 12, { noRookEndgame: true });
await pickLichess('s4_interference', 4, 'interference', 12, { noRookEndgame: true });
await pickLichess('s4_clearance', 4, 'clearance', 12, { noRookEndgame: true });
await pickLichess('s4_attractionBlocking', 4, 'attractionBlocking', 12, { noRookEndgame: true });
await addCurated(CURATED_S4_QVSP, 's4_qvp');
await pickLichess('s4_seventhRank', 4, 'seventhRankQvsP', 6, { noRookEndgame: true });
await pickLichess('s4_defense4', 4, 'defense4', 12, { noRookEndgame: true });

sf.close();

out.sort((a, b) => a.step - b.step || a.topic.localeCompare(b.topic) || a.rating - b.rating);
fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 1) + '\n');
console.log(`TOTAL: ${out.length} puzzles (${usedIds.size} unique IDs, ${usedFens.size} unique FENs), ${sfVerified} Stockfish-MultiPV2 verified.`);
