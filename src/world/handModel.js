// Stylized human-like hand: a single low-poly skinned mesh (palm + five continuous
// tapered fingers) driven by a 16-bone skeleton (palm + 3 bones per finger).
//
// Canonical space (all lengths in palm lengths, palm length = 1):
//   +Y : wrist -> middle MCP (up the hand)
//   +X : index / thumb side (thumb side)
//   +Z : palm normal
// Geometry is generated ONCE in canonical space and shared by every rig. Per frame we
// only move the bones, so the GPU skinning does the deformation (no per-frame geometry).
//
// MediaPipe landmark indices: wrist 0, thumb 1-4, index 5-8, middle 9-12,
// ring 13-16, pinky 17-20. Finger bones use segments (1->2, 2->3, 3->4) etc.
import * as THREE from 'three';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------
// Canonical hand specification
// ---------------------------------------------------------------------------------------------

// Palm cross-sections, wrist (bottom) -> MCP line (top): [y, halfWidth, halfThickness, centerX]
// A lofted superellipse gives a rounded, volumetric palm instead of a flat card.
export const PALM_SECTIONS = [
  [-0.18, 0.06, 0.030, 0.000],
  [-0.16, 0.15, 0.060, 0.000],
  [-0.11, 0.21, 0.090, 0.000],
  [-0.03, 0.25, 0.115, 0.005],
  [0.08, 0.285, 0.130, 0.010],
  [0.20, 0.320, 0.140, 0.016],
  [0.34, 0.355, 0.145, 0.020],
  [0.48, 0.385, 0.147, 0.018],
  [0.62, 0.412, 0.145, 0.012],
  [0.76, 0.435, 0.138, 0.006],
  [0.86, 0.448, 0.128, 0.002],
  [0.92, 0.442, 0.118, 0.000],
  [0.96, 0.405, 0.100, 0.000],
];

// Each finger: path = [base inside palm, MCP/CMC, PIP/MCP, DIP/IP, tip] in canonical space,
// radii = per path point. The thumb base/C-MC sits inside the thenar region.
export const FINGERS = [
  {
    name: 'thumb', landmarks: [1, 2, 3, 4],
    path: [[0.240, 0.220, 0.000], [0.360, 0.300, 0.010], [0.540, 0.520, 0.020], [0.710, 0.820, 0.010], [0.810, 1.100, 0.000]],
    radii: [0.090, 0.086, 0.077, 0.064, 0.046],
  },
  {
    name: 'index', landmarks: [5, 6, 7, 8],
    path: [[0.330, 0.820, 0.000], [0.330, 0.970, 0.000], [0.338, 1.295, 0.004], [0.345, 1.570, 0.000], [0.350, 1.750, -0.004]],
    radii: [0.080, 0.074, 0.067, 0.057, 0.046],
  },
  {
    name: 'middle', landmarks: [9, 10, 11, 12],
    path: [[0.090, 0.850, 0.000], [0.090, 1.000, 0.000], [0.100, 1.355, 0.004], [0.107, 1.650, 0.000], [0.112, 1.840, -0.004]],
    radii: [0.083, 0.077, 0.070, 0.059, 0.048],
  },
  {
    name: 'ring', landmarks: [13, 14, 15, 16],
    path: [[-0.120, 0.840, 0.000], [-0.120, 0.975, 0.000], [-0.115, 1.320, 0.004], [-0.108, 1.600, 0.000], [-0.102, 1.770, -0.004]],
    radii: [0.078, 0.073, 0.066, 0.056, 0.045],
  },
  {
    name: 'pinky', landmarks: [17, 18, 19, 20],
    path: [[-0.310, 0.770, 0.000], [-0.310, 0.905, 0.000], [-0.305, 1.170, 0.004], [-0.298, 1.380, 0.000], [-0.292, 1.520, -0.004]],
    radii: [0.069, 0.065, 0.059, 0.050, 0.041],
  },
];

export const PALM_BONE = 0;
export const BONE_COUNT = 1 + FINGERS.length * 3;

// Static rest skeleton: palm at the origin, then 3 bones per finger, all parented to the palm.
// Bone rest orientation maps +Y to the canonical segment direction; the bind inverse stores it.
export const HAND_BONES = (() => {
  const bones = [{ name: 'palm', parent: -1, position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), length: 1, jointA: -1, jointB: -1 }];
  for (const f of FINGERS) {
    const pts = f.path.map(p => new THREE.Vector3(p[0], p[1], p[2]));
    for (let k = 0; k < 3; k++) {
      const a = pts[k + 1], b = pts[k + 2];
      const d = b.clone().sub(a), len = Math.max(d.length(), 1e-6); d.divideScalar(len);
      bones.push({
        name: f.name + (k + 1), parent: PALM_BONE,
        position: a.clone(), quaternion: new THREE.Quaternion().setFromUnitVectors(Y_AXIS, d),
        length: len, jointA: f.landmarks[k], jointB: f.landmarks[k + 1],
      });
    }
  }
  return bones;
})();

const boneBase = fingerIndex => 1 + fingerIndex * 3;

// ---------------------------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------------------------

const smooth = t => t * t * (3 - 2 * t);
const clamp01 = t => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Two-bone blend factor around a joint at arc position jc. */
function blendAt(s, jc, bw) {
  return smooth(clamp01((s - (jc - bw)) / (2 * bw || 1)));
}

/** Skin weights (at most 2 bones) for a point at arc length s along one finger. */
function fingerWeights(s, a, bw, base) {
  // a = [0, mcp, pip, dip, tip] arc positions
  if (s <= a[1] - bw[0]) return [PALM_BONE, 0];
  if (s < a[1] + bw[0]) { const t = blendAt(s, a[1], bw[0]); return [PALM_BONE, base + 0, t]; }
  if (s <= a[2] - bw[1]) return [base + 0, 0];
  if (s < a[2] + bw[1]) { const t = blendAt(s, a[2], bw[1]); return [base + 0, base + 1, t]; }
  if (s <= a[3] - bw[2]) return [base + 1, 0];
  if (s < a[3] + bw[2]) { const t = blendAt(s, a[3], bw[2]); return [base + 1, base + 2, t]; }
  return [base + 2, 0];
}

function pushWeight(skinIndex, skinWeight, i0, i1, t) {
  // t = weight of the second bone
  skinIndex.push(i0, i1, 0, 0);
  skinWeight.push(1 - t, t, 0, 0);
}

function addPalm(pos, idx, skinIndex, skinWeight) {
  const n = 20, rings = PALM_SECTIONS.length;
  for (const [y, w, t, cx] of PALM_SECTIONS) {
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a);
      // superellipse (a little squarer than an ellipse -> slab-like volume)
      const ex = Math.sign(c) * Math.pow(Math.abs(c), 0.78);
      const ez = Math.sign(s) * Math.pow(Math.abs(s), 0.78);
      pos.push(cx + w * ex, y, t * ez);
      skinIndex.push(PALM_BONE, 0, 0, 0); skinWeight.push(1, 0, 0, 0);
    }
  }
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + j, d = (i + 1) * n + (j + 1) % n;
    idx.push(a, c, b, b, c, d);
  }
  // Rounded wrist and knuckle ends (fan caps; smooth normals make them read as rounded).
  for (const end of [0, rings - 1]) {
    const [y, , , cx] = PALM_SECTIONS[end];
    const center = pos.length / 3;
    pos.push(cx, y + (end === 0 ? -0.025 : 0.025), 0);
    skinIndex.push(PALM_BONE, 0, 0, 0); skinWeight.push(1, 0, 0, 0);
    const base = end * n;
    for (let j = 0; j < n; j++) {
      const a = base + j, b = base + (j + 1) % n;
      if (end === 0) idx.push(center, a, b); else idx.push(center, b, a);
    }
  }
}

function addFinger(pos, idx, skinIndex, skinWeight, spec, fingerIndex) {
  const base = boneBase(fingerIndex);
  const pts = spec.path.map(p => new THREE.Vector3(p[0], p[1], p[2]));
  const radii = spec.radii;
  const dir = [], len = [], arc = [0];
  for (let i = 0; i < 4; i++) {
    const d = pts[i + 1].clone().sub(pts[i]), L = Math.max(d.length(), 1e-6);
    dir.push(d.clone().divideScalar(L)); len.push(L); arc.push(arc[i] + L);
  }
  const bw = [
    0.32 * Math.min(len[0], len[1]),
    0.32 * Math.min(len[1], len[2]),
    0.32 * Math.min(len[2], len[3]),
  ];

  // Collect rings at arc positions. Joints are emitted once, with an averaged tangent so the
  // tube turns smoothly instead of pinching at the bend. Rings are spaced through the joint
  // blend region so bends stay smooth.
  const rings = [];
  for (let seg = 0; seg < 4; seg++) {
    for (const k of [0, 1, 2, 3]) {
      if (k === 3 && seg < 3) continue; // emitted by the next segment as its k = 0 ring
      const f = k / 3, s = arc[seg] + f * len[seg];
      const p = pts[seg].clone().lerp(pts[seg + 1], f);
      const r = radii[seg] * (1 - f) + radii[seg + 1] * f;
      const joint = seg > 0 && k === 0;
      const tangent = joint ? dir[seg - 1].clone().add(dir[seg]).normalize() : dir[seg].clone();
      const w = fingerWeights(s, arc, bw, base);
      rings.push({ p, r, tangent, i0: w[0], i1: w[1], t: w[2] ?? 0 });
    }
  }
  // Rounded fingertip: extend a little past the tip landmark with shrinking rings + cap.
  const tip = pts[4], td = dir[3], tr = radii[4];
  for (const [d, rr] of [[0.55, 0.80], [0.95, 0.44]]) {
    rings.push({ p: tip.clone().addScaledVector(td, tr * d), r: tr * rr, tangent: td.clone(), i0: base + 2, i1: 0, t: 0 });
  }

  const n = 10, baseVertex = pos.length / 3;
  for (const ring of rings) {
    let s = Z_AXIS.clone().cross(ring.tangent);
    if (s.lengthSq() < 1e-8) s = X_AXIS.clone().cross(ring.tangent);
    s.normalize();
    const u = ring.tangent.clone().cross(s).normalize();
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU, c = Math.cos(a), si = Math.sin(a);
      pos.push(ring.p.x + (s.x * c + u.x * si) * ring.r,
        ring.p.y + (s.y * c + u.y * si) * ring.r,
        ring.p.z + (s.z * c + u.z * si) * ring.r);
      pushWeight(skinIndex, skinWeight, ring.i0, ring.i1, ring.t);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
    const a = baseVertex + i * n + j, b = baseVertex + i * n + (j + 1) % n;
    const c = baseVertex + (i + 1) * n + j, d = baseVertex + (i + 1) * n + (j + 1) % n;
    idx.push(a, c, b, b, c, d);
  }

  // Tip cap fan.
  const tipCenter = pos.length / 3;
  const last = rings[rings.length - 1];
  pos.push(last.p.x + last.tangent.x * last.r * 0.75, last.p.y + last.tangent.y * last.r * 0.75, last.p.z + last.tangent.z * last.r * 0.75);
  pushWeight(skinIndex, skinWeight, base + 2, 0, 0);
  const lastBase = baseVertex + (rings.length - 1) * n;
  for (let j = 0; j < n; j++) idx.push(tipCenter, lastBase + j, lastBase + (j + 1) % n);

  // Base cap fan (hidden inside the palm).
  const baseCenter = pos.length / 3;
  pos.push(pts[0].x, pts[0].y, pts[0].z);
  pushWeight(skinIndex, skinWeight, PALM_BONE, 0, 0);
  for (let j = 0; j < n; j++) idx.push(baseCenter, baseVertex + (j + 1) % n, baseVertex + j);
}

/** Build the shared canonical hand geometry (positions + skin weights, smooth normals). */
export function buildHandGeometry() {
  const pos = [], idx = [], skinIndex = [], skinWeight = [];
  addPalm(pos, idx, skinIndex, skinWeight);
  FINGERS.forEach((f, i) => addFinger(pos, idx, skinIndex, skinWeight, f, i));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------------------------------------
// Landmark -> palm frame / bone transforms
// ---------------------------------------------------------------------------------------------

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _invQ = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _d = new THREE.Vector3();

/**
 * Rotation + scale of the palm from the wrist (0), middle MCP (9) and the knuckle line.
 * +Y = wrist->middle MCP, +X = index side, +Z = +X x +Y (palm normal).
 * Writes position/quaternion and returns the palm scale (world units per canonical unit).
 */
export function palmFrameFromLandmarks(p, outPos, outQuat) {
  let s = _v1.copy(p[9]).sub(p[0]).length();
  if (!(s > 1e-5)) { _v1.set(0, 1, 0); s = 0.1; } else _v1.divideScalar(s);
  // Use the whole knuckle line (index MCP - pinky MCP): much more stable than wrist->index,
  // especially when the fingers are curled into a fist.
  _v2.copy(p[5]).sub(p[17]);
  if (_v2.lengthSq() < 1e-8) _v2.copy(p[5]).sub(p[0]);
  _v2.addScaledVector(_v1, -_v2.dot(_v1));
  if (_v2.lengthSq() < 1e-10) _v2.copy(X_AXIS).addScaledVector(_v1, -_v2.dot(_v1));
  if (_v2.lengthSq() < 1e-10) _v2.set(1, 0, 0);
  _v2.normalize();
  _v3.crossVectors(_v2, _v1);
  if (_v3.lengthSq() < 1e-10) _v3.copy(Z_AXIS);
  _v3.normalize();
  _v2.crossVectors(_v1, _v3).normalize();          // re-orthogonalize (x = y x z)
  _m.makeBasis(_v2, _v1, _v3);
  outQuat.setFromRotationMatrix(_m);
  outPos.copy(p[0]);
  return s;
}

/**
 * Solve each finger bone's transform in palm-local canonical space.
 * out[i] = { position, quaternion, scaleY }. The bone's rest matrix already encodes the
 * canonical segment direction, so this only needs the palm-local actual segment.
 */
export function solveBoneLocals(p, palmPos, palmQuat, palmScale, out) {
  _invQ.copy(palmQuat).invert();
  const invScale = 1 / palmScale;
  for (let i = 0; i < HAND_BONES.length - 1; i++) {
    const b = HAND_BONES[i + 1], A = p[b.jointA], B = p[b.jointB];
    _d.copy(B).sub(A);
    let len = _d.length();
    if (!(len > 1e-6)) { _d.set(0, 1, 0); len = 1e-4; } else _d.divideScalar(len);
    _qWorld.setFromUnitVectors(Y_AXIS, _d);
    const o = out[i];
    o.position.copy(A).sub(palmPos).applyQuaternion(_invQ).multiplyScalar(invScale);
    o.quaternion.copy(_invQ).multiply(_qWorld);
    o.scaleY = len / (palmScale * b.length);
  }
  return out;
}

/** Per-bone scratch storage used by VirtualHands (allocated once). */
export function makeBoneLocals() {
  return Array.from({ length: BONE_COUNT - 1 }, () => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scaleY: 1 }));
}
