import { useMemo } from 'react';
import { Chess } from 'chess.js';
import type { Color } from 'chess.js';
import { PieceSvg } from './Board';

interface Props {
  fen: string;
  orientation: Color;
  label?: string;
}

export default function MiniBoard({ fen, orientation, label }: Props) {
  const pieces = useMemo(() => {
    const chess = new Chess(fen);
    const list: { key: string; piece: string; col: number; row: number }[] = [];
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = board[r][c];
        if (!sq) continue;
        const col = orientation === 'w' ? c : 7 - c;
        const row = orientation === 'w' ? r : 7 - r;
        const piece = sq.color === 'w' ? sq.type.toUpperCase() : sq.type;
        list.push({ key: sq.square, piece, col, row });
      }
    }
    return list;
  }, [fen, orientation]);

  const squares = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const dark = (col + row) % 2 === 1;
      squares.push(
        <rect key={`${row}-${col}`} x={col} y={row} width={1} height={1} className={dark ? 'sq-dark' : 'sq-light'} />,
      );
    }
  }

  return (
    <div className="mini-board" aria-hidden={!label} role={label ? 'img' : undefined} aria-label={label}>
      <svg viewBox="0 0 8 8" width="100%" height="100%" style={{ display: 'block' }}>
        {squares}
        {pieces.map((p) => (
          <PieceSvg key={p.key} piece={p.piece} x={p.col} y={p.row} size={1} />
        ))}
      </svg>
    </div>
  );
}
