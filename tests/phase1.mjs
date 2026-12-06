// Synthetic-landmark tests for the Three.js-free vision modules.
import { GestureRecognizer } from '../src/vision/gestureRecognizer.js';
import { HandSmoother } from '../src/vision/handSmoothing.js';
import assert from 'node:assert';
const P = (x, y, z = 0) => ({ x, y, z });
// Build an upright hand (metric-ish). Fingers: each = [mcp, pip, dip, tip]; extended adds length, curled folds back.
function hand({ ext = [1, 1, 1, 1], thumbOut = true, pinch = false }) {
  const l = Array.from({ length: 21 }, () => P(0, 0)); l[0] = P(0, 0);
  const xs = [-0.02, 0, 0.02, 0.04]; // index..pinky x
  ext.forEach((e, f) => { const b = 5 + f * 4, x = xs[f];
    l[b] = P(x, 0.09); l[b + 1] = P(x, 0.13); l[b + 2] = e ? P(x, 0.16) : P(x, 0.12); l[b + 3] = e ? P(x, 0.19) : P(x, 0.09); });
  l[1] = P(-0.03, 0.02); l[2] = P(-0.05, 0.05); l[3] = thumbOut ? P(-0.07, 0.08) : P(-0.03, 0.08); l[4] = thumbOut ? P(-0.10, 0.10) : P(-0.02, 0.09);
  if (pinch) l[4] = P(l[8].x + 0.005, l[8].y);
  return l;
}
const run = (lm, n = 5) => { const g = new GestureRecognizer(); let r; for (let i = 0; i < n; i++) r = g.update('h', lm, lm); return r; };
assert.equal(run(hand({})).gesture, 'open_palm');
assert.equal(run(hand({ ext: [0, 0, 0, 0], thumbOut: false })).gesture, 'fist');
assert.equal(run(hand({ ext: [1, 0, 0, 0], thumbOut: false })).gesture, 'pointing');
assert.equal(run(hand({ ext: [1, 0, 0, 0], pinch: true })).gesture, 'pinch');
// hysteresis: pinch stays on between on/off thresholds
const g = new GestureRecognizer(), base = hand({ ext: [1, 1, 1, 1] });
const at = r => { const l = base.map(p => ({ ...p })); l[4] = P(l[8].x - r * 0.09, l[8].y); return g.update('h', l, l); };
assert.ok(at(0.2).pinch); assert.ok(at(0.4).pinch, 'holds inside band'); assert.ok(!at(0.6).pinch); assert.ok(!at(0.4).pinch, 'stays off inside band');
// smoothing reduces jitter
const s = new HandSmoother(); let jit = 0, prev = null;
for (let i = 0; i < 60; i++) { const lm = Array.from({ length: 21 }, () => P(0.5 + (Math.random() - .5) * 0.01, 0.5, 0));
  const o = s.smooth('a', { landmarks: lm, world: null }, i * 33).landmarks[0].x; if (prev !== null) jit += Math.abs(o - prev); prev = o; }
assert.ok(jit / 59 < 0.004, 'smoothed jitter ' + jit / 59);
console.log('all synthetic tests passed');
