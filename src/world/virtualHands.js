import * as THREE from 'three';
import { cameraBasis, planeToWorld } from './camera.js';
import {
  HAND_BONES, BONE_COUNT, buildHandGeometry, makeBoneLocals, palmFrameFromLandmarks, solveBoneLocals,
} from './handModel.js';

// One shared, pre-generated hand mesh for every rig (positions/skin weights never change).
// Each rig has its own 16-bone skeleton + material, so hands fade independently and the GPU
// only deforms vertices. One draw call per hand.
const HAND_GEOMETRY = buildHandGeometry();
const SKIN = {
  color: 0xefc0a1, roughness: 0.72, metalness: 0.0,
  emissive: 0x4a2418, emissiveIntensity: 0.30, side: THREE.FrontSide,
};

class Rig {
  constructor(scene) {
    this.id = null;
    this.g = new THREE.Group(); this.g.visible = false; scene.add(this.g);

    this.palm = new THREE.Bone(); this.palm.name = 'palm';
    const fingers = HAND_BONES.slice(1).map(b => {
      const bone = new THREE.Bone(); bone.name = b.name;
      bone.position.copy(b.position); bone.quaternion.copy(b.quaternion);
      this.palm.add(bone); return bone;
    });
    this.bones = [this.palm, ...fingers];
    this.g.add(this.palm);
    this.skeleton = new THREE.Skeleton(this.bones);

    this.material = new THREE.MeshStandardMaterial({ ...SKIN, transparent: true, opacity: 1 });
    this.mesh = new THREE.SkinnedMesh(HAND_GEOMETRY, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.g.add(this.mesh);

    // Capture the canonical bind pose, then bind. Rest bone matrices are now the inverses.
    this.g.updateMatrixWorld(true);
    this.mesh.bind(this.skeleton);

    this.locals = makeBoneLocals();
    this.palmPos = new THREE.Vector3();
    this.palmQuat = new THREE.Quaternion();
    this.alpha = 1;
  }

  /** P: 21 world-space landmarks. alpha: 0..1 visibility. */
  pose(P, alpha) {
    const s = palmFrameFromLandmarks(P, this.palmPos, this.palmQuat);
    this.palm.position.copy(this.palmPos);
    this.palm.quaternion.copy(this.palmQuat);
    this.palm.scale.setScalar(s);
    solveBoneLocals(P, this.palmPos, this.palmQuat, s, this.locals);
    for (let i = 0; i < this.bones.length - 1; i++) {
      const b = this.bones[i + 1], l = this.locals[i];
      b.position.copy(l.position); b.quaternion.copy(l.quaternion); b.scale.set(1, l.scaleY, 1);
    }
    this.alpha = alpha;
    this.g.visible = alpha > 0.002;
    this.material.opacity = alpha;
    this.material.depthWrite = alpha > 0.92;
    this.g.updateMatrixWorld(true);
  }

  hide() { this.id = null; this.g.visible = false; }
}

export class VirtualHands {
  constructor(scene) {
    this.rigs = Array.from({ length: 4 }, () => new Rig(scene));
    this.p = Array.from({ length: 21 }, () => new THREE.Vector3());
  }

  /** tracks: [{id,label,plane(Float32Array 63),alpha,gesture,pinch}] — only visible ones. */
  update(camera, tracks) {
    cameraBasis(camera);
    for (const r of this.rigs) if (r.id !== null && !tracks.some(t => t.id === r.id)) r.hide();
    for (const t of tracks) {
      let r = this.rigs.find(x => x.id === t.id) || this.rigs.find(x => x.id === null); if (!r) continue;
      r.id = t.id;
      const pl = t.plane;
      for (let i = 0; i < 21; i++) planeToWorld(camera, pl[i * 3], pl[i * 3 + 1], pl[i * 3 + 2], this.p[i]);
      r.pose(this.p, t.alpha);
    }
  }
}

export { BONE_COUNT };
