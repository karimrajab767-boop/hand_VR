// One-Euro filter per landmark axis, per hand (id). No Three.js dependency.
// Parameters (see tests/phase2.mjs for measured effect at 30 fps, noise σ≈0.002):
//  minCutoff  Hz   Lower = steadier when still, but more lag on slow moves.      (1.0)
//  beta       –    Higher = cutoff rises faster with speed → less lag in motion,
//                  slightly more jitter during fast moves.                       (20)
//  dCutoff    Hz   Smoothing of the speed estimate. Higher = reacts sooner when a
//                  movement STARTS (Phase 1's 1 Hz gave ~66 ms lag).             (4)
//  world*     Same, for metric world landmarks (units: metres, speeds ~10x smaller → larger beta).
export class OneEuro {
  constructor(minCutoff, beta, dCutoff) { this.mc = minCutoff; this.beta = beta; this.dC = dCutoff; this.x = null; this.dx = 0; }
  static a(c, dt) { const tau = 1 / (2 * Math.PI * c); return 1 / (1 + tau / dt); }
  reset() { this.x = null; this.dx = 0; }
  filter(v, dt) {
    if (this.x === null) { this.x = v; return v; }
    this.dx += OneEuro.a(this.dC, dt) * ((v - this.x) / dt - this.dx);
    this.x += OneEuro.a(this.mc + this.beta * Math.abs(this.dx), dt) * (v - this.x);
    return this.x;
  }
}
export const DEFAULT_SMOOTHING = { minCutoff: 1.0, beta: 20, dCutoff: 4, worldMinCutoff: 1.0, worldBeta: 60, gapMs: 300 };
const mk = (n, mc, b, d) => Array.from({ length: n }, () => new OneEuro(mc, b, d));
const pts = () => Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));

export class HandSmoother {
  constructor(o = {}) { this.o = { ...DEFAULT_SMOOTHING, ...o }; this.e = new Map(); }
  configure(p) { Object.assign(this.o, p); this.e.clear(); }
  /** Returns arrays owned by the smoother (reused every frame). */
  smooth(key, hand, t) {
    const o = this.o; let e = this.e.get(key);
    if (!e) { e = { f: mk(63, o.minCutoff, o.beta, o.dCutoff), w: mk(63, o.worldMinCutoff, o.worldBeta, o.dCutoff), lm: pts(), wl: pts(), t }; this.e.set(key, e); }
    if (t - e.t > o.gapMs) { e.f.forEach(f => f.reset()); e.w.forEach(f => f.reset()); }
    const dt = Math.min(0.1, Math.max(1 / 120, (t - e.t) / 1000)); e.t = t;
    for (let i = 0; i < 21; i++) {
      const s = hand.landmarks[i], q = e.lm[i];
      q.x = e.f[i * 3].filter(s.x, dt); q.y = e.f[i * 3 + 1].filter(s.y, dt); q.z = e.f[i * 3 + 2].filter(s.z, dt);
      if (hand.world) { const w = hand.world[i], r = e.wl[i]; r.x = e.w[i * 3].filter(w.x, dt); r.y = e.w[i * 3 + 1].filter(w.y, dt); r.z = e.w[i * 3 + 2].filter(w.z, dt); }
    }
    return { landmarks: e.lm, world: hand.world ? e.wl : null };
  }
  reset(key) { this.e.delete(key); }
  prune(keep) { for (const k of this.e.keys()) if (!keep.has(k)) this.e.delete(k); }
}
