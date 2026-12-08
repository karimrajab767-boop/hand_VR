import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA, TABLE } from './layout.js';

export const HAND_DEPTH = 4.2;   // distance from camera to the hand interaction plane

const _camPos = new Vector3(...CAMERA.position);
const _camTarget = new Vector3(...CAMERA.target);
const _camDist = _camPos.distanceTo(_camTarget);

/**
 * Vertical FOV that still fits the table width at narrow viewport aspects. On a
 * normal 16:9 window this is the authored 50 degrees; on a 4:3 laptop it widens
 * only enough to keep the table's outer edge in frame.
 */
export function fovForAspect(aspect) {
  const halfWidth = TABLE.width / 2 + CAMERA.tableMargin;
  const needed = 2 * Math.atan(halfWidth / (_camDist * Math.max(aspect, 0.2))) * 180 / Math.PI;
  return Math.max(CAMERA.fov, Math.min(72, needed));
}

export function fitCamera(camera, aspect) {
  camera.aspect = aspect;
  camera.fov = fovForAspect(aspect);
  camera.updateProjectionMatrix();
  return camera;
}

export function createCamera(aspect) {
  const c = new PerspectiveCamera(fovForAspect(aspect), aspect, CAMERA.near, CAMERA.far);
  c.position.copy(_camPos);
  c.lookAt(_camTarget);
  c.updateMatrixWorld();
  return c;
}

export const planeHalfHeight = camera => HAND_DEPTH * Math.tan(camera.fov * Math.PI / 360);
const R = new Vector3(), U = new Vector3(), B = new Vector3();
export function cameraBasis(camera) { camera.updateMatrixWorld(); camera.matrixWorld.extractBasis(R, U, B); }   // call once per update
/** Plane (x,y,z) → world. Lateral offsets are scaled by depth so screen position depends only on (x,y):
 *  the Z hint changes z-order/shading, never where the hand appears (keeps grab raycasts consistent). */
export function planeToWorld(camera, x, y, z, out) {
  const d = HAND_DEPTH - z, k = d / HAND_DEPTH;
  return out.copy(camera.position).addScaledVector(R, x * k).addScaledVector(U, y * k).addScaledVector(B, -d);
}
