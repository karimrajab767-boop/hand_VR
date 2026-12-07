// Stylized human-like hand: a single low-poly skinned mesh (palm + five continuous
// tapered fingers) driven by a 16-bone skeleton (palm + 3 bones per finger).
//
// Canonical space (all lengths in palm lengths, palm length = 1):
//   +Y : wrist -> middle MCP (up the hand)
//   +X : index / thumb side (thumb side)
//   +Z : palm side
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

// Palm cross-sections, wrist (bottom) -> MCP line (top):
//   [y, halfWidthThumbSide, halfWidthPinkySide, halfThicknessBack, halfThicknessPalm,
//    centerX, knuckleArch, palmarCup]
// The asymmetric widths model the thenar (thumb-side) mass; the cup makes the palm side
// slightly concave across its width instead of a flat slab.
export const PALM_SECTIONS = [
  [-0.250, 0.090, 0.090, 0.050, 0.050, 0.000, 0.000, 0.00],
  [-0.215, 0.128, 0.124, 0.068, 0.067, 0.000, 0.000, 0.01],
  [-0.170, 0.172, 0.166, 0.090, 0.088, 0.000, 0.002, 0.03],
  [-0.105, 0.218, 0.208, 0.110, 0.106, 0.000, 0.004, 0.06],
  [-0.030, 0.242, 0.230, 0.120, 0.114, 0.000, 0.006, 0.09],
  [0.050, 0.266, 0.246, 0.128, 0.116, 0.002, 0.010, 0.11],
  [0.140, 0.300, 0.262, 0.134, 0.114, 0.006, 0.014, 0.13],
  [0.235, 0.334, 0.283, 0.138, 0.112, 0.010, 0.018, 0.14],
  [0.335, 0.362, 0.306, 0.141, 0.109, 0.012, 0.022, 0.15],
  [0.440, 0.386, 0.337, 0.142, 0.106, 0.012, 0.026, 0.15],
  [0.545, 0.402, 0.362, 0.141, 0.103, 0.010, 0.029, 0.15],
  [0.650, 0.414, 0.381, 0.139, 0.100, 0.008, 0.032, 0.14],
  [0.750, 0.421, 0.394, 0.135, 0.097, 0.006, 0.034, 0.13],
  [0.840, 0.418, 0.400, 0.128, 0.093, 0.004, 0.036, 0.11],
  [0.910, 0.401, 0.398, 0.118, 0.087, 0.002, 0.038, 0.09],
  [0.960, 0.368, 0.380, 0.103, 0.078, 0.000, 0.034, 0.06],
];

// Each finger: path = [base inside palm, MCP/CMC, PIP/MCP, DIP/IP, tip] in canonical space,
// radii = per path point. The thumb base/C-MC sits inside the thenar region.
// Radii are sized from real hand proportions: fingers are widest at the MCP and taper
// smoothly to a rounded pulp at the tip.
export const FINGERS = [
  {
    name: 'thumb', landmarks: [1, 2, 3, 4],
    path: [[0.220, 0.200, 0.000], [0.340, 0.290, 0.012], [0.520, 0.490, 0.028], [0.690, 0.770, 0.018], [0.800, 1.020, 0.000]],
    radii: [0.128, 0.114, 0.093, 0.077, 0.061],
  },
  {
    name: 'index', landmarks: [5, 6, 7, 8],
    path: [[0.335, 0.800, 0.000], [0.335, 0.970, 0.000], [0.343, 1.285, 0.006], [0.350, 1.555, 0.000], [0.355, 1.735, -0.006]],
    radii: [0.101, 0.097, 0.078, 0.065, 0.051],
  },
  {
    name: 'middle', landmarks: [9, 10, 11, 12],
    path: [[0.092, 0.835, 0.000], [0.092, 1.000, 0.000], [0.101, 1.350, 0.006], [0.108, 1.640, 0.000], [0.112, 1.825, -0.006]],
    radii: [0.105, 0.100, 0.081, 0.067, 0.053],
  },
  {
    name: 'ring', landmarks: [13, 14, 15, 16],
    path: [[-0.118, 0.820, 0.000], [-0.118, 0.975, 0.000], [-0.112, 1.310, 0.006], [-0.105, 1.585, 0.000], [-0.100, 1.755, -0.006]],
    radii: [0.099, 0.094, 0.076, 0.063, 0.050],
  },
  {
    name: 'pinky', landmarks: [17, 18, 19, 20],
    path: [[-0.305, 0.755, 0.000], [-0.305, 0.905, 0.000], [-0.300, 1.160, 0.006], [-0.294, 1.365, 0.000], [-0.288, 1.505, -0.006]],
    radii: [0.087, 0.082, 0.067, 0.056, 0.046],
  },
];

export const PALM_BONE = 0;
export const BONE_COUNT = 1 + FINGERS.length * 3;

// Stable bone frame built from a *finger-plane* lateral axis: the cross-section's side
// axis is the same for all three phalanges of a digit (the plane the finger bends in).
// Deriving it per bone (from the palm normal alone) makes the frame spin when a phalanx
// points at the palm normal (a curled fist) or folds back on itself; a single lateral per
// finger has neither singularity, so a full curl never twists the knuckle geometry.
function frameFromLateral(dir, lateral, outQuat) {
  const x = _frameX.copy(lateral).addScaledVector(dir, -lateral.dot(dir));
  if (x.lengthSq() < 1e-8) x.copy(dir).cross(Z_AXIS);
  if (x.lengthSq() < 1e-8) x.copy(dir).cross(Y_AXIS);
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  x.normalize();
  const z = _frameZ.copy(x).cross(dir).normalize();
  _frameM.makeBasis(x, dir, z);
  return outQuat.setFromRotationMatrix(_frameM);
}

const _frameX = new THREE.Vector3(), _frameZ = new THREE.Vector3(), _frameM = new THREE.Matrix4();

/**
 * Constant canonical lateral (cross-section width) axis per digit, taken from the digit's
 * rest direction in the palm plane (perpendicular to the palm normal), which is also the
 * ring orientation the tube geometry is built with. Using one lateral for all three
 * phalanges means a pure swing from rest introduces no twist: the frame is exactly the
 * rest frame rotated with the bone. Because the axis lies in the palm plane, an in-plane
 * curl cannot make it parallel to the bone, so it never degenerates.
 */
const DIGIT_LATERAL = FINGERS.map(f => {
  const a = f.path[1], b = f.path[4];
  const l = new THREE.Vector3(b[0] - a[0], b[1] - a[1], 0).cross(Z_AXIS);
  if (l.lengthSq() < 1e-8) l.set(1, 0, 0);
  return l.normalize();
});

// Static rest skeleton: palm at the origin, then 3 bones per finger, all parented to the palm.
// Bone rest orientation maps +Y to the canonical segment direction; the bind inverse stores it.
export const HAND_BONES = (() => {
  const bones = [{ name: 'palm', parent: -1, position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), length: 1, jointA: -1, jointB: -1 }];
  FINGERS.forEach((f, fi) => {
    const pts = f.path.map(p => new THREE.Vector3(p[0], p[1], p[2]));
    // One constant lateral per digit, shared by its three phalanges (see DIGIT_LATERAL).
    const lat = DIGIT_LATERAL[fi];
    for (let k = 0; k < 3; k++) {
      const a = pts[k + 1], b = pts[k + 2];
      const d = b.clone().sub(a), len = Math.max(d.length(), 1e-6); d.divideScalar(len);
      bones.push({
        name: f.name + (k + 1), parent: PALM_BONE,
        position: a.clone(), quaternion: frameFromLateral(d, lat, new THREE.Quaternion()),
        length: len, jointA: f.landmarks[k], jointB: f.landmarks[k + 1],
      });
    }
  });
  return bones;
})();

const boneBase = fingerIndex => 1 + fingerIndex * 3;

// ---------------------------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------------------------

const smooth = t => t * t * (3 - 2 * t);
const clamp01 = t => (t < 0 ? 0 : t > 1 ? 1 : t);
const gauss = t => Math.exp(-t * t);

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
  const n = 28, rings = PALM_SECTIONS.length;
  for (const [y, wPlus, wMinus, tBack, tPalm, cx, arch, cup] of PALM_SECTIONS) {
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a);
      // superellipse (a little squarer than an ellipse -> a hand has a broad, flat-ish face)
      const ex = Math.sign(c) * Math.pow(Math.abs(c), 0.80);
      const ez = Math.sign(s) * Math.pow(Math.abs(s), 0.80);
      const w = ex >= 0 ? wPlus : wMinus;
      const x = cx + w * ex;
      const yy = y + arch * (1 - ex * ex);
      // Asymmetric thickness: the back of the hand is convex, the palm is slightly cupped.
      let z = ez >= 0 ? tPalm * ez * (1 - cup * (1 - ex * ex)) : tBack * ez;
      // Thenar / hypothenar mounds on the palm side, fading out at the silhouette.
      if (ez > 0) {
        // Thenar eminence: the muscle mass that drives the thumb, widest low on the
        // thumb side, plus a second lobe that carries it toward the thumb base.
        const thenar = 0.070 * gauss((x - 0.215) / 0.145) * gauss((yy - 0.240) / 0.150)
          + 0.032 * gauss((x - 0.305) / 0.095) * gauss((yy - 0.140) / 0.105);
        const hypo = 0.030 * gauss((x + 0.275) / 0.125) * gauss((yy - 0.190) / 0.165);
        // palmar pad under the knuckles (keeps the palm from reading as a flat plate)
        const pad = 0.014 * gauss((yy - 0.790) / 0.105) * gauss((x - 0.020) / 0.300);
        // flexion creases: a soft distal transverse crease and a wrist crease
        const distal = 0.009 * gauss((yy - (0.545 + 0.10 * ex * ex)) / 0.032) * gauss((x - 0.02) / 0.33);
        const wrist = 0.007 * gauss((yy + 0.035) / 0.028);
        z += (thenar + hypo + pad - distal - wrist) * ez;
      }
      pos.push(x, yy, z);
      skinIndex.push(PALM_BONE, 0, 0, 0); skinWeight.push(1, 0, 0, 0);
    }
  }
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + j, d = (i + 1) * n + (j + 1) % n;
    idx.push(a, c, b, b, c, d);
  }
  // Rounded wrist and knuckle ends (fan caps; smooth normals make them read as rounded).
  for (const end of [0, rings - 1]) {
    const [y, , , , , cx, arch] = PALM_SECTIONS[end];
    const center = pos.length / 3;
    pos.push(cx, y + arch + (end === 0 ? -0.022 : 0.018), 0);
    skinIndex.push(PALM_BONE, 0, 0, 0); skinWeight.push(1, 0, 0, 0);
    const base = end * n;
    for (let j = 0; j < n; j++) {
      const a = base + j, b = base + (j + 1) % n;
      if (end === 0) idx.push(center, a, b); else idx.push(center, b, a);
    }
  }
}

/**
 * Knuckle / thenar mass: a smooth ellipsoid merged into the palm. Sits over a finger
 * root so the tube emerges from a real knuckle dome instead of being punched through a
 * flat plate. Weights are all palm, so it stays put when the finger bends.
 */
function addBlob(pos, idx, skinIndex, skinWeight, c, rx, ry, rz, nU = 14, nV = 8) {
  const start = pos.length / 3;
  for (let iv = 0; iv <= nV; iv++) {
    const phi = (iv / nV) * Math.PI, cy = Math.cos(phi), rr = Math.sin(phi);
    for (let iu = 0; iu < nU; iu++) {
      const th = (iu / nU) * TAU;
      pos.push(c[0] + Math.cos(th) * rr * rx, c[1] + cy * ry, c[2] + Math.sin(th) * rr * rz);
      skinIndex.push(PALM_BONE, 0, 0, 0); skinWeight.push(1, 0, 0, 0);
    }
  }
  for (let iv = 0; iv < nV; iv++) for (let iu = 0; iu < nU; iu++) {
    const a = start + iv * nU + iu, b = start + iv * nU + (iu + 1) % nU;
    const d = start + (iv + 1) * nU + iu, e = start + (iv + 1) * nU + (iu + 1) % nU;
    idx.push(a, b, d, b, e, d);
  }
}

function addKnuckles(pos, idx, skinIndex, skinWeight) {
  FINGERS.forEach((f, i) => {
    const mcp = f.path[1], r = f.radii[1];
    if (i === 0) {
      // thumb: a broader, flatter mass at the carpometacarpal joint (thenar base)
      addBlob(pos, idx, skinIndex, skinWeight,
        [mcp[0] + 0.005, mcp[1] - 0.020, mcp[2] - 0.005], 0.105, 0.130, 0.108);
    } else {
      // finger MCP: a dome slightly dorsal of the joint axis, wider than the finger
      addBlob(pos, idx, skinIndex, skinWeight,
        [mcp[0], mcp[1] - 0.075, mcp[2] - 0.020], r * 1.45, r * 1.20, r * 1.30);
    }
  });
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
  const jointBump = [0.055, 0.032, 0.020];    // MCP / PIP / DIP radius bulges
  const bumpW = [0.45, 0.40, 0.34].map((k, i) => k * Math.min(len[i], len[i + 1]));
  const knuckleW = 0.55 * Math.max(len[0], 1e-6);

  function radiusAt(s) {
    let seg = 0;
    while (seg < 3 && s > arc[seg + 1]) seg++;
    const f = clamp01((s - arc[seg]) / len[seg]);
    let r = radii[seg] * (1 - f) + radii[seg + 1] * f;
    for (let k = 0; k < 3; k++) r *= 1 + jointBump[k] * gauss((s - arc[k + 1]) / bumpW[k]);
    // flare centered on the MCP so the finger widens into the knuckle dome, plus a
    // strong root flare that tapers away by the MCP: the buried base becomes a wide cone
    // that meets the palm at a shallow angle, so the finger reads as growing out of the
    // hand instead of a tube punched through the palmar plate.
    r *= 1 + 0.16 * gauss((s - arc[1]) / knuckleW);
    if (s < arc[1]) r *= 1 + 0.45 * (1 - smooth(clamp01(s / Math.max(arc[1], 1e-6))));
    return r;
  }

  /** 0..1 dorsal joint swelling at arc position s (knuckles bulge on the back only). */
  function dorsalAt(s) {
    let d = 0;
    for (let k = 0; k < 3; k++) d += [0.14, 0.10, 0.07][k] * gauss((s - arc[k + 1]) / bumpW[k]);
    return Math.min(d, 0.22);
  }

  // Collect rings at arc positions. Joints are emitted once, with an averaged tangent so the
  // tube turns smoothly instead of pinching at the bend. Rings are spaced through the joint
  // blend region so bends stay smooth.
  const rings = [];
  for (let seg = 0; seg < 4; seg++) {
    for (const k of [0, 1, 2, 3]) {
      if (k === 3 && seg < 3) continue; // emitted by the next segment as its k = 0 ring
      const f = k / 3, s = arc[seg] + f * len[seg];
      const p = pts[seg].clone().lerp(pts[seg + 1], f);
      const r = radiusAt(s);
      const joint = seg > 0 && k === 0;
      const tangent = joint ? dir[seg - 1].clone().add(dir[seg]).normalize() : dir[seg].clone();
      const w = fingerWeights(s, arc, bw, base);
      rings.push({ p, r, s, tangent, i0: w[0], i1: w[1], t: w[2] ?? 0, dorsal: dorsalAt(s) });
    }
  }
  // Rounded fingertip: a fuller pulp and a rounder cap than a simple taper-to-a-point.
  const tip = pts[4], td = dir[3], tr = radii[4];
  for (const [d, rr] of [[0.40, 0.92], [0.75, 0.68], [1.00, 0.38]]) {
    rings.push({ p: tip.clone().addScaledVector(td, tr * d), r: tr * rr, s: arc[4] + tr * d, tangent: td.clone(), i0: base + 2, i1: 0, t: 0, dorsal: 0 });
  }

  const n = 12, baseVertex = pos.length / 3;
  for (const ring of rings) {
    // Stable elliptical cross-section: lateral axis in the palm plane, dorsal-palmar axis
    // along the palm normal. rx is slightly wider than rz like a real phalanx.
    let sx = _ringX.copy(ring.tangent).cross(Z_AXIS);
    if (sx.lengthSq() < 1e-8) sx.copy(ring.tangent).cross(X_AXIS);
    if (sx.lengthSq() < 1e-8) sx.set(1, 0, 0);
    sx.normalize();
    const ux = _ringU.copy(sx).cross(ring.tangent).normalize();
    const rx = ring.r * 1.06, rz = ring.r * 0.94;
    // Slight palmar pad near the tip: shift the last phalanx a touch toward the palm side.
    const pad = ring.s > arc[3] ? 0.10 * ring.r * smooth(clamp01((ring.s - arc[3]) / Math.max(arc[4] - arc[3], 1e-6))) : 0;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU, c = Math.cos(a), si = Math.sin(a);
      // dorsal swelling: only the back half (si < 0) of the ring grows at the joints
      const dr = 1 + ring.dorsal * (si < 0 ? -si : 0);
      pos.push(ring.p.x + sx.x * c * rx + ux.x * si * rz * dr + ux.x * pad,
        ring.p.y + sx.y * c * rx + ux.y * si * rz * dr + ux.y * pad,
        ring.p.z + sx.z * c * rx + ux.z * si * rz * dr + ux.z * pad);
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
  pos.push(last.p.x + last.tangent.x * last.r * 1.35, last.p.y + last.tangent.y * last.r * 1.35, last.p.z + last.tangent.z * last.r * 1.35);
  pushWeight(skinIndex, skinWeight, base + 2, 0, 0);
  const lastBase = baseVertex + (rings.length - 1) * n;
  for (let j = 0; j < n; j++) idx.push(tipCenter, lastBase + (j + 1) % n, lastBase + j);

  // Base cap fan (hidden inside the palm).
  const baseCenter = pos.length / 3;
  pos.push(pts[0].x, pts[0].y, pts[0].z);
  pushWeight(skinIndex, skinWeight, PALM_BONE, 0, 0);
  for (let j = 0; j < n; j++) idx.push(baseCenter, baseVertex + j, baseVertex + (j + 1) % n);
}
const _ringX = new THREE.Vector3(), _ringU = new THREE.Vector3();

/** Build the shared canonical hand geometry (positions + skin weights, smooth normals). */
export function buildHandGeometry() {
  const pos = [], idx = [], skinIndex = [], skinWeight = [];
  addPalm(pos, idx, skinIndex, skinWeight);
  addKnuckles(pos, idx, skinIndex, skinWeight);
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
const _lat = new THREE.Vector3();
const _d = new THREE.Vector3();
const _boneDir = new THREE.Vector3();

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
 * scaleY is clamped so an occasional bad landmark cannot stretch a phalanx absurdly.
 */
export function solveBoneLocals(p, palmPos, palmQuat, palmScale, out) {
  _invQ.copy(palmQuat).invert();
  const invScale = 1 / palmScale;
  for (let fi = 0; fi < FINGERS.length; fi++) {
    const f = FINGERS[fi];
    // The digit's constant canonical lateral, rotated into world space and shared by all
    // three phalanges: the bend frame cannot flip or twist (see DIGIT_LATERAL).
    _lat.copy(DIGIT_LATERAL[fi]).applyQuaternion(palmQuat);
    for (let k = 0; k < 3; k++) {
      const bi = 1 + fi * 3 + k, b = HAND_BONES[bi], A = p[b.jointA], B = p[b.jointB];
      _d.copy(B).sub(A);
      let len = _d.length();
      if (!(len > 1e-6)) { _d.set(0, 1, 0); len = 1e-4; } else _d.divideScalar(len);
      frameFromLateral(_d, _lat, _qWorld);
      const o = out[bi - 1];
      o.position.copy(A).sub(palmPos).applyQuaternion(_invQ).multiplyScalar(invScale);
      o.quaternion.copy(_invQ).multiply(_qWorld);
      // Palm-scale-normalised segment length. Clamped to keep tracking outliers from
      // producing spaghetti fingers; normal hand motion stays well inside this range.
      o.scaleY = Math.min(2.4, Math.max(0.35, len / (palmScale * b.length)));
    }
  }
  return out;
}

/** Per-bone scratch storage used by VirtualHands (allocated once). */
export function makeBoneLocals() {
  return Array.from({ length: BONE_COUNT - 1 }, () => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scaleY: 1 }));
}
