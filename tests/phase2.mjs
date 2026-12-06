import assert from 'node:assert';
import { CoordinateMapper, palmLength } from '../src/world/coordinateMapper.js';
import { HandSmoother, OneEuro } from '../src/vision/handSmoothing.js';
import { TrackManager } from '../src/vision/trackManager.js';
import { Calibration } from '../src/vision/calibration.js';
let n = 0; const T = (name, f) => { try { f(); n++; console.log('  ok  ' + name); } catch (e) { console.error('FAIL  ' + name + '\n  ' + e.message); process.exitCode = 1; } };
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} vs ${b}`);
const VA = 4 / 3;
// Hand template in palm units; lm9 = exactly (0,1). x measured in palm lengths, y up.
const TX = Array.from({ length: 21 }, (_, i) => (i % 5 - 2) * 0.3), TY = Array.from({ length: 21 }, (_, i) => 0.2 + i * 0.1);
TX[0] = 0; TY[0] = 0; TX[9] = 0; TY[9] = 1;
const hand = (cx, cy, L, z = 0) => Array.from({ length: 21 }, (_, i) => ({ x: cx + TX[i] * L / VA, y: cy - TY[i] * L, z: z * TY[i] }));
const worldHand = (zs) => Array.from({ length: 21 }, (_, i) => ({ x: TX[i] * 0.09, y: -TY[i] * 0.09, z: zs ? zs[i] : 0 }));
const out = () => new Float32Array(63);
const dist2 = (o, a, b) => Math.hypot(o[a * 3] - o[b * 3], o[a * 3 + 1] - o[b * 3 + 1]);
console.log('Phase 2 — SYNTHETIC tests');

// ---- Coordinate mapping ----
T('mapper: image center → plane origin', () => { const m = new CoordinateMapper(), o = [0, 0]; m.setViewport(16 / 9, 2); m.point(.5, .5, o); near(o[0], 0, 1e-9); near(o[1], 0, 1e-9); });
T('mirroring: hand on image-left appears on screen-right; mirror:false reverses; up stays up', () => {
  const m = new CoordinateMapper(), o = [0, 0]; m.setViewport(16 / 9, 2); m.point(.25, .25, o); assert.ok(o[0] > 0 && o[1] > 0);
  m.configure({ mirror: false }); m.point(.25, .25, o); assert.ok(o[0] < 0 && o[1] > 0);
});
T('mirroring is consistent for the whole hand shape (finger tips keep their side of the wrist)', () => {
  const mm = new CoordinateMapper({ scaleMode: 'image' }); mm.setViewport(VA, 2); const lm = hand(.5, .7, .2), o = out(); mm.mapHand('a', 'Left', lm, null, o);
  for (let i = 1; i < 21; i++) { const imgDx = lm[i].x - lm[0].x; if (Math.abs(imgDx) > 1e-6) assert.ok(Math.sign(o[i * 3] - o[0]) === -Math.sign(imgDx), 'landmark ' + i); }
});
T('no stretching: equal pixel distances map to equal plane distances for any window aspect / fit', () => {
  for (const asp of [1, 16 / 9, 0.5, 21 / 9]) for (const fit of ['contain', 'cover']) {
    const m = new CoordinateMapper({ fit }); m.setViewport(asp, 1.9); const a = [0, 0], b = [0, 0], c = [0, 0];
    m.point(.4, .4, a); m.point(.4 + 64 / 640, .4, b); m.point(.4, .4 + 64 / 480, c);
    near(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1]), 1e-9, `aspect ${asp} ${fit}`);
  }
});
T('window resize keeps hand proportions (finger/palm ratio identical at every aspect)', () => {
  const ratios = [1, 16 / 9, 0.5].map(asp => { const m = new CoordinateMapper(); m.setViewport(asp, 1.9); const o = out(); m.mapHand('a', 'Left', hand(.4, .6, .2), null, o); return dist2(o, 0, 8) / dist2(o, 0, 9); });
  ratios.forEach(r => near(r, ratios[0], 1e-6));
});
T('contain: whole camera frame fits in view; ndc ±1 at the frame edge when aspects match', () => {
  const m = new CoordinateMapper(); m.setViewport(VA, 1.9); const o = [0, 0], p = { x: 0, y: 0 }; m.point(0, 0, o); m.ndc(o[0], o[1], p); near(p.x, 1, 1e-9); near(p.y, 1, 1e-9);
  m.setViewport(16 / 9, 1.9); m.point(0, 0, o); m.ndc(o[0], o[1], p); assert.ok(Math.abs(p.x) < 1 && near(p.y, 1, 1e-9) === undefined);
});
T('hand scale consistency: stable mode keeps palm size when the hand moves nearer/farther; image mode follows', () => {
  const size = (L, cfg) => { const m = new CoordinateMapper(cfg); m.setViewport(16 / 9, 1.9); const o = out(); m.mapHand('a', 'Left', hand(.5, .6, L), null, o); return dist2(o, 0, 9); };
  near(size(.10, { scaleFollow: 0 }) / size(.25, { scaleFollow: 0 }), 1, 0.01, 'stable');
  near(size(.25, { scaleMode: 'image' }) / size(.10, { scaleMode: 'image' }), 2.5, 0.01, 'image');
  const mid = size(.25, {}) / size(.10, {}); assert.ok(mid > 1 && mid < 2.5, 'blend ' + mid);
});
T('palm normalisation: after a sudden hand-size jump the mapped size converges to the reference within 10 frames, bounded by the raw ratio', () => {
  const m = new CoordinateMapper({ scaleFollow: 0 }); m.setViewport(16 / 9, 1.9); const o = out(); m.mapHand('a', 'Left', hand(.5, .6, .2), null, o); const s0 = dist2(o, 0, 9);
  m.mapHand('a', 'Left', hand(.5, .6, .3), null, o); const first = dist2(o, 0, 9) / s0; assert.ok(first > 1 && first < 1.5, 'bounded ' + first);
  for (let i = 0; i < 10; i++) m.mapHand('a', 'Left', hand(.5, .6, .3), null, o); near(dist2(o, 0, 9) / s0, 1, 0.03);
});
T('calibration changes mapped hand size; one calibrated hand is used for the other label', () => {
  const size = (m, lab) => { const o = out(); m.mapHand('a', lab, hand(.5, .6, .17), null, o); return dist2(o, 0, 9); };
  const m = new CoordinateMapper({ scaleFollow: 0 }); m.setViewport(16 / 9, 1.9); const base = size(m, 'Left'); m.reset('a');
  m.setCalibration({ Left: 0.255 }); const cal = size(m, 'Left'); near(cal / base, 1.5, 0.02); m.reset('a'); near(size(m, 'Right') / base, 1.5, 0.02);
});
T('depth hint: closer finger (smaller world z) → +Z; clamped; image-z fallback has same sign; plane XY unaffected', () => {
  const m = new CoordinateMapper(); m.setViewport(16 / 9, 1.9); const zs = Array(21).fill(0); zs[8] = -0.045; zs[12] = 5;
  const o = out(), o2 = out(); m.mapHand('a', 'Left', hand(.5, .6, .2), worldHand(zs), o); assert.ok(o[8 * 3 + 2] > 0); assert.ok(o[12 * 3 + 2] < 0);
  const palmU = dist2(o, 0, 9); near(Math.abs(o[12 * 3 + 2]), 1.5 * palmU, 0.02 * palmU, 'clamp');
  const m2 = new CoordinateMapper(); m2.setViewport(16 / 9, 1.9); m2.mapHand('a', 'Left', hand(.5, .6, .2), null, o2);
  for (let i = 0; i < 21; i++) { near(o[i * 3], o2[i * 3], 1e-6); near(o[i * 3 + 1], o2[i * 3 + 1], 1e-6); }
  const lz = hand(.5, .6, .2); lz[8].z = -0.05; m2.mapHand('b', 'Left', lz, null, o2); assert.ok(o2[8 * 3 + 2] > 0);
});

// ---- Smoothing ----
T('smoothing: per-landmark independence (moving one landmark leaves the others untouched)', () => {
  const s = new HandSmoother(), mk = x8 => ({ landmarks: hand(.5, .6, .2).map((p, i) => (i === 8 ? { ...p, x: x8 } : p)), world: null }); let r;
  for (let i = 0; i < 20; i++) r = s.smooth('a', mk(.5 + i * .01), i * 33); const before = r.landmarks[5].x;
  for (let i = 20; i < 40; i++) r = s.smooth('a', mk(.5 + i * .01), i * 33); near(r.landmarks[5].x, before, 1e-12); assert.ok(r.landmarks[8].x > .65);
});
T('smoothing: per-hand independence and reset()', () => {
  const s = new HandSmoother(); const A = x => ({ landmarks: hand(x, .5, .2), world: null }), B = { landmarks: hand(.2, .5, .2), world: null }; let b0;
  for (let i = 0; i < 30; i++) { s.smooth('A', A(.5 + Math.sin(i) * .1), i * 33); const r = s.smooth('B', B, i * 33); if (i === 0) b0 = r.landmarks[8].x; near(r.landmarks[8].x, b0, 1e-12); }
  s.reset('A'); const r = s.smooth('A', A(.9), 2000); near(r.landmarks[0].x, .9, 1e-9, 'reset snaps to the first sample');
});
T('smoothing: measured latency & jitter (new defaults vs Phase 1 params 1.2/8/1)', () => {
  const dt = 1 / 30; let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - .5; };
  const run = (mc, b, dc) => {
    let e = new OneEuro(mc, b, dc), si = 0, so = 0; for (let i = 0; i < 400; i++) { const v = .5 + rnd() * .006, o = e.filter(v, dt); if (i > 30) { si += (v - .5) ** 2; so += (o - .5) ** 2; } }
    const lag = sp => { const f = new OneEuro(mc, b, dc); let er = 0, k = 0; for (let i = 0; i < 150; i++) { const v = .2 + sp * i * dt, o = f.filter(v, dt); if (i > 100) { er += v - o; k++; } } return er / k / sp * 1000; };
    return { ratio: Math.sqrt(so / si), slow: lag(.05), med: lag(.3), fast: lag(1.5) };
  };
  const oldp = run(1.2, 8, 1), cur = run(1, 20, 4);
  console.log(`      Phase1: noise×${oldp.ratio.toFixed(2)} lag ${oldp.slow.toFixed(0)}/${oldp.med.toFixed(0)}/${oldp.fast.toFixed(0)} ms | Phase2: noise×${cur.ratio.toFixed(2)} lag ${cur.slow.toFixed(0)}/${cur.med.toFixed(0)}/${cur.fast.toFixed(0)} ms (slow/med/fast)`);
  assert.ok(cur.med < oldp.med && cur.slow < oldp.slow); assert.ok(cur.ratio < 0.5, 'still strongly de-jittered'); assert.ok(cur.fast < 10);
});

// ---- Tracking loss / recovery / identity ----
const det = (x, y, label, score = .9, off = 0) => ({ label, score, landmarks: hand(x, y, .2).map(p => ({ ...p, x: p.x + off })), world: null });
const frames = (tm, t0, ms, mkDets) => { let t = t0; for (; t < t0 + ms; t += 33) tm.update(mkDets(t), t); return t; };
const byLabel = (tm, l) => tm.tracks.find(t => t.label === l);
T('both hands tracked independently with stable ids and labels', () => {
  const tm = new TrackManager(); frames(tm, 0, 600, () => [det(.7, .5, 'Left'), det(.3, .5, 'Right')]);
  assert.equal(tm.tracks.length, 2); assert.notEqual(byLabel(tm, 'Left').id, byLabel(tm, 'Right').id);
});
T('one hand disappears: other unaffected; vanished hand fades and is hidden within grace+fade; never lingers', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 600, () => [det(.7, .5, 'Left'), det(.3, .5, 'Right')]); const R = byLabel(tm, 'Right'), L = byLabel(tm, 'Left');
  t = frames(tm, t, 60, tt => [det(.7, .5, 'Left')]); assert.equal(tm.state(R, t), 'held'); assert.ok(tm.alpha(R, t) > .9);
  t = frames(tm, t, 160, tt => [det(.7, .5, 'Left')]); const a = tm.alpha(R, t); assert.ok(a > 0 && a < 1, 'fading ' + a);
  t = frames(tm, t, 200, tt => [det(.7, .5, 'Left')]); assert.equal(tm.alpha(R, t), 0);
  assert.equal(tm.alpha(L, t), 1); assert.equal(tm.state(L, t), 'tracking');
});
T('both hands vanish: nothing visible after grace+fade, tracks forgotten after memory', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 600, () => [det(.7, .5, 'Left'), det(.3, .5, 'Right')]);
  t = frames(tm, t, 400, () => []); tm.tracks.forEach(tr => assert.equal(tm.alpha(tr, t), 0)); t = frames(tm, t, 1600, () => []); assert.equal(tm.tracks.length, 0);
});
T('brief dropout (<grace): same id, no resume reset, no alpha dip', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 600, () => [det(.5, .5, 'Left')]); const id = tm.tracks[0].id; tm.tracks[0].resumed = false;
  t = frames(tm, t, 99, () => []); t = frames(tm, t, 33, () => [det(.52, .5, 'Left')]); assert.equal(tm.tracks[0].id, id); assert.equal(tm.tracks[0].resumed, false); assert.equal(tm.alpha(tm.tracks[0], t), 1);
});
T('recovery after long loss: same id, resumed flag set, hand fades IN from 0 (no teleport)', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 600, () => [det(.7, .5, 'Left')]); const id = tm.tracks[0].id; tm.tracks[0].resumed = false;
  t = frames(tm, t, 800, () => []); t += 33; tm.update([det(.2, .3, 'Left')], t);                      // reappears far away
  const tr = tm.tracks[0]; assert.equal(tr.id, id); assert.equal(tr.resumed, true); near(tm.alpha(tr, t), 0, 1e-9);
  const t2 = frames(tm, t, 60, tt => [det(.2, .3, 'Left')]); const a = tm.alpha(tr, t2); assert.ok(a > 0 && a < 1);
  const t3 = frames(tm, t2, 200, tt => [det(.2, .3, 'Left')]); assert.equal(tm.alpha(tr, t3), 1);
});
T('recovery during fade-out resumes from the current alpha (no pop back to full)', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 600, () => [det(.7, .5, 'Left')]); t = frames(tm, t, 250, () => []); const tr = tm.tracks[0], a0 = tm.alpha(tr, t); assert.ok(a0 > 0 && a0 < 1);
  t += 33; tm.update([det(.7, .5, 'Left')], t); assert.ok(tm.alpha(tr, t) <= a0 + 1e-9 + 0.0001 + 33 / 150);
});
T('hand leaving the frame: partial landmarks flagged; track survives, then fades when lost', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 300, () => [det(.5, .5, 'Left')]);
  let k = 0; t = frames(tm, t, 600, () => [det(.5, .5, 'Left', .8, 0.04 * k++)]); assert.ok(tm.tracks[0].partial && tm.tracks[0].inFrame < 21 && tm.tracks.length === 1);
  t = frames(tm, t, 400, () => []); assert.equal(tm.alpha(tm.tracks[0], t), 0);
});
T('identity: one-frame wrong handedness does not change label/id; per-frame label flicker is absorbed', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 600, () => [det(.5, .5, 'Right')]); const id = tm.tracks[0].id;
  tm.update([det(.5, .5, 'Left', .95)], t += 33); assert.equal(tm.tracks[0].label, 'Right'); assert.equal(tm.tracks[0].id, id);
  let k = 0; frames(tm, t, 1000, () => [det(.5, .5, k++ % 4 === 0 ? 'Left' : 'Right')]); assert.equal(tm.tracks[0].label, 'Right'); assert.equal(tm.tracks.length, 1);
});
T('identity: low-confidence label never changes the track id (Phase 1 re-keyed it)', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 300, () => [det(.5, .5, 'Right', .9)]); const id = tm.tracks[0].id;
  frames(tm, t, 300, () => [det(.5, .5, 'Right', .3)]); assert.equal(tm.tracks.length, 1); assert.equal(tm.tracks[0].id, id);
});
T('identity: both detections labelled the same → position decides (image-right = user Left)', () => {
  const tm = new TrackManager(); frames(tm, 0, 300, () => [det(.7, .5, 'Right'), det(.3, .5, 'Right')]);
  const [a, b] = tm.tracks; const left = a.x > b.x ? a : b; assert.equal(left.label, 'Left'); assert.equal((left === a ? b : a).label, 'Right'); assert.equal(left.labelSource, 'position');
});
T('two-hand independence: moving one hand does not disturb the other track; crossing hands keeps ids', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 300, () => [det(.7, .5, 'Left'), det(.3, .5, 'Right')]); const L = byLabel(tm, 'Left'), R = byLabel(tm, 'Right'), ids = [L.id, R.id], rx = R.x;
  let k = 0; t = frames(tm, t, 330, () => { k++; return [det(.7 - k * .02, .5, 'Left'), det(.3, .5, 'Right')]; }); near(R.x, rx, 1e-9); assert.equal(tm.tracks.length, 2);
  k = 0; frames(tm, t, 660, () => { k++; return [det(.5 - k * .01, .5, 'Left'), det(.3 + k * .01, .5, 'Right')]; }); assert.deepEqual([L.id, R.id], ids); assert.equal(L.label, 'Left');
});
T('a hand returning after the memory window gets a new id (no stale identity)', () => {
  const tm = new TrackManager(); let t = frames(tm, 0, 300, () => [det(.5, .5, 'Left')]); const id = tm.tracks[0].id; t = frames(tm, t, 2000, () => []); tm.update([det(.5, .5, 'Left')], t + 33); assert.notEqual(tm.tracks[0].id, id);
});

// ---- Calibration ----
const palmHand = (id, label, palm, gesture = 'open_palm') => [{ id, label, gesture, palm, visible: true }];
T('calibration: steady open palm for ~1 s records median palm size; second hand optional (skips after wait)', () => {
  const c = new Calibration(); let res = null; c.start(0, r => { res = r; }); let t = 0;
  for (; t < 1300; t += 33) c.update(t, palmHand(1, 'Left', .17 + (t % 2 ? .001 : -.001)));
  assert.equal(c.state, 'second'); near(c.results.Left, .17, .002);
  for (; t < 6000; t += 33) c.update(t, []); assert.ok(res && Object.keys(res).length === 1 && c.state === 'done');
  const m = new CoordinateMapper(); m.setCalibration(res); near(m.refFor('Right'), m.refFor('Left'), 1e-12);
});
T('calibration: both hands → finishes immediately; fist or shaky hand restarts the hold; Skip works', () => {
  const c = new Calibration(); let res; c.start(0, r => { res = r; }); let t = 0;
  for (; t < 600; t += 33) c.update(t, palmHand(1, 'Left', .17)); c.update(t += 33, palmHand(1, 'Left', .17, 'fist')); for (; t < 1300; t += 33) c.update(t, palmHand(1, 'Left', .17)); assert.equal(c.state, 'first', 'hold restarted after fist');
  for (; t < 3000; t += 33) c.update(t, palmHand(1, 'Left', .17 * (1 + .25 * Math.sin(t / 60)))); assert.equal(c.state, 'first', 'shaky palm never completes');
  for (; t < 4300; t += 33) c.update(t, palmHand(1, 'Left', .17)); assert.equal(c.state, 'second');
  for (let k = 0; k < 40; k++, t += 33) c.update(t, [...palmHand(2, 'Right', .15)]); assert.ok(res && res.Left && res.Right && c.state === 'done');
  const c2 = new Calibration(); let r2; c2.start(0, r => { r2 = r; }); c2.skip(); assert.deepEqual(r2, {}); assert.equal(c2.message, 'Calibration skipped');
});
console.log(`Phase 2 synthetic: ${n} tests passed`);
