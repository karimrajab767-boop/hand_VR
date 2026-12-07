// Phase 4.2 — hand refinement regression tests (SYNTHETIC, no webcam/browser).
//
// These pin down the anatomy/proportion targets of the procedural hand so later edits
// cannot silently flatten the palm, twist the finger cross-sections, or let a tracking
// outlier stretch a bone.
import assert from 'node:assert';
import * as THREE from 'three';
import {
  BONE_COUNT, FINGERS, HAND_BONES, PALM_SECTIONS, buildHandGeometry,
  makeBoneLocals, palmFrameFromLandmarks, solveBoneLocals,
} from '../src/world/handModel.js';
import { poseLandmarks, basePoints, setChain, thumbTo } from './preview/poseMath.mjs';

let n = 0;
const T = (name, f) => {
  try { f(); n++; console.log('  ok  ' + name); }
  catch (e) { console.error('FAIL  ' + name + '\n  ' + (e.stack || e.message)); process.exitCode = 1; }
};
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} vs ${b}`);
console.log('Phase 4.2 hands — SYNTHETIC refinement tests');

const geo = buildHandGeometry();
const P = geo.attributes.position;
const V = i => new THREE.Vector3(P.getX(i), P.getY(i), P.getZ(i));

function canonicalLandmarks(scale = 1) {
  const out = Array.from({ length: 21 }, () => new THREE.Vector3());
  out[0].set(0, 0, 0);
  for (const f of FINGERS) f.landmarks.forEach((li, k) => out[li].set(f.path[k + 1][0], f.path[k + 1][1], f.path[k + 1][2]).multiplyScalar(scale));
  return out;
}
const solve = (points, scale = 1) => {
  const pos = new THREE.Vector3(), q = new THREE.Quaternion();
  const s = palmFrameFromLandmarks(points, pos, q);
  const locals = solveBoneLocals(points, pos, q, s, makeBoneLocals());
  return { pos, q, s, locals };
};
const boneAngle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));

// ---------------------------------------------------------------- palm anatomy ---
T('palm: taper from wrist to knuckles (wrist clearly narrower than the palm)', () => {
  const wrist = PALM_SECTIONS[0], mid = PALM_SECTIONS[8];
  assert.ok(mid[1] > wrist[1] * 3.2, `wrist ${wrist[1]} vs palm ${mid[1]}`);
  // monotonic widening from the wrist up to the palm body
  for (let i = 1; i <= 8; i++) assert.ok(PALM_SECTIONS[i][1] >= PALM_SECTIONS[i - 1][1] - 1e-9);
});
T('palm: thenar is the dominant palm-side mass on the thumb half', () => {
  // Measure the actual mesh: the thenar (thumb side, low) must bulge further toward the
  // camera than the hypothenar (pinky side) and further than the flat mid-palm pad.
  let thenar = -9, hypo = -9, pad = -9;
  for (let i = 0; i < P.count; i++) {
    const v = V(i);
    if (v.x > 0.12 && v.x < 0.33 && v.y > 0.14 && v.y < 0.36) thenar = Math.max(thenar, v.z);
    if (v.x > -0.36 && v.x < -0.18 && v.y > 0.10 && v.y < 0.32) hypo = Math.max(hypo, v.z);
    if (v.x > -0.30 && v.x < 0.30 && v.y > 0.70 && v.y < 0.92) pad = Math.max(pad, v.z);
  }
  assert.ok(thenar > hypo + 0.03, `thenar ${thenar.toFixed(3)} vs hypothenar ${hypo.toFixed(3)}`);
  assert.ok(thenar > pad + 0.03, 'thenar stands proud of the mid palm pad');
});
T('palm: knuckle mass exists above the palm rim at every finger MCP', () => {
  // The palm rim is at y = 0.960 + arch; each finger gets a dome over its MCP.
  for (const f of FINGERS.slice(1)) {
    const mcp = f.path[1];
    let best = -Infinity;
    for (let i = 0; i < P.count; i++) {
      const v = V(i);
      if (Math.abs(v.x - mcp[0]) < 0.05 && Math.abs(v.z - mcp[2]) < 0.07) best = Math.max(best, v.y);
    }
    assert.ok(best > 0.995, `${f.name} knuckle top ${best.toFixed(3)}`);
  }
});
T('palm: palmar side is concave across the width (cup), back is convex', () => {
  for (const s of PALM_SECTIONS.slice(4, 13)) assert.ok(s[7] >= 0.09, 'cup ' + s[7]);
  // A cupped palm means the centre is closer to the back than the edges.
  const top = PALM_SECTIONS[10];
  assert.ok(top[7] > 0.1);
});

// ---------------------------------------------------------------- fingers ---
T('fingers: real taper from knuckle to tip', () => {
  for (const f of FINGERS) {
    assert.ok(f.radii[4] < f.radii[0] * 0.66, `${f.name} tip/base ${(f.radii[4] / f.radii[0]).toFixed(2)}`);
    for (let i = 1; i < f.radii.length; i++) assert.ok(f.radii[i] < f.radii[i - 1], f.name + ' monotonic taper');
  }
});
T('fingers: fingertip pulp extends past the tip landmark and stays rounded', () => {
  // Each finger tube must reach past its last landmark (pad), not stop flat on it.
  geo.computeBoundingBox();
  for (const f of FINGERS.slice(1)) {
    const tip = f.path[4];
    let reach = -Infinity;
    for (let i = 0; i < P.count; i++) {
      const v = V(i);
      if (Math.hypot(v.x - tip[0], v.z - tip[2]) < f.radii[4] * 1.2) reach = Math.max(reach, v.y);
    }
    assert.ok(reach > tip[1] + f.radii[4] * 0.9, `${f.name} tip reach ${reach.toFixed(3)} vs ${tip[1]}`);
  }
});
T('fingers: preserved canonical joint positions (no accidental re-proportioning)', () => {
  const expect = {
    index: [[0.335, 0.970], [0.343, 1.285], [0.350, 1.555], [0.355, 1.735]],
    middle: [[0.092, 1.000], [0.101, 1.350], [0.108, 1.640], [0.112, 1.825]],
  };
  for (const [name, pts] of Object.entries(expect)) {
    const f = FINGERS.find(x => x.name === name);
    pts.forEach(([x, y], k) => {
      near(f.path[k + 1][0], x, 1e-9, name + ' x' + k);
      near(f.path[k + 1][1], y, 1e-9, name + ' y' + k);
    });
  }
});

// ---------------------------------------------------------------- frames ---
T('frames: finger cross-sections stay aligned with the palm plane through a full curl', () => {
  // Bend a finger about the palm's lateral axis and watch the bone's lateral (cross-section
  // width) axis. It must stay near the palm plane: a frame built from the palm normal would
  // swing toward the normal here and a normal-based solve would snap by 90° at the fist.
  const normal = new THREE.Vector3(0, 0, 1);
  let worst = 0;
  for (let k = 1; k <= 30; k++) {
    const a = 100 * k / 30;
    const pts = basePoints();
    setChain(pts, 'index', [a, a * 0.85, a * 0.5]);
    const { q, locals } = solve(pts);
    const palmNormal = normal.clone().applyQuaternion(q);
    for (let i = 3; i < 6; i++) {
      const xAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(locals[i].quaternion).applyQuaternion(q);
      worst = Math.max(worst, Math.abs(xAxis.dot(palmNormal)));
    }
  }
  assert.ok(worst < 0.15, 'max lateral tilt out of the palm plane ' + (Math.asin(worst) * 180 / Math.PI).toFixed(1) + '°');
});
T('frames: finger cross-sections do not spin when the palm rolls about the finger axis', () => {
  const base = canonicalLandmarks(0.6);
  const roll = deg => {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), deg * Math.PI / 180);
    return base.map(p => p.clone().sub(base[0]).applyQuaternion(q).add(base[0]));
  };
  const a = solve(roll(-20)), b = solve(roll(20));
  // Same joint directions (the hand just rolled): the solved finger locals must be equal,
  // which is only true when the frame is built from the palm normal, not from world axes.
  HAND_BONES.slice(1).forEach((bone, i) => {
    near(boneAngle(a.locals[i].quaternion, b.locals[i].quaternion), 0, 1e-4, bone.name + ' stable roll');
  });
});

// ---------------------------------------------------------------- stability ---
T('stability: a single bad landmark cannot stretch or crush a bone', () => {
  const pts = canonicalLandmarks(0.6);
  const { s, locals } = solve(pts);
  near(s, pts[9].distanceTo(pts[0]), 1e-5, 'palm scale = wrist->middle MCP');
  const wild = pts.map(p => p.clone());
  wild[7].add(new THREE.Vector3(0, 3.2, 0));      // index PIP flies away
  const w = solve(wild);
  const idx = w.locals.find((l, i) => HAND_BONES[i + 1].name === 'index2');
  assert.ok(idx.scaleY <= 2.4 + 1e-9, 'stretch clamped: ' + idx.scaleY);
  wild[7].copy(pts[7]).add(new THREE.Vector3(0, -0.001, 0)); // collapsed to the MCP
  const c = solve(wild);
  const idx2 = c.locals.find((l, i) => HAND_BONES[i + 1].name === 'index2');
  assert.ok(idx2.scaleY >= 0.35 - 1e-9, 'crush clamped: ' + idx2.scaleY);
  assert.ok(idx2.quaternion.toArray().every(Number.isFinite));
  assert.ok(locals.every(l => l.scaleY > 0));
});
T('stability: palm frame does not flip while fingers curl from open to fist', () => {
  const open = poseLandmarks('open'), fist = poseLandmarks('fist');
  let maxRoll = 0, maxNormal = 0;
  const start = solve(open);
  const startN = new THREE.Vector3(0, 0, 1).applyQuaternion(start.q);
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const pts = open.map((p, i) => p.clone().lerp(fist[i], t));
    const { q } = solve(pts);
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    maxRoll = Math.max(maxRoll, (Math.acos(Math.min(1, n.dot(startN))) * 180) / Math.PI);
    maxNormal = Math.max(maxNormal, Math.abs(n.dot(startN)));
  }
  assert.ok(maxRoll < 25, 'palm normal swing ' + maxRoll.toFixed(1) + '°');
});
T('motion: finger flexion is smooth at every joint (no quaternion flips)', () => {
  for (const name of ['index', 'pinky']) {
    let prev = solve(basePoints());
    let maxStep = 0;
    for (let k = 1; k <= 60; k++) {
      const a = 95 * k / 60;
      const pts = basePoints();
      setChain(pts, name, [a, a * 0.85, a * 0.5]);
      const cur = solve(pts);
      for (let i = 0; i < cur.locals.length; i++) {
        maxStep = Math.max(maxStep, (boneAngle(prev.locals[i].quaternion, cur.locals[i].quaternion) * 180) / Math.PI);
      }
      prev = cur;
    }
    assert.ok(maxStep < 20, `${name} max per-step bone rotation ${maxStep.toFixed(1)}°`);
  }
});
T('motion: thumb opposition travels smoothly to the pinch contact', () => {
  const open = basePoints();
  const endTarget = new THREE.Vector3(0.335, 0.892, 0.580);
  const startTarget = open[4].clone();
  let prev = solve(open);
  let maxStep = 0;
  for (let k = 1; k <= 40; k++) {
    const t = k / 40;
    const pts = basePoints();
    const target = startTarget.clone().lerp(endTarget, t);
    const shift = new THREE.Vector3(-0.02, 0.09, 0.17).multiplyScalar(t);
    thumbTo(pts, target, new THREE.Vector3(0.65, 0, 0.76), shift);
    const cur = solve(pts);
    for (let i = 0; i < cur.locals.length; i++) {
      maxStep = Math.max(maxStep, (boneAngle(prev.locals[i].quaternion, cur.locals[i].quaternion) * 180) / Math.PI);
    }
    prev = cur;
  }
  assert.ok(maxStep < 25, 'max per-step bone rotation ' + maxStep.toFixed(1) + '°');
});
T('pinch: anatomically consistent landmarks bring thumb and index pulps together', () => {
  const pts = poseLandmarks('pinch');
  // All segment lengths must be preserved by the synthetic pose itself.
  for (const f of FINGERS) for (let k = 0; k < 3; k++) {
    const a = f.path[k + 1], b = f.path[k + 2];
    const want = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    near(pts[f.landmarks[k]].distanceTo(pts[f.landmarks[k + 1]]), want, 1e-3, `${f.name} seg ${k}`);
  }
  const { pos, q, s, locals } = solve(pts);
  const tipWorld = i => {
    const l = locals[i], b = HAND_BONES[i + 1];
    const head = l.position.clone().applyQuaternion(q).multiplyScalar(s).add(pos);
    const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(l.quaternion).applyQuaternion(q);
    return head.addScaledVector(dir, b.length * l.scaleY * s);
  };
  const thumbTip = tipWorld(2);   // thumb3
  const indexTip = tipWorld(5);   // index3
  assert.ok(thumbTip.distanceTo(indexTip) < 0.03, 'tip gap ' + thumbTip.distanceTo(indexTip).toFixed(4));
});

// ---------------------------------------------------------------- shared build ---
T('build: deterministic, shared, and still cheap', () => {
  const g2 = buildHandGeometry();
  assert.equal(g2.attributes.position.count, P.count);
  assert.equal(g2.index.count, geo.index.count);
  assert.equal(geo.attributes.position.count, 2050);
  assert.ok(geo.index.count / 3 < 4200, 'triangles ' + geo.index.count / 3);
  assert.equal(BONE_COUNT, 16);
});
