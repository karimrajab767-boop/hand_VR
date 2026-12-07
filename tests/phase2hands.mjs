import assert from 'node:assert';
import * as THREE from 'three';
import {
  BONE_COUNT, FINGERS, HAND_BONES, PALM_SECTIONS, buildHandGeometry,
  makeBoneLocals, palmFrameFromLandmarks, solveBoneLocals,
} from '../src/world/handModel.js';
import { VirtualHands } from '../src/world/virtualHands.js';

let n = 0;
const T = (name, f) => {
  try { f(); n++; console.log('  ok  ' + name); }
  catch (e) { console.error('FAIL  ' + name + '\n  ' + (e.stack || e.message)); process.exitCode = 1; }
};
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} vs ${b}`);
const vecNear = (a, b, tol, m) => assert.ok(a.distanceTo(b) <= tol, `${m || ''} ${a.toArray()} vs ${b.toArray()}`);
console.log('Phase 2 hands — SYNTHETIC geometry & mapping tests');

// Canonical 21 landmarks matching HAND_BONES/FINGERS (palm units, y up).
function canonicalLandmarks(scale = 1) {
  const P = Array.from({ length: 21 }, () => new THREE.Vector3());
  P[0].set(0, 0, 0);
  for (const f of FINGERS) f.landmarks.forEach((li, k) => P[li].set(f.path[k + 1][0], f.path[k + 1][1], f.path[k + 1][2]).multiplyScalar(scale));
  return P;
}
function planeFrom(P) {
  const a = new Float32Array(63);
  P.forEach((p, i) => { a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.z; });
  return a;
}
function camera() {
  const c = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
  c.position.set(0, 0.6, 6); c.lookAt(0, 0.6, 0); c.updateMatrixWorld(); return c;
}

// ---- Geometry ----
const geo = buildHandGeometry();
T('geometry: single lightweight mesh with position + skinning attributes', () => {
  assert.ok(geo.attributes.position.count > 500, 'vertices ' + geo.attributes.position.count);
  assert.ok(geo.index.count > 1500, 'triangles ' + geo.index.count / 3);
  assert.ok(geo.attributes.position.count < 3500, 'stays lightweight');
  assert.ok(geo.index.count / 3 < 6000, 'stays lightweight');
  assert.ok(geo.attributes.skinIndex && geo.attributes.skinWeight);
  const sg = geo.attributes.skinWeight;
  for (let i = 0; i < sg.count; i++) {
    const sum = sg.getX(i) + sg.getY(i) + sg.getZ(i) + sg.getW(i);
    near(sum, 1, 1e-5, 'vertex ' + i + ' weights');
  }
});
T('geometry: all skin indices in range and every vertex finite', () => {
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  for (let i = 0; i < si.count; i++) for (const c of ['getX', 'getY', 'getZ', 'getW']) {
    const v = si[c](i); assert.ok(v >= 0 && v < BONE_COUNT, `skinIndex ${v}`);
  }
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i)) && Number.isFinite(p.getY(i)) && Number.isFinite(p.getZ(i)));
  assert.equal(sw.count, p.count);
});
T('geometry: palm has real volume and a hand-like silhouette', () => {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const w = b.max.x - b.min.x, h = b.max.y - b.min.y, t = b.max.z - b.min.z;
  assert.ok(w > 0.9 && w < 1.6, 'width ' + w);
  assert.ok(h > 1.3 && h < 2.2, 'height ' + h);
  assert.ok(t > 0.18 && t < 0.45, 'thickness ' + t);
  near(b.min.z, -b.max.z, 0.02, 'palm centred on z');
  assert.ok(PALM_SECTIONS.length >= 10);
});
T('geometry: five fingers with natural length ordering (middle > ring > index > pinky)', () => {
  const tip = name => FINGERS.find(f => f.name === name).path[4][1];
  assert.ok(tip('middle') > tip('ring'));
  assert.ok(tip('ring') > tip('index'));
  assert.ok(tip('index') > tip('pinky'));
  assert.ok(tip('thumb') < tip('pinky'), 'thumb reaches less far up than the fingers');
});
T('geometry: thumb is on the index side (+X), not the pinky side', () => {
  const thumb = FINGERS.find(f => f.name === 'thumb');
  const index = FINGERS.find(f => f.name === 'index');
  const pinky = FINGERS.find(f => f.name === 'pinky');
  assert.ok(thumb.path[4][0] > index.path[4][0]);
  assert.ok(index.path[4][0] > pinky.path[4][0]);
});

// ---- Skeleton ----
T('skeleton: palm + 3 bones per finger, all parented to the palm', () => {
  assert.equal(HAND_BONES.length, BONE_COUNT);
  assert.equal(BONE_COUNT, 16);
  assert.equal(HAND_BONES[0].name, 'palm');
  for (const b of HAND_BONES.slice(1)) {
    assert.equal(b.parent, 0);
    assert.ok(b.length > 0.05, b.name + ' length');
    near(b.quaternion.length(), 1, 1e-6);
  }
  assert.deepEqual(HAND_BONES.slice(1).map(b => b.name),
    ['thumb1', 'thumb2', 'thumb3', 'index1', 'index2', 'index3', 'middle1', 'middle2', 'middle3',
      'ring1', 'ring2', 'ring3', 'pinky1', 'pinky2', 'pinky3']);
});

// ---- Palm frame ----
T('mapping: palm frame is orthonormal, +Y wrist->middle MCP, +X index side', () => {
  const P = canonicalLandmarks(0.5);
  P[0].add(new THREE.Vector3(0.2, -0.4, 0.1));
  for (let i = 1; i < 21; i++) P[i].add(P[0]);
  const pos = new THREE.Vector3(), q = new THREE.Quaternion();
  const s = palmFrameFromLandmarks(P, pos, q);
  vecNear(pos, P[0], 1e-6, 'palm origin = wrist');
  near(s, P[9].distanceTo(P[0]), 1e-6, 'palm length');
  const Y = new THREE.Vector3(0, 1, 0).applyQuaternion(q), X = new THREE.Vector3(1, 0, 0).applyQuaternion(q), Z = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  vecNear(Y, P[9].clone().sub(P[0]).normalize(), 1e-5, 'Y');
  const lateral = P[5].clone().sub(P[0]); lateral.addScaledVector(Y, -lateral.dot(Y)).normalize();
  assert.ok(X.dot(lateral) > 0.99, 'X points toward the index side (lateral component)');
  assert.ok(X.x > 0.98, 'canonical index side is +X');
  near(X.length(), 1, 1e-6); near(Y.length(), 1, 1e-6); near(Z.length(), 1, 1e-6);
  near(X.dot(Y), 0, 1e-6); near(X.dot(Z), 0, 1e-6); near(Y.dot(Z), 0, 1e-6);
});
T('mapping: degenerate landmarks still produce a finite orthonormal palm frame', () => {
  const P = Array.from({ length: 21 }, () => new THREE.Vector3(1, 2, 3));
  const pos = new THREE.Vector3(), q = new THREE.Quaternion();
  const s = palmFrameFromLandmarks(P, pos, q);
  assert.ok(Number.isFinite(s) && s > 0);
  assert.ok(q.toArray().every(Number.isFinite));
  assert.ok(Number.isFinite(q.length()));
});

// ---- Bone solving: rest joints land on the tracked landmarks ----
T('mapping: every bone maps its canonical joints exactly onto the tracked landmarks', () => {
  const P = canonicalLandmarks(0.55);
  const off = new THREE.Vector3(-0.3, 0.9, 0.2);
  for (const p of P) p.add(off);
  // give the hand an arbitrary 3D tilt / depth so directions are not axis-aligned
  for (let i = 0; i < 21; i++) { P[i].x += P[i].y * 0.05; P[i].z += Math.sin(P[i].y * 2) * 0.03; }
  const pos = new THREE.Vector3(), q = new THREE.Quaternion();
  const s = palmFrameFromLandmarks(P, pos, q);
  const locals = solveBoneLocals(P, pos, q, s, makeBoneLocals());
  const palmWorld = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(s, s, s));
  const tmp = new THREE.Matrix4();
  HAND_BONES.slice(1).forEach((b, i) => {
    const rest = new THREE.Matrix4().compose(b.position, b.quaternion, new THREE.Vector3(1, 1, 1));
    const actual = new THREE.Matrix4().compose(locals[i].position, locals[i].quaternion, new THREE.Vector3(1, locals[i].scaleY, 1));
    const skin = new THREE.Matrix4().multiplyMatrices(palmWorld, actual).multiply(tmp.copy(rest).invert());
    const a = b.position.clone().applyMatrix4(skin);
    const restB = b.position.clone().addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(b.quaternion), b.length);
    const bb = restB.applyMatrix4(skin);
    vecNear(a, P[b.jointA], 1e-5, b.name + ' head');
    vecNear(bb, P[b.jointB], 1e-5, b.name + ' tail');
    assert.ok(locals[i].scaleY > 0.01 && locals[i].scaleY < 20, b.name + ' scale ' + locals[i].scaleY);
  });
});
T('mapping: pinching landmarks bring the thumb and index tips together', () => {
  const P = canonicalLandmarks(0.6);
  const meet = P[4].clone().add(P[8]).multiplyScalar(0.5);
  P[4].copy(meet); P[8].copy(meet);
  const pos = new THREE.Vector3(), q = new THREE.Quaternion();
  const s = palmFrameFromLandmarks(P, pos, q);
  const locals = solveBoneLocals(P, pos, q, s, makeBoneLocals());
  const palmWorld = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(s, s, s));
  const restTip = name => {
    const b = HAND_BONES.find(x => x.name === name + '3');
    return b.position.clone().addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(b.quaternion), b.length);
  };
  const skinOf = name => {
    const i = HAND_BONES.slice(1).findIndex(b => b.name === name + '3');
    const b = HAND_BONES[i + 1];
    const rest = new THREE.Matrix4().compose(b.position, b.quaternion, new THREE.Vector3(1, 1, 1));
    const actual = new THREE.Matrix4().compose(locals[i].position, locals[i].quaternion, new THREE.Vector3(1, locals[i].scaleY, 1));
    return new THREE.Matrix4().multiplyMatrices(palmWorld, actual).multiply(rest.invert());
  };
  const thumbTip = restTip('thumb').applyMatrix4(skinOf('thumb'));
  const indexTip = restTip('index').applyMatrix4(skinOf('index'));
  vecNear(thumbTip, indexTip, 1e-5, 'pinch tips');
  vecNear(thumbTip, P[4], 1e-5, 'thumb tip follows landmark');
});

// ---- VirtualHands integration (no WebGL; scene graph + math only) ----
T('rig: hands pose, fade, hide, and share one static geometry', () => {
  const scene = new THREE.Scene(), vh = new VirtualHands(scene), cam = camera();
  const P = canonicalLandmarks(0.7);
  const plane = planeFrom(P), g0 = vh.rigs[0].mesh.geometry;
  vh.update(cam, [{ id: 1, label: 'Left', plane, alpha: 0.55, gesture: 'open_palm' }]);
  const r = vh.rigs.find(x => x.id === 1);
  assert.ok(r && r.g.visible);
  assert.ok(r.mesh.isSkinnedMesh);
  assert.equal(r.bones.length, BONE_COUNT);
  near(r.material.opacity, 0.55, 1e-6);
  assert.equal(r.mesh.geometry, g0, 'geometry is shared, not rebuilt');
  const posVersion = g0.attributes.position.version, uuid = g0.uuid;
  assert.ok(r.bones.every(b => b.matrixWorld.elements.every(Number.isFinite)), 'finite bone matrices');
  assert.ok(r.bones[0].scale.x > 0, 'palm scale');

  for (let k = 0; k < 5; k++) vh.update(cam, [{ id: 1, label: 'Left', plane, alpha: 1, gesture: 'fist' }]);
  assert.equal(g0.uuid, uuid); assert.equal(g0.attributes.position.version, posVersion, 'no per-frame geometry writes');

  vh.update(cam, []);
  assert.equal(r.g.visible, false);
  assert.equal(r.id, null);
});
T('rig: two hands are independent and visually consistent', () => {
  const scene = new THREE.Scene(), vh = new VirtualHands(scene), cam = camera();
  const a = planeFrom(canonicalLandmarks(0.7));
  const P = canonicalLandmarks(0.7); for (const p of P) p.x += 1.2;
  const b = planeFrom(P);
  vh.update(cam, [
    { id: 10, label: 'Left', plane: a, alpha: 1, gesture: 'open_palm' },
    { id: 11, label: 'Right', plane: b, alpha: 0.7, gesture: 'open_palm' },
  ]);
  const ra = vh.rigs.find(x => x.id === 10), rb = vh.rigs.find(x => x.id === 11);
  assert.ok(ra && rb && ra !== rb && ra.g.visible && rb.g.visible);
  near(ra.material.opacity, 1, 1e-6); near(rb.material.opacity, 0.7, 1e-6);
  assert.equal(ra.material.color.getHex(), rb.material.color.getHex(), 'same skin tone');
  assert.equal(ra.material.roughness, rb.material.roughness);
  vh.update(cam, [{ id: 10, label: 'Left', plane: a, alpha: 1 }]);
  assert.equal(rb.g.visible, false, 'lost hand hidden');
  assert.equal(ra.g.visible, true, 'other hand unaffected');
});
T('rig: degenerate tracking data never produces NaN transforms', () => {
  const scene = new THREE.Scene(), vh = new VirtualHands(scene), cam = camera();
  const plane = new Float32Array(63).fill(0.5);
  vh.update(cam, [{ id: 7, label: 'Left', plane, alpha: 1 }]);
  const r = vh.rigs.find(x => x.id === 7);
  assert.ok(r.g.visible);
  assert.ok(r.bones.every(b => b.matrixWorld.elements.every(Number.isFinite)));
});

console.log(`Phase 2 hands synthetic: ${n} tests passed`);
