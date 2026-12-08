import * as THREE from 'three';
import { ROOM } from './layout.js';

/**
 * A quiet, warm room: floor, three walls, ceiling and a simple baseboard.
 * The fourth wall (behind the camera) is intentionally left open so the
 * elevated camera can sit inside the room.
 */
export function createRoom(scene) {
  const group = new THREE.Group();
  group.name = 'room';

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe0cfb8, roughness: 0.96, metalness: 0.0 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x8d735c, roughness: 0.94, metalness: 0.0 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xeadfce, roughness: 1.0, metalness: 0.0 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf1e4d2, roughness: 0.82, metalness: 0.0 });

  const roomHeight = ROOM.ceilingY - ROOM.floorY;
  const centerZ = (ROOM.frontZ + ROOM.backZ) / 2;
  const midY = ROOM.floorY + roomHeight / 2;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, ROOM.depth), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, ROOM.floorY, centerZ);
  floor.receiveShadow = true;
  group.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, ROOM.depth), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, ROOM.ceilingY, centerZ);
  ceiling.receiveShadow = true;
  group.add(ceiling);

  const back = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, roomHeight), wallMat);
  back.position.set(0, midY, ROOM.backZ);
  back.receiveShadow = true;
  group.add(back);

  const left = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.depth, roomHeight), wallMat);
  left.rotation.y = Math.PI / 2;
  left.position.set(-ROOM.width / 2, midY, centerZ);
  left.receiveShadow = true;
  group.add(left);

  const right = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.depth, roomHeight), wallMat);
  right.rotation.y = -Math.PI / 2;
  right.position.set(ROOM.width / 2, midY, centerZ);
  right.receiveShadow = true;
  group.add(right);

  // Baseboards: one along the back and one on each side. They give the wall/floor
  // junction a clean line without adding decoration.
  const boardH = 0.13, boardD = 0.045;
  const backBoard = new THREE.Mesh(new THREE.BoxGeometry(ROOM.width - 0.12, boardH, boardD), trimMat);
  backBoard.position.set(0, ROOM.floorY + boardH / 2, ROOM.backZ + boardD / 2);
  backBoard.castShadow = true; backBoard.receiveShadow = true;
  group.add(backBoard);

  for (const side of [-1, 1]) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(boardD, boardH, ROOM.depth - 0.12), trimMat);
    board.position.set(side * (ROOM.width / 2 - boardD / 2), ROOM.floorY + boardH / 2, centerZ);
    board.castShadow = true; board.receiveShadow = true;
    group.add(board);
  }

  scene.add(group);
  return { group, floor, ceiling, walls: [back, left, right] };
}
