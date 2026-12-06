import { Raycaster } from 'three';
export class RaycastController {
  constructor() { this.raycaster = new Raycaster(); }
  /** NDC → first hit on targets (or null). Returns the Raycaster for downstream plane math. */
  cast(ndc, camera, targets) {
    this.raycaster.setFromCamera(ndc, camera);
    return this.raycaster.intersectObjects(targets, false)[0] || null;
  }
}
