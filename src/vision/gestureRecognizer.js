// Pinch / Open Palm / Pointing / Fist. Hand-relative (palm-size normalised), with hysteresis.
// Prefers metric world landmarks (rotation/scale-stable); falls back to aspect-corrected image landmarks.
const W = 0, T3 = 3, T4 = 4, I_P = 6, I_T = 8, M_P = 10, M_T = 12, R_P = 14, R_T = 16, P_M = 17, P_P = 18, P_T = 20, M_MCP = 9;
export class GestureRecognizer {
  constructor(o = {}) { this.o = { pinchOn: 0.30, pinchOff: 0.50, holdFrames: 3, aspect: 4 / 3, ...o }; this.s = new Map(); }
  _d(a, b, ax) { return Math.hypot((a.x - b.x) * ax, a.y - b.y, (a.z - b.z) * ax); }
  update(key, lm, world) {
    const p = world || lm, ax = world ? 1 : this.o.aspect;
    let s = this.s.get(key);
    if (!s) { s = { pinch: false, stable: 'none', cand: 'none', n: 0 }; this.s.set(key, s); }
    const d = (a, b) => this._d(p[a], p[b], ax);
    const scale = d(W, M_MCP) || 1e-6;                       // wrist → middle MCP = hand size
    const pinchRatio = d(T4, I_T) / scale;
    const ext = (tip, pip) => d(tip, W) > d(pip, W) * 1.08;  // finger extended away from wrist
    const idx = ext(I_T, I_P), mid = ext(M_T, M_P), rng = ext(R_T, R_P), pnk = ext(P_T, P_P);
    const thumb = d(T4, P_M) > d(T3, P_M) * 1.08;
    const n = idx + mid + rng + pnk;
    // pinch with hysteresis; middle/ring/pinky curled all-fist can't be a pinch
    const indexAway = d(I_T, W) / scale > 1.15;               // curled index (fist) must not start a pinch
    if (!s.pinch && pinchRatio < this.o.pinchOn && indexAway) s.pinch = true;
    else if (s.pinch && pinchRatio > this.o.pinchOff) s.pinch = false;
    let raw = 'none';
    if (n === 4 && thumb) raw = 'open_palm';
    else if (n === 0) raw = 'fist';
    else if (idx && !mid && !rng && !pnk) raw = 'pointing';
    else if (n >= 3) raw = 'open_palm';
    if (raw === s.cand) s.n++; else { s.cand = raw; s.n = 1; }
    if (s.n >= this.o.holdFrames) s.stable = raw;            // hysteresis: must persist N frames
    const strength = Math.max(0, Math.min(1, 1 - (pinchRatio - this.o.pinchOn) / (this.o.pinchOff - this.o.pinchOn)));
    return { gesture: s.pinch ? 'pinch' : s.stable, pinch: s.pinch, pinchStrength: strength, pinchRatio, raw };
  }
  reset(key) { this.s.delete(key); }
  prune(seen) { for (const k of this.s.keys()) if (!seen.has(k)) this.s.delete(k); }
}
