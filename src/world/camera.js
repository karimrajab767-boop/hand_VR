import { PerspectiveCamera, Vector3 } from 'three';
export const HAND_DEPTH = 4.2;   // distance from camera to the hand interaction plane
export function createCamera(aspect) {
  const c = new PerspectiveCamera(50, aspect, 0.1, 100); c.position.set(0, 0.6, 6); c.lookAt(0, 0.6, 0); c.updateMatrixWorld(); return c;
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
