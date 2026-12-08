import { TABLE } from './layout.js';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS = [1, 2, 3, 4, 5, 6, 7, 8];

export const BOARD = {
  cols: 8,
  rows: 8,
  squareSize: 0.3,
  size: 2.4,              // 8 * 0.3
  y: TABLE.topY + 0.028,  // slightly above tabletop to avoid z-fighting
  frameWidth: 0.08,
  frameHeight: 0.05,
};

export function squareName(col, row) {
  return FILES[col] + RANKS[row];
}

export function parseSquare(name) {
  const col = FILES.indexOf(name[0]);
  const row = RANKS.indexOf(Number(name[1]));
  return { col, row };
}

export function squareCenter(col, row, out = { x: 0, y: 0, z: 0 }) {
  out.x = (col - 3.5) * BOARD.squareSize;
  out.y = BOARD.y;
  out.z = (3.5 - row) * BOARD.squareSize; // rank 1 (row 0) near camera (+Z), rank 8 far (-Z)
  return out;
}

export function worldToSquare(x, z) {
  const col = Math.floor((x + BOARD.size / 2) / BOARD.squareSize);
  const row = Math.floor((BOARD.size / 2 - z) / BOARD.squareSize);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  return { col, row, name: squareName(col, row) };
}

export function isInsideBoard(x, z, margin = 0) {
  const half = BOARD.size / 2 + margin;
  return x >= -half && x <= half && z >= -half && z <= half;
}

export function clampToBoard(x, z, inset = BOARD.squareSize * 0.5) {
  const limit = BOARD.size / 2 - inset;
  return {
    x: Math.min(limit, Math.max(-limit, x)),
    z: Math.min(limit, Math.max(-limit, z)),
  };
}

export function squareColor(col, row) {
  // a1 is dark in standard chess; a1 => col 0,row 0.
  return (col + row) % 2 === 0 ? 'dark' : 'light';
}

export function forEachSquare(fn) {
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) fn(col, row, squareName(col, row));
  }
}
