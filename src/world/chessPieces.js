import * as THREE from 'three';
import { BOARD, FILES, squareCenter } from './boardCoordinates.js';

const WHITE = 'white';
const BLACK = 'black';

function makeMaterials() {
  const white = new THREE.MeshStandardMaterial({ color: 0xf0e2c8, roughness: 0.42, metalness: 0.08 });
  const black = new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.48, metalness: 0.06 });
  const whiteSel = new THREE.MeshStandardMaterial({ color: 0xfff2c9, roughness: 0.28, metalness: 0.1, emissive: 0xffd37a, emissiveIntensity: 0.45 });
  const blackSel = new THREE.MeshStandardMaterial({ color: 0x6a4a38, roughness: 0.32, metalness: 0.1, emissive: 0xffc86a, emissiveIntensity: 0.35 });
  return { white, black, whiteSel, blackSel };
}

function geoLathe(points, segments = 20) {
  const pts = points.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, segments);
}

function buildGeometries() {
  const base = geoLathe([[0, 0], [0.42, 0], [0.44, 0.05], [0.36, 0.1], [0.28, 0.14], [0.24, 0.18], [0, 0.18]], 24);
  const pawnBody = geoLathe([[0, 0.18], [0.2, 0.18], [0.18, 0.3], [0.13, 0.5], [0.16, 0.58], [0.12, 0.64], [0, 0.64]], 20);
  const pawnHead = new THREE.SphereGeometry(0.16, 16, 14);
  const rookBody = geoLathe([[0, 0.18], [0.24, 0.18], [0.22, 0.28], [0.18, 0.62], [0.24, 0.68], [0.28, 0.78], [0, 0.78]], 20);
  const rookTop = new THREE.CylinderGeometry(0.3, 0.24, 0.16, 16);
  const rookCrenel = new THREE.BoxGeometry(0.1, 0.12, 0.12);
  const bishopBody = geoLathe([[0, 0.18], [0.23, 0.18], [0.2, 0.3], [0.14, 0.72], [0.11, 0.84], [0.16, 0.92], [0, 0.92]], 20);
  const bishopHead = new THREE.SphereGeometry(0.15, 16, 14);
  const bishopTop = new THREE.SphereGeometry(0.06, 12, 10);
  const knightBody = geoLathe([[0, 0.18], [0.24, 0.18], [0.22, 0.3], [0.18, 0.52], [0.16, 0.62], [0, 0.62]], 16);
  const knightHead = new THREE.BoxGeometry(0.22, 0.34, 0.52);
  const knightMuzzle = new THREE.BoxGeometry(0.18, 0.18, 0.2);
  const knightMane = new THREE.BoxGeometry(0.12, 0.34, 0.18);
  const knightEar = new THREE.BoxGeometry(0.06, 0.12, 0.06);
  const queenBody = geoLathe([[0, 0.18], [0.24, 0.18], [0.21, 0.32], [0.14, 0.82], [0.12, 0.96], [0.2, 1.02], [0, 1.02]], 20);
  const queenCrown = new THREE.CylinderGeometry(0.24, 0.16, 0.16, 16);
  const queenBall = new THREE.SphereGeometry(0.07, 12, 10);
  const kingBody = geoLathe([[0, 0.18], [0.25, 0.18], [0.22, 0.34], [0.15, 0.9], [0.13, 1.04], [0.22, 1.1], [0, 1.1]], 20);
  const kingCrown = new THREE.CylinderGeometry(0.2, 0.14, 0.14, 16);
  const kingCrossV = new THREE.BoxGeometry(0.08, 0.28, 0.08);
  const kingCrossH = new THREE.BoxGeometry(0.2, 0.07, 0.08);
  const hit = new THREE.CylinderGeometry(0.34, 0.36, 1.25, 10);

  return {
    base, pawnBody, pawnHead, rookBody, rookTop, rookCrenel, bishopBody, bishopHead, bishopTop,
    knightBody, knightHead, knightMuzzle, knightMane, knightEar, queenBody, queenCrown, queenBall,
    kingBody, kingCrown, kingCrossV, kingCrossH, hit,
  };
}

function mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function buildPiece(type, color, g, mat) {
  const root = new THREE.Group();
  root.name = `${color}-${type}`;
  const add = (m) => { root.add(m); return m; };
  add(mesh(g.base, mat));

  if (type === 'pawn') {
    add(mesh(g.pawnBody, mat));
    add(mesh(g.pawnHead, mat, 0, 0.78, 0));
  } else if (type === 'rook') {
    add(mesh(g.rookBody, mat));
    add(mesh(g.rookTop, mat, 0, 0.86, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      add(mesh(g.rookCrenel, mat, Math.cos(a) * 0.22, 0.96, Math.sin(a) * 0.22, 0, a, 0));
    }
  } else if (type === 'bishop') {
    add(mesh(g.bishopBody, mat));
    add(mesh(g.bishopHead, mat, 0, 1.02, 0));
    add(mesh(g.bishopTop, mat, 0, 1.2, 0));
    add(mesh(new THREE.BoxGeometry(0.04, 0.16, 0.18), mat, 0.04, 1.04, 0, 0, 0, 0.45));
  } else if (type === 'knight') {
    add(mesh(g.knightBody, mat));
    add(mesh(g.knightHead, mat, 0, 0.78, 0.06, -0.15, 0, 0));
    add(mesh(g.knightMuzzle, mat, 0, 0.7, 0.34, -0.1, 0, 0));
    add(mesh(g.knightMane, mat, 0, 0.84, -0.16, 0.15, 0, 0));
    add(mesh(g.knightEar, mat, 0.05, 1.0, -0.02));
  } else if (type === 'queen') {
    add(mesh(g.queenBody, mat));
    add(mesh(g.queenCrown, mat, 0, 1.1, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(mesh(g.queenBall, mat, Math.cos(a) * 0.2, 1.2, Math.sin(a) * 0.2));
    }
    add(mesh(g.queenBall, mat, 0, 1.28, 0));
  } else if (type === 'king') {
    add(mesh(g.kingBody, mat));
    add(mesh(g.kingCrown, mat, 0, 1.18, 0));
    add(mesh(g.kingCrossV, mat, 0, 1.42, 0));
    add(mesh(g.kingCrossH, mat, 0, 1.46, 0));
  }

  const proxy = new THREE.Mesh(g.hit, new THREE.MeshBasicMaterial({ visible: false }));
  proxy.position.y = 0.62;
  proxy.name = 'hit-proxy';
  root.add(proxy);
  return { root, proxy };
}

const BACK_RANK = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];

export function initialPieceLayout() {
  const pieces = [];
  for (let col = 0; col < 8; col++) {
    const file = FILES[col];
    pieces.push({ id: `w-${BACK_RANK[col]}-${file}1`, type: BACK_RANK[col], color: WHITE, square: file + '1' });
    pieces.push({ id: `w-pawn-${file}2`, type: 'pawn', color: WHITE, square: file + '2' });
    pieces.push({ id: `b-pawn-${file}7`, type: 'pawn', color: BLACK, square: file + '7' });
    pieces.push({ id: `b-${BACK_RANK[col]}-${file}8`, type: BACK_RANK[col], color: BLACK, square: file + '8' });
  }
  return pieces;
}

export function createChessPieces(scene) {
  const mats = makeMaterials();
  const geos = buildGeometries();
  const group = new THREE.Group();
  group.name = 'chessPieces';
  scene.add(group);

  const pieces = [];
  const byId = new Map();
  const layout = initialPieceLayout();

  for (const spec of layout) {
    const mat = (spec.color === WHITE ? mats.white : mats.black).clone();
    const { root, proxy } = buildPiece(spec.type, spec.color, geos, mat);
    const file = spec.square[0];
    const rank = Number(spec.square[1]);
    const col = FILES.indexOf(file);
    const row = rank - 1;
    const center = squareCenter(col, row);
    root.position.set(center.x, BOARD.y, center.z);
    if (spec.type === 'knight') root.rotation.y = spec.color === WHITE ? Math.PI / 2 : -Math.PI / 2;
    group.add(root);

    const piece = {
      ...spec,
      col,
      row,
      root,
      proxy,
      baseY: BOARD.y,
      home: { col, row, x: center.x, y: BOARD.y, z: center.z },
      selected: false,
      normalMat: mat,
      selectedMat: (spec.color === WHITE ? mats.whiteSel : mats.blackSel).clone(),
    };
    proxy.userData.pieceId = piece.id;
    root.traverse((o) => { if (o.isMesh) o.userData.pieceId = piece.id; });
    pieces.push(piece);
    byId.set(piece.id, piece);
  }

  function setSelected(piece, selected) {
    piece.selected = selected;
    piece.root.traverse((o) => {
      if (!o.isMesh || o === piece.proxy) return;
      o.material = selected ? piece.selectedMat : piece.normalMat;
    });
  }

  function liftPiece(piece, lifted) {
    piece.root.position.y = piece.baseY + (lifted ? 0.12 : 0);
  }

  function placePiece(piece, col, row) {
    const c = squareCenter(col, row);
    piece.col = col;
    piece.row = row;
    piece.square = FILES[col] + (row + 1);
    piece.root.position.set(c.x, piece.baseY, c.z);
    return c;
  }

  function resetPiece(piece) {
    placePiece(piece, piece.home.col, piece.home.row);
    liftPiece(piece, false);
    setSelected(piece, false);
  }

  function getById(id) { return byId.get(id) || null; }

  function getByProxy(obj) {
    let cur = obj;
    while (cur) {
      const id = cur.userData?.pieceId;
      if (id && byId.has(id)) return byId.get(id);
      cur = cur.parent;
    }
    return null;
  }

  return {
    group,
    pieces,
    byId,
    hitTargets: pieces.map((p) => p.proxy),
    getById,
    getByProxy,
    setSelected,
    liftPiece,
    placePiece,
    resetPiece,
    dispose() {
      scene.remove(group);
      for (const geo of Object.values(geos)) geo.dispose?.();
      for (const mat of Object.values(mats)) mat.dispose?.();
      for (const p of pieces) { p.normalMat.dispose?.(); p.selectedMat.dispose?.(); }
    },
  };
}

export { WHITE, BLACK };
