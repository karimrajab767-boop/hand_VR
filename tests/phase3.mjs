import assert from 'node:assert';
import { InteractionManager } from '../src/interaction/interactionManager.js';
import { InteractionStateMachine, IState } from '../src/interaction/interactionStateMachine.js';
import { GrabController } from '../src/interaction/grabController.js';
import { TransformController } from '../src/interaction/transformController.js';

let n = 0;
const T = (name, fn) => { try { fn(); n++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name); console.error(e.stack); process.exitCode = 1; } };
const near = (a,b,t=1e-6,m='') => assert.ok(Math.abs(a-b) <= t, `${m} ${a} vs ${b} (tol ${t})`);

function makeCamera() {
  return {
    aspect: 16/9, fov: 50, position: { x:0, y:0.6, z:6 },
    getWorldDirection(v) { v.set(0,0,-1); return v; }
  };
}

function makeTarget(x=0,y=0.6,z=0) {
  return {
    position: { x, y, z, lerp(t, a) { this.x += (t.x-this.x)*a; this.y += (t.y-this.y)*a; this.z += (t.z-this.z)*a; }, set(x,y,z){ this.x=x; this.y=y; this.z=z; return this; }, copy(v){ this.x=v.x; this.y=v.y; this.z=v.z; return this; } },
    scale: { x:1, y:1, z:1, setScalar(s){ this.x=this.y=this.z=s; } },
    rotation: { z:0 },
  };
}

function makeRaycast(target, { hitRadius = 0.2 } = {}) {
  return {
    raycaster: {
      ray: { origin: { x:0,y:0.6,z:6 }, direction: { x:0,y:0,z:-1 } },
      setFromCamera(ndc, camera) {
        const fov = camera.fov * Math.PI/180;
        const h = Math.tan(fov/2) * 6;
        const w = h * (camera.aspect || 1);
        const px = (ndc.x || 0) * w;
        const py = (camera.position?.y ?? 0.6) + (ndc.y || 0) * h;
        const dx = px - camera.position.x;
        const dy = py - camera.position.y;
        const dz = (target.position.z) - camera.position.z;
        const len = Math.hypot(dx,dy,dz) || 1;
        this.ray.origin.x = camera.position.x; this.ray.origin.y = camera.position.y; this.ray.origin.z = camera.position.z;
        this.ray.direction.x = dx/len; this.ray.direction.y = dy/len; this.ray.direction.z = dz/len;
      }
    },
    cast(ndc) {
      const d = Math.hypot(ndc.x || 0, ndc.y || 0);
      return d <= hitRadius ? { point: { x: ndc.x, y: ndc.y, z: 0 } } : null;
    }
  };
}

function makeHand(key, { x=0, y=0, pinch=false, gesture='open_palm' } = {}) {
  return { key, gesture, pinch, pinchNdc: { x, y }, indexNdc: { x, y } };
}

console.log('Phase 3 — SYNTHETIC interaction tests');

T('state machine: idle -> hover -> pinch candidate -> grabbing', () => {
  const sm = new InteractionStateMachine({ pinchConfirmFrames: 2, releaseConfirmFrames: 2, lostGraceMs: 120, releaseAnimMs: 100 });
  let r = sm.step({ hovered:false, hoverKey:null, holderPresent:false, holderPinching:false, candidatePresent:false, candidatePinching:false, otherPinching:false, now:0 });
  assert.equal(r.state, IState.IDLE);
  r = sm.step({ hovered:true, hoverKey:'L', holderPresent:false, holderPinching:false, candidatePresent:true, candidatePinching:false, otherPinching:false, now:16 });
  assert.equal(r.state, IState.HOVERING);
  r = sm.step({ hovered:true, hoverKey:'L', holderPresent:false, holderPinching:false, candidatePresent:true, candidatePinching:true, otherPinching:false, now:32 });
  assert.equal(r.state, IState.PINCH_CANDIDATE); assert.equal(r.action, 'none');
  r = sm.step({ hovered:true, hoverKey:'L', holderPresent:false, holderPinching:false, candidatePresent:true, candidatePinching:true, otherPinching:false, now:48 });
  assert.equal(r.state, IState.GRABBING); assert.equal(r.action, 'beginGrab');
});

T('state machine: no duplicate grab after begin until released', () => {
  const sm = new InteractionStateMachine({ pinchConfirmFrames: 1 });
  sm.step({ hovered:true, hoverKey:'L', holderPresent:false, holderPinching:false, candidatePresent:true, candidatePinching:true, otherPinching:false, now:0 });
  const r = sm.step({ hovered:true, hoverKey:'L', holderPresent:true, holderPinching:true, candidatePresent:true, candidatePinching:true, otherPinching:false, now:16 });
  assert.equal(r.state, IState.GRABBING); assert.notEqual(r.action, 'beginGrab');
});

T('state machine: release requires confirmation frames', () => {
  const sm = new InteractionStateMachine({ pinchConfirmFrames: 1, releaseConfirmFrames: 3, releaseAnimMs: 50 });
  sm.step({ hovered:true, hoverKey:'L', holderPresent:false, holderPinching:false, candidatePresent:true, candidatePinching:true, otherPinching:false, now:0 });
  let r = sm.step({ hovered:false, hoverKey:null, holderPresent:true, holderPinching:false, candidatePresent:false, candidatePinching:false, otherPinching:false, now:16 });
  assert.equal(r.state, IState.GRABBING);
  r = sm.step({ hovered:false, hoverKey:null, holderPresent:true, holderPinching:false, candidatePresent:false, candidatePinching:false, otherPinching:false, now:32 });
  assert.equal(r.state, IState.GRABBING);
  r = sm.step({ hovered:false, hoverKey:null, holderPresent:true, holderPinching:false, candidatePresent:false, candidatePinching:false, otherPinching:false, now:48 });
  assert.equal(r.action, 'release');
  assert.equal(r.state, IState.RELEASING);
});

T('state machine: tracking lost grace then release', () => {
  const sm = new InteractionStateMachine({ pinchConfirmFrames: 1, lostGraceMs: 100, releaseAnimMs: 50 });
  sm.step({ hovered:true, hoverKey:'L', holderPresent:false, holderPinching:false, candidatePresent:true, candidatePinching:true, otherPinching:false, now:0 });
  let r = sm.step({ hovered:false, hoverKey:null, holderPresent:false, holderPinching:false, candidatePresent:false, candidatePinching:false, otherPinching:false, now:50 });
  assert.equal(r.state, IState.TRACKING_LOST);
  r = sm.step({ hovered:false, hoverKey:null, holderPresent:false, holderPinching:false, candidatePresent:false, candidatePinching:false, otherPinching:false, now:120 });
  assert.equal(r.state, IState.TRACKING_LOST); // still within 100ms grace (lost at 50)
  r = sm.step({ hovered:false, hoverKey:null, holderPresent:false, holderPinching:false, candidatePresent:false, candidatePinching:false, otherPinching:false, now:151 });
  assert.equal(r.action, 'release');
});

T('state machine: recovery from tracking lost when holder returns pinching', () => {
  const sm = new InteractionStateMachine({ pinchConfirmFrames: 1, lostGraceMs: 200 });
  sm.step({ hovered:true, hoverKey:'L', holderPresent:false, holderPinching:false, candidatePresent:true, candidatePinching:true, otherPinching:false, now:0 });
  sm.step({ hovered:false, hoverKey:null, holderPresent:false, holderPinching:false, candidatePresent:false, candidatePinching:false, otherPinching:false, now:50 });
  const r = sm.step({ hovered:false, hoverKey:null, holderPresent:true, holderPinching:true, candidatePresent:false, candidatePinching:false, otherPinching:false, now:100 });
  assert.equal(r.state, IState.GRABBING);
  assert.equal(r.action, 'none');
});

T('state machine: two-hand begin/end actions', () => {
  const sm = new InteractionStateMachine({ pinchConfirmFrames: 1 });
  sm.step({ hovered:true, hoverKey:'L', holderPresent:false, holderPinching:false, candidatePresent:true, candidatePinching:true, otherPinching:false, now:0 });
  let r = sm.step({ hovered:true, hoverKey:'L', holderPresent:true, holderPinching:true, candidatePresent:true, candidatePinching:true, otherPinching:true, now:16 });
  assert.equal(r.action, 'beginTwoHand');
  r = sm.step({ hovered:true, hoverKey:'L', holderPresent:true, holderPinching:true, candidatePresent:true, candidatePinching:true, otherPinching:true, now:32 });
  assert.equal(r.action, 'none');
  r = sm.step({ hovered:true, hoverKey:'L', holderPresent:true, holderPinching:true, candidatePresent:true, candidatePinching:true, otherPinching:false, now:48 });
  assert.equal(r.action, 'endTwoHand');
});

T('grab controller preserves offset (no jump on begin)', () => {
  const cam = makeCamera();
  const target = makeTarget(0, 0.6, 0);
  const g = new GrabController();
  const raycaster = { ray: { origin: {x:0,y:0.6,z:6}, direction: {x:0,y:0,z:-1} } };
  const ok = g.begin('L', raycaster, cam, target);
  assert.ok(ok);
  const before = { x: target.position.x, y: target.position.y, z: target.position.z };
  g.drag(raycaster, target, 1.0);
  near(target.position.x, before.x, 1e-3, 'x');
  near(target.position.y, before.y, 1e-3, 'y');
  near(target.position.z, before.z, 1e-3, 'z');
});

T('grab controller moves object by hand delta (offset preserved)', () => {
  const cam = makeCamera();
  const target = makeTarget(0, 0.6, 0);
  const g = new GrabController();
  const ray1 = { ray: { origin: {x:0,y:0.6,z:6}, direction: {x:0,y:0,z:-1} } };
  g.begin('L', ray1, cam, target);
  const dir = { x: 0.5, y: 0.1, z: -6 };
  const len = Math.hypot(dir.x,dir.y,dir.z);
  const ray2 = { ray: { origin: {x:0,y:0.6,z:6}, direction: {x:dir.x/len,y:dir.y/len,z:dir.z/len} } };
  for (let i=0;i<20;i++) g.drag(ray2, target, 1.0);
  assert.ok(target.position.x > 0.2, 'moved right');
  assert.ok(target.position.y > 0.6, 'moved up');
  near(target.position.z, 0, 1e-3, 'stays on plane z');
});

T('grab controller release is safe and idempotent', () => {
  const g = new GrabController();
  g.release(); g.release();
  assert.equal(g.active, false);
});

T('two-hand scaling respects limits and baseline', () => {
  const t = new TransformController({ minScale: 0.5, maxScale: 2, aspect: () => 1 });
  const obj = { scale: { x:1,y:1,z:1, setScalar(s){this.x=this.y=this.z=s;} }, rotation:{z:0} };
  t.begin('L', {x:-0.1,y:0}, 'R', {x:0.1,y:0}, obj);
  t.update({x:-1,y:0}, {x:1,y:0}, obj);
  assert.equal(obj.scale.x, 2);
  t.update({x:-0.001,y:0}, {x:0.001,y:0}, obj);
  assert.equal(obj.scale.x, 0.5);
});

T('two-hand rotation follows angle delta', () => {
  const t = new TransformController({ aspect: () => 1 });
  const obj = { scale: { x:1,y:1,z:1, setScalar(s){this.x=this.y=this.z=s;} }, rotation:{z:0} };
  t.begin('L', {x:-0.1,y:0}, 'R', {x:0.1,y:0}, obj);
  t.update({x:0,y:-0.1}, {x:0,y:0.1}, obj);
  near(obj.rotation.z, Math.PI/2, 1e-3, 'rot');
});

T('two-hand begin captures baseline (no jump)', () => {
  const t = new TransformController({ aspect: () => 1 });
  const obj = { scale: { x:1.4,y:1.4,z:1.4, setScalar(s){this.x=this.y=this.z=s;} }, rotation:{z:0.3} };
  t.begin('L', {x:-0.2,y:0.1}, 'R', {x:0.2,y:0.1}, obj);
  assert.equal(obj.scale.x, 1.4);
  assert.equal(obj.rotation.z, 0.3);
  t.update({x:-0.2,y:0.1}, {x:0.2,y:0.1}, obj);
  near(obj.scale.x, 1.4, 1e-6);
  near(obj.rotation.z, 0.3, 1e-6);
});

T('interaction: hover then pinch grabs and drags then release', () => {
  const target = makeTarget(0,0,0);
  const cam = makeCamera();
  const im = new InteractionManager({ camera: cam, target, hitTargets: [target], raycast: makeRaycast(target) });
  let t = 0;
  let r = im.update([makeHand('L', { x:0, y:0, pinch:false })], t+=16);
  assert.equal(r.label, 'hover');
  r = im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  assert.equal(r.candidate, true);
  r = im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  assert.equal(r.grabbed, true);
  const startX = target.position.x;
  for (let i=0;i<10;i++) { r = im.update([makeHand('L', { x:0.05 + i*0.01, y:0, pinch:true })], t+=16); }
  assert.ok(target.position.x > startX, 'object moved right');
  r = im.update([makeHand('L', { x:0.15, y:0, pinch:false })], t+=16);
  r = im.update([makeHand('L', { x:0.15, y:0, pinch:false })], t+=16);
  assert.equal(r.grabbed, false);
});

T('interaction: no grab when pinching away from object', () => {
  const target = makeTarget(0,0,0);
  const cam = makeCamera();
  const im = new InteractionManager({ camera: cam, target, hitTargets: [target], raycast: makeRaycast(target) });
  let t = 0;
  im.update([makeHand('L', { x:0.8, y:0.8, pinch:false })], t+=16);
  im.update([makeHand('L', { x:0.8, y:0.8, pinch:true })], t+=16);
  const r = im.update([makeHand('L', { x:0.8, y:0.8, pinch:true })], t+=16);
  assert.equal(r.grabbed, false);
});

T('interaction: no jump on grab start (offset preserved)', () => {
  const target = makeTarget(0,0,0);
  const cam = makeCamera();
  const im = new InteractionManager({ camera: cam, target, hitTargets: [target], raycast: makeRaycast(target) });
  let t=0;
  im.update([makeHand('L', { x:0.05, y:0.02, pinch:false })], t+=16);
  im.update([makeHand('L', { x:0.05, y:0.02, pinch:true })], t+=16);
  const before = { x: target.position.x, y: target.position.y, z: target.position.z };
  im.update([makeHand('L', { x:0.05, y:0.02, pinch:true })], t+=16);
  near(target.position.x, before.x, 0.05, 'x no jump');
  near(target.position.y, before.y, 0.05, 'y no jump');
  near(target.position.z, before.z, 0.05, 'z no jump');
});

T('interaction: tracking loss keeps object then releases after grace', () => {
  const target = makeTarget(0,0,0);
  const cam = makeCamera();
  const im = new InteractionManager({ camera: cam, target, hitTargets: [target], raycast: makeRaycast(target) });
  let t=0;
  im.update([makeHand('L', { x:0, y:0, pinch:false })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  im.update([makeHand('L', { x:0.1, y:0, pinch:true })], t+=16);
  const pos = { x: target.position.x, y: target.position.y, z: target.position.z };
  let r = im.update([], t+=16);
  assert.equal(r.trackingLost, true);
  assert.equal(r.grabbed, true);
  near(target.position.x, pos.x, 1e-6, 'object stays');
  r = im.update([], t+=200);
  assert.equal(r.grabbed, false);
});

T('interaction: tracking lost then hand returns recovers grab', () => {
  const target = makeTarget(0,0,0);
  const cam = makeCamera();
  const im = new InteractionManager({ camera: cam, target, hitTargets: [target], raycast: makeRaycast(target) });
  let t=0;
  im.update([makeHand('L', { x:0, y:0, pinch:false })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  im.update([], t+=40);
  const r = im.update([makeHand('L', { x:0.02, y:0, pinch:true })], t+=40);
  assert.equal(r.grabbed, true);
  assert.equal(r.trackingLost, false);
});

T('interaction: two-hand scale and then one-hand release keeps object stable', () => {
  const target = makeTarget(0,0,0);
  const cam = makeCamera();
  const im = new InteractionManager({ camera: cam, target, hitTargets: [target], raycast: makeRaycast(target) });
  let t=0;
  im.update([makeHand('L', { x:0, y:0, pinch:false })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  let r = im.update([makeHand('L', { x:-0.05, y:0, pinch:true }), makeHand('R', { x:0.05, y:0, pinch:true })], t+=16);
  assert.equal(r.twoHand, true);
  const scaleBefore = target.scale.x;
  for (let i=0;i<5;i++) r = im.update([makeHand('L', { x:-0.1 - i*0.02, y:0, pinch:true }), makeHand('R', { x:0.1 + i*0.02, y:0, pinch:true })], t+=16);
  assert.ok(target.scale.x > scaleBefore, 'scaled up');
  r = im.update([makeHand('L', { x:-0.18, y:0, pinch:true }), makeHand('R', { x:0.18, y:0, pinch:false })], t+=16);
  assert.equal(r.twoHand, false);
  assert.equal(r.grabbed, true);
  const posAfter = { x: target.position.x, y: target.position.y };
  r = im.update([makeHand('L', { x:-0.16, y:0, pinch:true })], t+=16);
  assert.ok(Math.abs(target.position.x - posAfter.x) < 0.3, 'no big jump after two-hand');
});

T('interaction: repeated pinch does not cause duplicate grab events', () => {
  const target = makeTarget(0,0,0);
  const cam = makeCamera();
  let changes = [];
  const im = new InteractionManager({ camera: cam, target, hitTargets: [target], raycast: makeRaycast(target), onChange: s => changes.push(s) });
  let t=0;
  im.update([makeHand('L', { x:0, y:0, pinch:false })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  const grabbedCount = changes.filter(s => s === 'grabbed').length;
  assert.equal(grabbedCount, 1);
});

T('interaction: hover selection picks first hitting hand deterministically', () => {
  const target = makeTarget(0,0,0);
  const cam = makeCamera();
  const im = new InteractionManager({ camera: cam, target, hitTargets: [target], raycast: makeRaycast(target) });
  const r = im.update([
    makeHand('A', { x:0.01, y:0, pinch:false }),
    makeHand('B', { x:-0.01, y:0, pinch:false }),
  ], 16);
  assert.equal(r.hoverKey, 'A');
});

T('interaction: candidate does not trigger when pinch not held long enough', () => {
  const target = makeTarget(0,0,0);
  const cam = makeCamera();
  const im = new InteractionManager({ camera: cam, target, hitTargets: [target], raycast: makeRaycast(target) });
  let t=0;
  im.update([makeHand('L', { x:0, y:0, pinch:false })], t+=16);
  im.update([makeHand('L', { x:0, y:0, pinch:true })], t+=16);
  const r = im.update([makeHand('L', { x:0, y:0, pinch:false })], t+=16);
  assert.equal(r.grabbed, false);
  assert.notEqual(r.label, 'grabbed');
});

console.log(`Phase 3 synthetic: ${n} tests passed`);
