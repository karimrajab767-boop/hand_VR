import * as THREE from 'three';
import { BOARD, forEachSquare, squareCenter, squareColor } from './boardCoordinates.js';

export function createChessboard(scene) {
  const group = new THREE.Group();
  group.name = 'chessboard';

  const lightMat = new THREE.MeshStandardMaterial({ color: 0xe7d8bf, roughness: 0.72, metalness: 0.02 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3f, roughness: 0.78, metalness: 0.02 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.62, metalness: 0.03 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc9ad84, roughness: 0.6, metalness: 0.04 });

  const squares = new Map();
  const squareMeshes = [];
  const sqGeo = new THREE.BoxGeometry(BOARD.squareSize, 0.03, BOARD.squareSize);

  forEachSquare((col, row, name) => {
    const color = squareColor(col, row);
    const mat = (color === 'light' ? lightMat : darkMat).clone();
    const mesh = new THREE.Mesh(sqGeo, mat);
    const pos = squareCenter(col, row);
    mesh.position.set(pos.x, BOARD.y - 0.015, pos.z);
    mesh.receiveShadow = true;
    mesh.userData = { type: 'square', col, row, name, baseColor: mat.color.clone(), baseEmissive: mat.emissive.clone(), baseEmissiveIntensity: mat.emissiveIntensity };
    group.add(mesh);
    squares.set(name, { col, row, name, color, mesh, world: { x: pos.x, y: BOARD.y, z: pos.z } });
    squareMeshes.push(mesh);
  });

  // Frame/base under the squares.
  const outer = BOARD.size + BOARD.frameWidth * 2;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(outer, BOARD.frameHeight, outer), frameMat);
  frame.position.set(0, BOARD.y - 0.03 - BOARD.frameHeight / 2, 0);
  frame.receiveShadow = true;
  frame.castShadow = true;
  group.add(frame);

  // Thin top trim gives a clean border around the play area.
  const trimH = 0.012;
  const trimT = 0.028;
  const trimY = BOARD.y - 0.03 + trimH / 2;
  const half = BOARD.size / 2 + trimT / 2;
  for (const [x, z, w, d] of [
    [0, -half, outer, trimT],
    [0, half, outer, trimT],
    [-half, 0, trimT, BOARD.size + trimT * 2],
    [half, 0, trimT, BOARD.size + trimT * 2],
  ]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(w, trimH, d), trimMat);
    t.position.set(x, trimY, z);
    t.receiveShadow = true;
    t.castShadow = true;
    group.add(t);
  }

  scene.add(group);

  function resetSquare(name) {
    const sq = squares.get(name);
    if (!sq) return;
    const d = sq.mesh.userData;
    sq.mesh.material.color.copy(d.baseColor);
    sq.mesh.material.emissive.copy(d.baseEmissive);
    sq.mesh.material.emissiveIntensity = d.baseEmissiveIntensity;
  }

  function highlightSquare(name, mode) {
    const sq = squares.get(name);
    if (!sq) return;
    resetSquare(name);
    if (mode === 'target') {
      sq.mesh.material.emissive.setHex(0x7fdc8a);
      sq.mesh.material.emissiveIntensity = 0.45;
    } else if (mode === 'invalid') {
      sq.mesh.material.emissive.setHex(0xff7a6a);
      sq.mesh.material.emissiveIntensity = 0.35;
    } else if (mode === 'origin') {
      sq.mesh.material.emissive.setHex(0xffd27a);
      sq.mesh.material.emissiveIntensity = 0.25;
    }
  }

  function clearHighlights() {
    for (const name of squares.keys()) resetSquare(name);
  }

  return {
    group,
    squares,
    squareMeshes,
    topY: BOARD.y,
    squareSize: BOARD.squareSize,
    size: BOARD.size,
    highlightSquare,
    clearHighlights,
    dispose() {
      scene.remove(group);
      sqGeo.dispose();
      lightMat.dispose(); darkMat.dispose(); frameMat.dispose(); trimMat.dispose();
      for (const sq of squares.values()) sq.mesh.material.dispose();
    },
  };
}
