import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Chess } from 'chess.js';
import type { Color, PieceSymbol, Square } from 'chess.js';
import { PIECE_ART } from './pieceArt';
import { useI18n } from '../i18n/I18nContext';

export interface BoardMove {
  from: string;
  to: string;
  promotion?: string;
}

export interface Arrow {
  from: string;
  to: string;
  color?: string;
}

interface Props {
  fen: string;
  orientation: Color;
  interactive: boolean;
  lastMove?: { from: string; to: string } | null;
  highlights?: Record<string, string>; // square -> css color
  arrows?: Arrow[];
  onMove?: (m: BoardMove) => void;
}

const PROMO_KEYS = { q: 'promo_queen', r: 'promo_rook', b: 'promo_bishop', n: 'promo_knight' } as const;
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function squareAt(col: number, row: number, orientation: Color): Square {
  const file = orientation === 'w' ? col : 7 - col;
  const rank = orientation === 'w' ? 7 - row : row;
  return (FILES[file] + String(rank + 1)) as Square;
}

function coordsOf(sq: string, orientation: Color): { col: number; row: number } {
  const file = FILES.indexOf(sq[0]);
  const rank = Number(sq[1]) - 1;
  return orientation === 'w' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

export function PieceSvg({ piece, x, y, size = 1 }: { piece: string; x: number; y: number; size?: number }) {
  const art = PIECE_ART[piece];
  if (!art) return null;
  const vb = art.viewBox.split(/\s+/).map(Number);
  const scale = size / vb[2];
  return (
    <svg x={x} y={y} width={size} height={size} viewBox={art.viewBox} style={{ overflow: 'visible' }}
      dangerouslySetInnerHTML={{ __html: art.body }} data-scale={scale} />
  );
}

export default function Board({ fen, orientation, interactive, lastMove, highlights, arrows, onMove }: Props) {
  const { t } = useI18n();
  const svgRef = useRef<SVGSVGElement>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [drag, setDrag] = useState<{ from: Square; x: number; y: number; moved: boolean; startX: number; startY: number } | null>(null);
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const turn = chess.turn();

  useEffect(() => {
    setSelected(null);
    setDrag(null);
    setPromo(null);
  }, [fen]);

  const pieces = useMemo(() => {
    const map: Record<string, string> = {};
    for (const row of chess.board()) for (const sq of row) if (sq) map[sq.square] = sq.color === 'w' ? sq.type.toUpperCase() : sq.type;
    return map;
  }, [chess]);

  const legalTargets = useMemo(() => {
    if (!selected) return [] as { to: Square; capture: boolean }[];
    return chess.moves({ square: selected, verbose: true }).map((m) => ({ to: m.to, capture: !!m.captured || m.isEnPassant() }));
  }, [chess, selected]);

  const kingInCheck = useMemo(() => {
    if (!chess.isCheck()) return null;
    for (const row of chess.board()) for (const sq of row) if (sq && sq.type === 'k' && sq.color === turn) return sq.square;
    return null;
  }, [chess, turn]);

  const toSvgPoint = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const r = svg.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 8, y: ((e.clientY - r.top) / r.height) * 8 };
  };

  const squareFromPoint = (x: number, y: number): Square | null => {
    const col = Math.floor(x);
    const row = Math.floor(y);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return squareAt(col, row, orientation);
  };

  const isOwn = (sq: Square) => {
    const p = chess.get(sq);
    return !!p && p.color === turn;
  };

  const needsPromotion = (from: Square, to: Square) => {
    const p = chess.get(from);
    return !!p && p.type === 'p' && (to[1] === '8' || to[1] === '1');
  };

  const tryMove = useCallback((from: Square, to: Square) => {
    const legal = chess.moves({ square: from, verbose: true }).some((m) => m.to === to);
    if (!legal) return false;
    if (needsPromotion(from, to)) {
      setPromo({ from, to });
      setSelected(null);
      return true;
    }
    setSelected(null);
    onMove?.({ from, to });
    return true;
  }, [chess, onMove]);

  const onSquareClick = (sq: Square) => {
    if (!interactive || promo) return;
    if (selected) {
      if (sq === selected) { setSelected(null); return; }
      if (tryMove(selected, sq)) return;
      setSelected(isOwn(sq) ? sq : null);
      return;
    }
    if (isOwn(sq)) setSelected(sq);
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!interactive || promo || e.button !== 0) return;
    const { x, y } = toSvgPoint(e);
    const sq = squareFromPoint(x, y);
    if (!sq) return;
    if (isOwn(sq)) {
      setDrag({ from: sq, x, y, moved: false, startX: x, startY: y });
      try { svgRef.current?.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const { x, y } = toSvgPoint(e);
    const moved = drag.moved || Math.hypot(x - drag.startX, y - drag.startY) > 0.15;
    if (moved && !drag.moved) setSelected(drag.from);
    setDrag({ ...drag, x, y, moved });
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!interactive || promo) { setDrag(null); return; }
    const { x, y } = toSvgPoint(e);
    const target = squareFromPoint(x, y);
    if (!drag) {
      // press started on an empty square or an opponent piece: treat as a click
      if (target) onSquareClick(target);
      return;
    }
    const d = drag;
    setDrag(null);
    if (!d.moved) {
      onSquareClick(d.from);
      return;
    }
    if (target && target !== d.from && tryMove(d.from, target)) return;
    setSelected(target === d.from ? d.from : null);
  };

  const choosePromo = (piece: PieceSymbol) => {
    if (!promo) return;
    const m = { from: promo.from, to: promo.to, promotion: piece };
    setPromo(null);
    onMove?.(m);
  };

  const squares = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const sq = squareAt(col, row, orientation);
      const dark = (col + row) % 2 === 1;
      squares.push(
        <rect key={sq} x={col} y={row} width={1} height={1} className={dark ? 'sq-dark' : 'sq-light'}
          data-square={sq} />,
      );
      if (lastMove && (lastMove.from === sq || lastMove.to === sq)) {
        squares.push(<rect key={'lm' + sq} x={col} y={row} width={1} height={1} className="sq-last" pointerEvents="none" />);
      }
      if (selected === sq) {
        squares.push(<rect key={'sel' + sq} x={col} y={row} width={1} height={1} className="sq-selected" pointerEvents="none" />);
      }
      if (kingInCheck === sq) {
        squares.push(<rect key={'chk' + sq} x={col} y={row} width={1} height={1} className="sq-check" pointerEvents="none" />);
      }
      if (highlights && highlights[sq]) {
        squares.push(<rect key={'hl' + sq} x={col} y={row} width={1} height={1} fill={highlights[sq]} pointerEvents="none" data-highlight={sq} />);
      }
      // coordinates
      if (col === 0) {
        squares.push(
          <text key={'r' + sq} x={0.05} y={row + 0.2} className={dark ? 'coord coord-on-dark' : 'coord coord-on-light'} pointerEvents="none">{sq[1]}</text>,
        );
      }
      if (row === 7) {
        squares.push(
          <text key={'f' + sq} x={col + 0.95} y={row + 0.95} textAnchor="end" className={dark ? 'coord coord-on-dark' : 'coord coord-on-light'} pointerEvents="none">{sq[0]}</text>,
        );
      }
    }
  }

  const pieceEls = Object.entries(pieces).map(([sq, piece]) => {
    if (drag?.moved && drag.from === sq) return null;
    const { col, row } = coordsOf(sq, orientation);
    return <g key={'p' + sq + piece} pointerEvents="none"><PieceSvg piece={piece} x={col} y={row} /></g>;
  });

  const dots = legalTargets.map(({ to, capture }) => {
    const { col, row } = coordsOf(to, orientation);
    return capture
      ? <circle key={'d' + to} cx={col + 0.5} cy={row + 0.5} r={0.46} className="dot-capture" pointerEvents="none" />
      : <circle key={'d' + to} cx={col + 0.5} cy={row + 0.5} r={0.16} className="dot-move" pointerEvents="none" />;
  });

  const arrowEls = (arrows ?? []).map((a, i) => {
    const f = coordsOf(a.from, orientation);
    const tt = coordsOf(a.to, orientation);
    const x1 = f.col + 0.5, y1 = f.row + 0.5, x2 = tt.col + 0.5, y2 = tt.row + 0.5;
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 0.32;
    const ex = x2 - Math.cos(ang) * 0.18, ey = y2 - Math.sin(ang) * 0.18;
    const hx1 = ex - headLen * Math.cos(ang - 0.45), hy1 = ey - headLen * Math.sin(ang - 0.45);
    const hx2 = ex - headLen * Math.cos(ang + 0.45), hy2 = ey - headLen * Math.sin(ang + 0.45);
    const color = a.color ?? 'rgba(21, 128, 61, 0.8)';
    return (
      <g key={'a' + i} pointerEvents="none" data-arrow-from={a.from} data-arrow-to={a.to}>
        <line x1={x1} y1={y1} x2={ex} y2={ey} stroke={color} strokeWidth={0.14} strokeLinecap="round" />
        <polygon points={`${x2 - Math.cos(ang) * 0.05},${y2 - Math.sin(ang) * 0.05} ${hx1},${hy1} ${hx2},${hy2}`} fill={color} />
      </g>
    );
  });

  const dragPiece = drag?.moved ? pieces[drag.from] : null;
  const promoColor = turn;

  return (
    <div className="board-wrap">
      <svg ref={svgRef} viewBox="0 0 8 8" className="board" onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onPointerUp} onPointerCancel={() => setDrag(null)} role="grid" aria-label="chessboard">
        {squares}
        {pieceEls}
        {dots}
        {arrowEls}
        {dragPiece && <g pointerEvents="none" opacity={0.9}><PieceSvg piece={dragPiece} x={drag!.x - 0.5} y={drag!.y - 0.5} size={1.1} /></g>}
      </svg>
      {promo && (
        <div className="promo-overlay" role="dialog" aria-modal="true" aria-label={t('promo_title')}>
          <div className="promo-box">
            <div className="promo-title">{t('promo_title')}</div>
            <div className="promo-options">
              {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((pc) => (
                <button key={pc} type="button" className="promo-btn" onClick={() => choosePromo(pc)}
                  aria-label={t(PROMO_KEYS[pc as 'q' | 'r' | 'b' | 'n'])}>
                  <svg viewBox="0 0 1 1" width="56" height="56"><PieceSvg piece={promoColor === 'w' ? pc.toUpperCase() : pc} x={0} y={0} /></svg>
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => setPromo(null)}>{t('promo_cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
