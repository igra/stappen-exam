import { spawn } from 'node:child_process';

export class Stockfish {
  constructor() {
    this.proc = spawn('/usr/games/stockfish', [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.buf = ''; this.waiter = null;
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buf += chunk;
      const lines = this.buf.split('\n'); this.buf = lines.pop() ?? '';
      for (const line of lines) {
        const l = line.trim();
        if (this.waiter) {
          this.waiter.lines.push(l);
          if (l.startsWith(this.waiter.token)) { const w = this.waiter; this.waiter = null; w.resolve(w.lines); }
        }
      }
    });
  }
  send(cmd) { this.proc.stdin.write(cmd + '\n'); }
  wait(token) { return new Promise((resolve) => { this.waiter = { token, lines: [], resolve }; }); }
  async init() {
    this.send('uci'); const lines = await this.wait('uciok');
    this.version = lines.find((l) => l.startsWith('id name '))?.replace('id name ', '') || 'Stockfish';
    this.send('setoption name Threads value 1');
    this.send('setoption name Hash value 32');
    this.send('isready'); await this.wait('readyok');
  }
  /** Returns { pvs: {idx: {kind,val,cp,pv}}, best } from the side-to-move perspective. */
  async analyze(fen, depth = 16, multipv = 2) {
    this.send('ucinewgame'); this.send('isready'); await this.wait('readyok');
    this.send('setoption name MultiPV value ' + multipv);
    this.send('isready'); await this.wait('readyok');
    this.send('position fen ' + fen);
    this.send('go depth ' + depth);
    const lines = await this.wait('bestmove');
    const pvs = {};
    for (const l of lines) {
      if (l.startsWith('info ') && l.includes(' pv ')) {
        const mi = l.match(/multipv (\d+)/), ms = l.match(/score (cp|mate) (-?\d+)/), mp = l.match(/ pv (.+)$/);
        if (ms && mp) {
          const idx = mi ? Number(mi[1]) : 1;
          const kind = ms[1], val = Number(ms[2]);
          pvs[idx] = { kind, val, cp: kind === 'mate' ? (val > 0 ? 100000 - Math.abs(val) * 100 : -100000 + Math.abs(val) * 100) : val, pv: mp[1].trim().split(/\s+/) };
        }
      }
    }
    const bm = lines.find((l) => l.startsWith('bestmove'));
    return { pvs, best: bm ? bm.split(/\s+/)[1] : null };
  }
  close() { this.send('quit'); this.proc.kill(); }
}
