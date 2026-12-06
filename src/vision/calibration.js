// Optional quick calibration: hold an OPEN PALM ~1 s per hand. Estimates palm size (video-height units)
// used by the mapper's stable hand scale. Stores only numbers (in memory); never images or video.
export class Calibration {
  constructor({ holdMs = 1000, tol = 0.08, minSamples = 8, secondWaitMs = 4000, maxMs = 20000 } = {}) {
    Object.assign(this, { holdMs, tol, minSamples, secondWaitMs, maxMs }); this.state = 'idle'; this.results = {}; this.message = '';
  }
  get active() { return this.state !== 'idle' && this.state !== 'done'; }
  start(now, onDone) { this.state = 'first'; this.t0 = now; this.results = {}; this.hold = null; this.onDone = onDone; this.message = 'Show one hand, open palm, and hold still'; }
  skip() { this._finish(); }
  /** hands: [{id,label,gesture,palm,visible}] — call at tracking rate. */
  update(now, hands) {
    if (!this.active) return;
    if (now - this.t0 > this.maxMs) return this._finish();
    if (this.state === 'second' && now - this.t2 > this.secondWaitMs) return this._finish();
    const c = hands.find(h => h.visible && h.label && !(h.label in this.results) && h.gesture === 'open_palm');
    if (!c) { this.hold = null; return; }
    if (!this.hold || this.hold.id !== c.id) this.hold = { id: c.id, t: now, s: [] };
    this.hold.s.push(c.palm);
    const med = this._median(this.hold.s);
    if (Math.abs(c.palm - med) > this.tol * med) { this.hold = { id: c.id, t: now, s: [c.palm] }; return; }  // moved too much
    if (now - this.hold.t >= this.holdMs && this.hold.s.length >= this.minSamples) {
      this.results[c.label] = med; this.hold = null;
      if (Object.keys(this.results).length >= 2) return this._finish();
      this.state = 'second'; this.t2 = now; this.message = c.label + ' hand done — show the other hand (open palm), or Skip';
    }
  }
  _median(a) { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  _finish() { const r = { ...this.results }; this.state = 'done'; this.message = Object.keys(r).length ? 'Calibrated' : 'Calibration skipped'; this.onDone?.(r); }
}
