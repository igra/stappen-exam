// Builds src/data/puzzles.json from the official Lichess CC0 puzzle database sample.
// Source: https://database.lichess.org/lichess_db_puzzle.csv.zst (CC0)
import fs from 'node:fs';
import readline from 'node:readline';
import { Chess } from 'chess.js';

const SRC = process.argv[2] || '/tmp/lichess_sample.csv';
const OUT = new URL('../src/data/puzzles.json', import.meta.url);
const PER_TOPIC = 12;

// topic id -> { themes: any-of, lo, hi, extra filter }
const PLAN = {
  1: [
    { topic: 'mateIn1', themes: ['mateIn1'], lo: 550, hi: 1050 },
    { topic: 'hangingPiece', themes: ['hangingPiece'], lo: 550, hi: 1050 },
    { topic: 'fork', themes: ['fork'], lo: 600, hi: 1050, filter: (p) => p.moves.length <= 4 },
    { topic: 'backRankMate', themes: ['backRankMate'], lo: 600, hi: 1050, filter: (p) => p.moves.length <= 4 },
    { topic: 'oneMove', themes: [], lo: 550, hi: 1000,
      filter: (p) => !p.themes.includes('mate') && p.moves.length <= 4 &&
        !p.themes.some((t) => ['fork', 'hangingPiece', 'skewer', 'pin', 'discoveredAttack'].includes(t)) },
  ],
  2: [
    { topic: 'fork', themes: ['fork'], lo: 950, hi: 1300 },
    { topic: 'pin', themes: ['pin'], lo: 950, hi: 1300 },
    { topic: 'discoveredAttack', themes: ['discoveredAttack', 'discoveredCheck'], lo: 950, hi: 1300 },
    { topic: 'mateIn2', themes: ['mateIn2'], lo: 950, hi: 1300 },
    { topic: 'capturingDefender', themes: ['capturingDefender'], lo: 950, hi: 1350 },
    { topic: 'intermezzo', themes: ['intermezzo'], lo: 1000, hi: 1350 },
  ],
  3: [
    { topic: 'skewer', themes: ['skewer'], lo: 1250, hi: 1600 },
    { topic: 'discoveredAttack', themes: ['doubleCheck', 'discoveredAttack', 'discoveredCheck'], lo: 1300, hi: 1600 },
    { topic: 'deflection', themes: ['deflection', 'attraction'], lo: 1300, hi: 1650 },
    { topic: 'trappedPiece', themes: ['trappedPiece'], lo: 1250, hi: 1600 },
    { topic: 'endgame', themes: ['pawnEndgame'], lo: 1250, hi: 1600, filter: (p) => !p.themes.includes('mate') },
    { topic: 'mateIn2', themes: ['mateIn2', 'mateIn3'], lo: 1300, hi: 1650 },
  ],
  4: [
    { topic: 'interference', themes: ['interference'], lo: 1550, hi: 1950 },
    { topic: 'clearance', themes: ['clearance', 'xRayAttack'], lo: 1550, hi: 1950 },
    { topic: 'sacrifice', themes: ['sacrifice', 'kingsideAttack'], lo: 1600, hi: 1950 },
    { topic: 'rookEndgame', themes: ['rookEndgame'], lo: 1550, hi: 1900, filter: (p) => !p.themes.includes('mate') },
    { topic: 'mateIn3', themes: ['mateIn3'], lo: 1600, hi: 1950 },
    { topic: 'defensiveMove', themes: ['defensiveMove', 'quietMove'], lo: 1550, hi: 1900 },
  ],
};

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function material(c, color) {
  let s = 0;
  for (const row of c.board()) for (const sq of row) if (sq && sq.color === color) s += VAL[sq.type];
  return s;
}

const uci = (m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });

// Full programmatic validation of one Lichess puzzle.
export function validate(fen, moves) {
  let c;
  try { c = new Chess(fen); } catch { return { ok: false, why: 'bad fen' }; }
  if (c.fen().split(' ').slice(0, 4).join(' ') !== fen.split(' ').slice(0, 4).join(' ')) return { ok: false, why: 'fen normalized differently' };
  if (moves.length < 2 || moves.length % 2 !== 0) return { ok: false, why: 'bad line length' };
  if (!moves.every((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))) return { ok: false, why: 'bad uci' };
  try { c.move(uci(moves[0])); } catch { return { ok: false, why: 'illegal setup' }; }
  if (c.isGameOver()) return { ok: false, why: 'game over after setup' };
  const player = c.turn();
  const startMat = material(c, player) - material(c, player === 'w' ? 'b' : 'w');
  const solverFens = [];
  for (let i = 1; i < moves.length; i++) {
    if (i % 2 === 1) solverFens.push(c.fen());
    try { c.move(uci(moves[i])); } catch { return { ok: false, why: 'illegal solution move ' + moves[i] }; }
  }
  const mate = c.isCheckmate();
  if (!mate) {
    // non-mating lines must end right after a solver move and win material (or mate later is irrelevant)
    if ((moves.length - 1) % 2 !== 1) return { ok: false, why: 'ends on opponent move' };
    const endMat = material(c, player) - material(c, player === 'w' ? 'b' : 'w');
    if (endMat - startMat < 1 && !(c.isCheck() === false && endMat - startMat >= 0 && false)) return { ok: false, why: 'no material gain' };
  }
  // Ambiguity: the very first solver move must not be one of several different mating moves
  const s = new Chess(solverFens[0]);
  const first = moves[1];
  let matingFirst = 0;
  for (const m of s.moves({ verbose: true })) {
    const t = new Chess(solverFens[0]);
    t.move(m);
    if (t.isCheckmate()) matingFirst++;
  }
  const t0 = new Chess(solverFens[0]);
  const fm = t0.move(uci(first));
  const firstIsMate = t0.isCheckmate();
  if (firstIsMate && matingFirst > 1) return { ok: false, why: 'ambiguous mate in 1' };
  return { ok: true, mate, player, firstCapture: !!fm.captured, solverMoves: Math.ceil((moves.length - 1) / 2) };
}

const candidates = [];
const rl = readline.createInterface({ input: fs.createReadStream(SRC) });
let header = true;
for await (const line of rl) {
  if (header) { header = false; continue; }
  const f = line.split(',');
  if (f.length < 8) continue;
  const [id, fen, mv, rating, rd, pop, plays, themes] = f;
  if (Number(pop) < 85 || Number(plays) < 250 || Number(rd) > 110) continue;
  candidates.push({ id, fen, moves: mv.split(' '), rating: Number(rating), popularity: Number(pop), plays: Number(plays), themes: themes.split(' ').filter(Boolean) });
}
console.log('quality candidates:', candidates.length);

// deterministic shuffle
let seed = 20261218;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
for (let i = candidates.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [candidates[i], candidates[j]] = [candidates[j], candidates[i]]; }

const used = new Set();
const GENERIC = new Set(['short', 'long', 'veryLong', 'middlegame', 'endgame', 'opening', 'master', 'masterVsMaster', 'crushing', 'advantage', 'equality', 'oneMove']);
function score(s, p) {
  let sc = 0;
  const th = p.themes;
  // primary theme listed first for the topic should be present
  if (s.themes.length && th.includes(s.themes[0])) sc += 3;
  // prefer shorter, cleaner lines for lower steps
  const solverMoves = Math.ceil((p.moves.length - 1) / 2);
  if (s.step <= 2) sc -= Math.max(0, solverMoves - 2) * 2;
  else sc -= Math.max(0, solverMoves - 3);
  // prefer puzzles whose motif is not diluted by many other motifs
  const motifs = th.filter((t) => !GENERIC.has(t) && !/^mateIn/.test(t) && t !== 'mate');
  sc -= Math.max(0, motifs.length - 2) * 0.5;
  // quality
  sc += (p.popularity - 85) / 15;
  return sc;
}
const out = [];
const report = [];
const vcache = new Map();
const val = (p) => { if (!vcache.has(p.id)) vcache.set(p.id, validate(p.fen, p.moves)); return vcache.get(p.id); };

// Scarcest topics first so rare themes are not consumed by broad topics.
const slots = [];
for (const [step, topics] of Object.entries(PLAN)) for (const t of topics) {
  const pool = candidates.filter((p) => p.rating >= t.lo && p.rating <= t.hi && (t.themes.length === 0 || t.themes.some((x) => p.themes.includes(x))) && (!t.filter || t.filter(p)));
  slots.push({ step: Number(step), ...t, pool });
}
slots.sort((a, b) => a.pool.length - b.pool.length);
for (const s of slots) {
  const picked = [];
  // prefer puzzles where the listed theme is the main motif: fewer competing tactical themes is fine; prefer higher popularity
  const pool = [...s.pool].sort((a, b) => score(s, b) - score(s, a) || b.popularity - a.popularity || b.plays - a.plays);
  for (const p of pool) {
    if (picked.length >= PER_TOPIC) break;
    if (used.has(p.id)) continue;
    const v = val(p);
    if (!v.ok) continue;
    if (s.topic === 'oneMove' && s.step === 1 && !v.firstCapture) continue;
    used.add(p.id);
    picked.push({ id: p.id, step: s.step, topic: s.topic, fen: p.fen, moves: p.moves, rating: p.rating, themes: p.themes });
  }
  out.push(...picked);
  report.push(`step ${s.step} ${s.topic}: ${picked.length} (pool ${s.pool.length})`);
}
out.sort((a, b) => a.step - b.step || a.topic.localeCompare(b.topic) || a.rating - b.rating);
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(report.sort().join('\n'));
console.log('total', out.length, 'unique', new Set(out.map((p) => p.id)).size);
