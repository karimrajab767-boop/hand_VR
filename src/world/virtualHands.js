import * as THREE from 'three';
import { cameraBasis, planeToWorld } from './camera.js';
// Pooled procedural hands. All geometry/materials are created once; per frame we only move meshes.
// Anatomical connections (MediaPipe topology): thumb 0-1-2-3-4, index 5-6-7-8, middle 9-..-12, ring 13-..-16, pinky 17-..-20, palm arch via MCPs.
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const TIPS = [4, 8, 12, 16, 20], PALM = [0, 1, 5, 9, 13, 17];
const COLORS = { Left: 0x38bdf8, Right: 0xfb923c, none: 0xa78bfa };
const POOL = 4, UP = new THREE.Vector3(0, 1, 0);
const sphere = new THREE.SphereGeometry(1, 12, 8), cyl = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
const mat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });

class Rig {
  constructor(scene) {
    this.g = new THREE.Group(); this.g.visible = false; this.baseO = { joint: 0.9, tip: 1, bone: 0.8, palm: 0.22 };
    this.mJoint = mat(0xffffff, .9); this.mTip = mat(0xffffff, 1); this.mBone = mat(0xffffff, .8); this.mPalm = mat(0xffffff, .22); this.mPinch = mat(0xffffff, 1);
    this.mPalm.side = THREE.DoubleSide; this.mTip.color.set(0xffffff);
    this.joints = Array.from({ length: 21 }, (_, i) => { const m = new THREE.Mesh(sphere, TIPS.includes(i) ? this.mTip : this.mJoint); this.g.add(m); return m; });
    this.bones = BONES.map(() => { const m = new THREE.Mesh(cyl, this.mBone); this.g.add(m); return m; });
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PALM.length * 3), 3));
    pg.setIndex([0,1,2, 0,2,3, 0,3,4, 0,4,5]); this.palmGeo = pg; this.palm = new THREE.Mesh(pg, this.mPalm); this.palm.frustumCulled = false; this.g.add(this.palm);
    this.id = null; this.color = -1; scene.add(this.g);
  }
  setColor(c) {
    if (c === this.color) return; this.color = c; const col = new THREE.Color(c);   // only on label change
    this.mJoint.color.copy(col).multiplyScalar(0.8); this.mBone.color.copy(col); this.mPalm.color.copy(col); this.mTip.color.copy(col).lerp(new THREE.Color(0xffffff), 0.55);
  }
}
export class VirtualHands {
  constructor(scene) { this.rigs = Array.from({ length: POOL }, () => new Rig(scene)); this.p = Array.from({ length: 21 }, () => new THREE.Vector3()); this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.q = new THREE.Quaternion(); }
  /** tracks: [{id,label,plane(Float32Array 63),alpha,gesture,pinch}] — only visible ones. */
  update(camera, tracks) {
    cameraBasis(camera);
    for (const r of this.rigs) if (r.id !== null && !tracks.some(t => t.id === r.id)) { r.id = null; r.g.visible = false; }
    for (const t of tracks) {
      let r = this.rigs.find(x => x.id === t.id) || this.rigs.find(x => x.id === null); if (!r) continue;
      r.id = t.id; r.g.visible = true; r.setColor(COLORS[t.label] ?? COLORS.none);
      const P = this.p, pl = t.plane; for (let i = 0; i < 21; i++) planeToWorld(camera, pl[i * 3], pl[i * 3 + 1], pl[i * 3 + 2], P[i]);
      const u = P[0].distanceTo(P[9]) || 0.1;                                    // palm length in world units → proportional sizing
      for (let i = 0; i < 21; i++) { const m = r.joints[i], tip = TIPS.includes(i); m.position.copy(P[i]); m.scale.setScalar(u * (tip ? 0.115 : 0.07)); }
      for (let i = 0; i < BONES.length; i++) {
        const [s, e] = BONES[i], m = r.bones[i]; this.a.copy(P[s]); this.b.copy(P[e]).sub(this.a); const len = this.b.length() || 1e-4;
        m.position.copy(this.a).addScaledVector(this.b, 0.5); m.quaternion.setFromUnitVectors(UP, this.b.multiplyScalar(1 / len)); m.scale.set(u * 0.045, len, u * 0.045);
      }
      const arr = r.palmGeo.attributes.position.array; PALM.forEach((j, k) => { arr[k * 3] = P[j].x; arr[k * 3 + 1] = P[j].y; arr[k * 3 + 2] = P[j].z; });
      r.palmGeo.attributes.position.needsUpdate = true;
      const pinching = t.gesture === 'pinch'; r.joints[4].material = r.joints[8].material = pinching ? r.mPinch : r.mTip;
      const al = t.alpha; r.mJoint.opacity = .9 * al; r.mTip.opacity = al; r.mPinch.opacity = al; r.mBone.opacity = .8 * al; r.mPalm.opacity = .22 * al;
    }
  }
}
