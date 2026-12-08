import assert from 'node:assert';
import * as THREE from 'three';
import { createChessboard } from '../src/world/chessboard.js';
import { createChessPieces, initialPieceLayout } from '../src/world/chessPieces.js';
import { BOARD, FILES, squareCenter, worldToSquare, isInsideBoard, squareName } from '../src/world/boardCoordinates.js';
import { ChessInteraction } from '../src/interaction/chessInteraction.js';

let n = 0;
const T = (name, fn) => { try { fn(); n++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name); console.error(e.stack); process.exitCode = 1; } };
const near = (a,b,t=1e-6,m='') => assert.ok(Math.abs(a-b) <= t, `${m} ${a} vs ${b} (tol ${t})`);

function makeScene() {
  const root = new THREE.Group();
  return { add(o){ root.add(o); }, remove(o){ root.remove(o); }, root };
}

function makeInteraction() {
  const im = {
    hitTargets: [],
    resolveTarget: null,
    onGrab: null,
    onRelease: null,
    onHover: null,
    setTargets(targets) { this.hitTargets = targets; },
  };
  return im;
}

console.log('Phase 4.4 — SYNTHETIC chessboard & interaction');
{
  const scene = makeScene();
  const board = createChessboard(scene);
  T('board: 64 squares with alternating colors', () => {
    assert.equal(board.squares.size, 64);
    assert.equal(board.squareMeshes.length, 64);
    const names = new Set(board.squares.keys());
    assert.equal(names.size, 64);
    assert.equal(board.squares.get('a1').color, 'dark');
    assert.equal(board.squares.get('b1').color, 'light');
    assert.equal(board.squares.get('a2').color, 'light');
    assert.equal(board.squares.get('h8').color, 'dark');
  });
  T('board: centered, above table, consistent dimensions', () => {
    near(BOARD.size, BOARD.squareSize * 8);
    near(BOARD.size, 2.4);
    const a1 = board.squares.get('a1').world;
    const h8 = board.squares.get('h8').world;
    near((a1.x + h8.x) / 2, 0, 1e-6, 'center x');
    near((a1.z + h8.z) / 2, 0, 1e-6, 'center z');
    assert.ok(BOARD.y > 0, 'board above table');
    assert.ok(BOARD.y < 0.05, 'board only slightly above table');
    near(a1.x, -1.05, 1e-6, 'a1 x');
    near(a1.z, 1.05, 1e-6, 'a1 z near camera');
    near(h8.z, -1.05, 1e-6, 'h8 z far');
  });
  T('coordinates: world<->square and inside detection', () => {
    const c = squareCenter(0,0);
    const sq = worldToSquare(c.x, c.z);
    assert.deepEqual({col:sq.col,row:sq.row,name:sq.name}, {col:0,row:0,name:'a1'});
    const mid = worldToSquare(0.01, -0.01);
    assert.equal(mid.name, squareName(mid.col, mid.row));
    assert.equal(worldToSquare(9,9), null);
    assert.equal(isInsideBoard(0,0), true);
    assert.equal(isInsideBoard(1.2,1.2), true);
    assert.equal(isInsideBoard(1.21,0), false);
    assert.equal(isInsideBoard(0,-1.21), false);
  });
}

{
  const scene = makeScene();
  const board = createChessboard(scene);
  const chess = createChessPieces(scene);
  T('pieces: 32 pieces with correct counts', () => {
    assert.equal(chess.pieces.length, 32);
    const white = chess.pieces.filter(p=>p.color==='white');
    const black = chess.pieces.filter(p=>p.color==='black');
    assert.equal(white.length, 16);
    assert.equal(black.length, 16);
    for (const side of [white, black]) {
      assert.equal(side.filter(p=>p.type==='king').length, 1);
      assert.equal(side.filter(p=>p.type==='queen').length, 1);
      assert.equal(side.filter(p=>p.type==='rook').length, 2);
      assert.equal(side.filter(p=>p.type==='bishop').length, 2);
      assert.equal(side.filter(p=>p.type==='knight').length, 2);
      assert.equal(side.filter(p=>p.type==='pawn').length, 8);
    }
  });
  T('pieces: initial arrangement is correct', () => {
    const by = (sq) => chess.pieces.find(p=>p.square===sq);
    assert.equal(by('a1').type, 'rook'); assert.equal(by('a1').color,'white');
    assert.equal(by('b1').type, 'knight');
    assert.equal(by('c1').type, 'bishop');
    assert.equal(by('d1').type, 'queen');
    assert.equal(by('e1').type, 'king');
    assert.equal(by('h1').type, 'rook');
    for (const f of FILES) { assert.equal(by(f+'2').type,'pawn'); assert.equal(by(f+'2').color,'white'); }
    assert.equal(by('a8').type, 'rook'); assert.equal(by('a8').color,'black');
    assert.equal(by('d8').type, 'queen'); assert.equal(by('e8').type, 'king');
    for (const f of FILES) { assert.equal(by(f+'7').type,'pawn'); assert.equal(by(f+'7').color,'black'); }
    // positions match board centers
    const e2 = by('e2');
    const c = squareCenter(e2.col, e2.row);
    near(e2.root.position.x, c.x, 1e-6, 'e2 x');
    near(e2.root.position.z, c.z, 1e-6, 'e2 z');
    near(e2.root.position.y, BOARD.y, 1e-6, 'on board');
  });
  T('pieces: unique ids and proxy hit targets', () => {
    const ids = new Set(chess.pieces.map(p=>p.id));
    assert.equal(ids.size, 32);
    assert.equal(chess.hitTargets.length, 32);
    for (const p of chess.pieces) {
      assert.equal(chess.getByProxy(p.proxy).id, p.id);
      assert.equal(p.proxy.userData.pieceId, p.id);
    }
  });
}

{
  // Interaction state/snap/return behavior
  const scene = makeScene();
  const board = createChessboard(scene);
  const chess = createChessPieces(scene);
  const im = makeInteraction();
  const ci = new ChessInteraction({ board, pieces: chess, interaction: im });

  T('interaction: grab selects piece and lifts it', () => {
    const e2 = chess.pieces.find(p=>p.square==='e2');
    im.onGrab({ hit: { object: e2.proxy }, target: e2.root });
    assert.equal(ci.activePiece.id, e2.id);
    assert.equal(e2.selected, true);
    assert.ok(e2.root.position.y > e2.baseY);
    assert.deepEqual(ci.activeOrigin.square, 'e2');
  });

  T('interaction: dragging over board updates hover square', () => {
    const e2 = chess.pieces.find(p=>p.square==='e2');
    e2.root.position.x = squareCenter(4,3).x; // e4
    e2.root.position.z = squareCenter(4,3).z;
    const s = ci.update();
    assert.equal(s.hoverSquare, 'e4');
    assert.equal(s.invalid, false);
  });

  T('interaction: release inside board snaps to square center', () => {
    const e2 = chess.pieces.find(p=>p.square==='e2');
    const target = squareCenter(4,3); // e4
    e2.root.position.set(target.x + 0.05, e2.baseY + 0.12, target.z - 0.04);
    im.onRelease();
    assert.equal(ci.activePiece, null);
    assert.equal(e2.square, 'e4');
    near(e2.root.position.x, target.x, 1e-6, 'snap x');
    near(e2.root.position.z, target.z, 1e-6, 'snap z');
    near(e2.root.position.y, e2.baseY, 1e-6, 'on board after release');
    assert.equal(e2.selected, false);
  });

  T('interaction: invalid drop outside board returns to previous position', () => {
    const d2 = chess.pieces.find(p=>p.square==='d2');
    const before = { x:d2.root.position.x, y:d2.root.position.y, z:d2.root.position.z, square:d2.square };
    im.onGrab({ hit: { object: d2.proxy }, target: d2.root });
    d2.root.position.set(9, d2.baseY + 0.12, 9); // outside board
    const s = ci.update();
    assert.equal(s.invalid, true);
    im.onRelease();
    assert.equal(d2.square, before.square);
    near(d2.root.position.x, before.x, 1e-6, 'returned x');
    near(d2.root.position.y, before.y, 1e-6, 'returned y');
    near(d2.root.position.z, before.z, 1e-6, 'returned z');
    assert.equal(d2.selected, false);
  });

  T('interaction: only one active piece at a time (state tracked)', () => {
    const a2 = chess.pieces.find(p=>p.square==='a2');
    im.onGrab({ hit: { object: a2.proxy }, target: a2.root });
    assert.equal(ci.activePiece.id, a2.id);
    // simulate release
    im.onRelease();
    assert.equal(ci.activePiece, null);
  });
}

console.log('Phase 4.4 synthetic: ' + n + ' tests passed');
