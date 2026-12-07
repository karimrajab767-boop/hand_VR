// Synthetic landmark poses for the offline hand preview.
//
// The virtual hand is driven by 21 MediaPipe landmarks, so a pose is just a set of
// landmark positions. Everything here is generated in canonical hand space:
//   +Y = wrist -> middle knuckle, +X = index/thumb side, +Z = palm side.
// The preview multiplies the canonical points by a scale and offsets them in the
// interaction plane. No webcam and no MediaPipe are involved.
//
// Segment lengths are preserved for every finger (they come from FINGERS), so the
// synthetic poses stay inside the range real MediaPipe landmarks produce. The thumb
// uses 2-bone IK toward its target instead of hand-placed points, which previously
// stretched the thumb past the bone clamp and made pinch look broken.
import * as THREE from 'three';
import { FINGERS } from '../../src/world/handModel.js';

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const V = THREE.Vector3;

export function basePoints() {
  const P = Array.from({ length: 21 }, () => new THREE.Vector3());
  for (const f of FINGERS) f.landmarks.forEach((li, k) => P[li].set(f.path[k + 1][0], f.path[k + 1][1], f.path[k + 1][2]));
  return P;
}

function segLengths(f) {
  const out = [];
  for (let k = 0; k < 3; k++) {
    const a = f.path[k + 1], b = f.path[k + 2];
    out.push(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  return out;
}

/** Consecutive 2-bone IK. Returns the joint position; `tip` is clamped into reach. */
export function twoBoneIK(root, tip, l1, l2, pole) {
  const d = new V().subVectors(tip, root);
  let dist = d.length();
  const max = (l1 + l2) * 0.995, min = Math.abs(l1 - l2) * 1.01;
  if (dist > max) dist = max; else if (dist < min) dist = min;
  const u = d.clone().normalize();
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const perp = pole.clone().addScaledVector(u, -pole.dot(u));
  if (perp.lengthSq() < 1e-8) perp.set(0, 0, 1).addScaledVector(u, -u.z);
  perp.normalize();
  return {
    joint: root.clone().addScaledVector(u, a).addScaledVector(perp, h),
    tip: root.clone().addScaledVector(u, dist),
  };
}

/**
 * Rotate a finger chain cumulatively from its MCP. angles are [MCP, PIP, DIP] in degrees;
 * a positive rotation about +X curls toward +Z (the palm side), which is what a fist does.
 */
export function setChain(P, name, anglesDeg, axes = [X_AXIS, X_AXIS, X_AXIS]) {
  const f = FINGERS.find(x => x.name === name);
  const L = f.landmarks, lens = segLengths(f);
  const dir = new V(f.path[2][0] - f.path[1][0], f.path[2][1] - f.path[1][1], f.path[2][2] - f.path[1][2]).normalize();
  const p = P[L[0]].clone();
  for (let k = 0; k < 3; k++) {
    const q = new THREE.Quaternion().setFromAxisAngle(axes[k], anglesDeg[k] * Math.PI / 180);
    dir.applyQuaternion(q).normalize();
    p.addScaledVector(dir, lens[k]);
    P[L[k + 1]].copy(p);
  }
}

/** Move one whole digit laterally in the palm plane (tests finger spread). */
export function shiftFinger(P, name, dx, dy = 0, dz = 0) {
  for (const li of FINGERS.find(x => x.name === name).landmarks) P[li].add(new V(dx, dy, dz));
}

/**
 * Fold the thumb toward a target with anatomically consistent segment lengths.
 * Keeps the CMC (landmark 1) fixed, nudges the MCP (2) with `mcpShift` to model thenar
 * rotation, then 2-bone IK from the MCP to the target. The target is clamped into reach
 * so the thumb never stretches past the bone clamp.
 */
export function thumbTo(P, target, pole, mcpShift = new V()) {
  const f = FINGERS.find(x => x.name === 'thumb');
  const L = segLengths(f);
  P[2].add(mcpShift);
  const d = P[2].clone().sub(P[1]);
  if (d.lengthSq() > 1e-9) P[2].copy(P[1]).addScaledVector(d.normalize(), L[0]);
  const { joint, tip } = twoBoneIK(P[2], target, L[1], L[2], pole);
  P[3].copy(joint); P[4].copy(tip);
}

function relaxed(P) {
  for (const n of ['index', 'middle', 'ring', 'pinky']) setChain(P, n, [7, 12, 7]);
  thumbTo(P, new V(0.782, 0.986, 0.052), new V(0.8, 0, 0.6));
}

function fist(P) {
  for (const n of ['index', 'middle', 'ring', 'pinky']) setChain(P, n, [74, 100, 52]);
  // Thumb lies across the front of the curled index/middle phalanges.
  thumbTo(P, new V(0.240, 0.820, 0.420), new V(0.75, 0, 0.65));
}

function point(P) {
  for (const n of ['middle', 'ring', 'pinky']) setChain(P, n, [70, 100, 55]);
  thumbTo(P, new V(0.550, 0.700, 0.240), new V(0.8, 0, 0.6));
}

function half(P) {
  for (const n of ['index', 'middle', 'ring', 'pinky']) setChain(P, n, [35, 55, 25]);
  thumbTo(P, new V(0.530, 0.780, 0.260), new V(0.8, 0, 0.6));
}

function spread(P) {
  shiftFinger(P, 'index', 0.065, 0.005, 0);
  shiftFinger(P, 'ring', -0.045, 0, 0);
  shiftFinger(P, 'pinky', -0.085, -0.015, 0);
  shiftFinger(P, 'thumb', 0.05, -0.02, 0.01);
  for (const n of ['index', 'middle', 'ring', 'pinky']) setChain(P, n, [4, 8, 5]);
}

function pinch(P) {
  // Forward precision pinch: the index curls down and forward to bring its pulp in
  // front of the thumb, then the thumb is solved to meet that pulp (pulp-to-pulp).
  for (const n of ['middle', 'ring', 'pinky']) setChain(P, n, [40, 60, 28]);
  setChain(P, 'index', [50, 65, 30]);
  const target = P[8].clone();
  // small sideways separation so the two pads face each other instead of overlapping
  target.x -= 0.010;
  thumbTo(P, target, new V(0.65, 0, 0.76), new V(-0.02, 0.09, 0.17));
  P[8].x += 0.010;
}

const POSES = { open() {}, relaxed, fist, point, half, spread, pinch };

export function poseLandmarks(name) {
  const P = basePoints();
  (POSES[name] || POSES.open)(P);
  return P;
}
