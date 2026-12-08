// Phase 4.3 — synthetic composition tests for the room / table / camera layout.
// These do not need a browser: they check the shared numbers and the hand-plane
// geometry that keeps the Phase 4.2 hands above the tabletop.
import assert from 'node:assert';
import * as THREE from 'three';
import { TABLE, ROOM, CAMERA, CUBE } from '../src/world/layout.js';
import { createCamera, cameraBasis, planeToWorld, planeHalfHeight, fovForAspect, HAND_DEPTH } from '../src/world/camera.js';

let n = 0;
const T = (name, fn) => {
  try { fn(); n++; console.log('  ok  ' + name); }
  catch (e) { console.error('FAIL  ' + name); console.error(e.stack); process.exitCode = 1; }
};
const near = (a, b, t = 1e-6, m = '') => assert.ok(Math.abs(a - b) <= t, `${m} ${a} vs ${b} (tol ${t})`);

console.log('Phase 4.3 — SYNTHETIC environment composition');

T('camera: authored elevated-oblique position and target', () => {
  const cam = createCamera(16 / 9);
  near(cam.position.x, CAMERA.position[0]); near(cam.position.y, CAMERA.position[1]); near(cam.position.z, CAMERA.position[2]);
  const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
  const target = new THREE.Vector3(...CAMERA.target);
  const toTarget = target.clone().sub(cam.position).normalize();
  assert.ok(dir.distanceTo(toTarget) < 1e-6, 'camera does not look at the table target');
  assert.ok(cam.position.y > target.y, 'camera is not elevated above the table target');
});

T('camera: hand plane sits above the table and over the tabletop', () => {
  const cam = createCamera(16 / 9);
  cameraBasis(cam);
  const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
  const center = cam.position.clone().addScaledVector(dir, HAND_DEPTH);
  assert.ok(center.y - TABLE.topY > 0.8, 'wrist plane is too close to the tabletop: ' + center.y);
  assert.ok(center.z < TABLE.depth / 2, 'hand plane is beyond the front table edge');
  assert.ok(center.z > -TABLE.depth / 2, 'hand plane is behind the table');

  // The lowest comfortable wrist position (plane y = -0.7) must still be above the table.
  const out = new THREE.Vector3();
  planeToWorld(cam, 0, -0.7, 0, out);
  assert.ok(out.y > TABLE.topY + 0.05, 'wrist can sink into the table: ' + out.y);
});

T('camera: table fits on 16:9 and 4:3 viewports', () => {
  for (const aspect of [16 / 9, 1.78, 4 / 3, 1.33]) {
    const cam = createCamera(aspect);
    const hHalf = Math.atan(Math.tan(cam.fov * Math.PI / 360) * aspect);
    const dist = Math.hypot(CAMERA.position[0], CAMERA.position[1] - TABLE.topY, CAMERA.position[2]);
    const tableHalf = Math.atan((TABLE.width / 2) / dist);
    assert.ok(hHalf > tableHalf, `table is clipped at aspect ${aspect} (${(hHalf * 180 / Math.PI).toFixed(1)} vs ${(tableHalf * 180 / Math.PI).toFixed(1)})`);
  }
});

T('camera: narrow viewports widen FOV but stay bounded', () => {
  near(fovForAspect(16 / 9), CAMERA.fov, 1e-9, '16:9 should keep the authored FOV');
  assert.ok(fovForAspect(1.0) > CAMERA.fov, 'portrait/narrow view did not widen');
  assert.ok(fovForAspect(0.4) <= 72, 'FOV clamp exceeded');
  assert.ok(planeHalfHeight(createCamera(1.0)) > planeHalfHeight(createCamera(16 / 9)), 'half-height did not follow FOV');
});

T('table: proportions, floor contact and clearance', () => {
  assert.ok(TABLE.height > 0.7 && TABLE.height < 1.1, 'implausible table height');
  near(ROOM.floorY, -TABLE.height, 1e-9, 'room floor should be the table base plane');
  assert.ok(TABLE.topY > ROOM.floorY, 'tabletop is not above the floor');
  assert.ok(TABLE.width >= 4.5, 'table is too narrow for a future board');
  assert.ok(TABLE.depth >= 3.0, 'table is too shallow for a future board');
  assert.ok(TABLE.width < ROOM.width && TABLE.depth < ROOM.depth, 'table does not fit in the room');
});

T('table: the centre is clear and the cube rests on the top', () => {
  near(CUBE.y - CUBE.size / 2, TABLE.topY, 1e-9, 'cube does not rest on the tabletop');
  assert.ok(Math.abs(CUBE.x) + CUBE.size / 2 < TABLE.width / 2, 'cube hangs off the table in x');
  assert.ok(Math.abs(CUBE.z) + CUBE.size / 2 < TABLE.depth / 2, 'cube hangs off the table in z');
  assert.ok(Math.hypot(CUBE.x, CUBE.z) > CUBE.size * 0.75, 'cube still blocks the middle of the table');
});

T('room: camera and table are inside the enclosure', () => {
  const cam = createCamera(16 / 9);
  assert.ok(cam.position.x > -ROOM.width / 2 && cam.position.x < ROOM.width / 2, 'camera is outside the side walls');
  assert.ok(cam.position.z > ROOM.backZ && cam.position.z < ROOM.frontZ, 'camera is outside the room depth');
  assert.ok(cam.position.y > ROOM.floorY && cam.position.y < ROOM.ceilingY, 'camera is outside the floor/ceiling');
  assert.ok(ROOM.ceilingY - ROOM.floorY > 2.5, 'room is too low');
});

console.log(`Phase 4.3 synthetic: ${n} tests passed`);
