// Two-hand scale (distance ratio) and roll about the view axis (angle between pinch points, in screen space).
// Baseline is established when the second hand joins. No jumps on begin.
export class TransformController {
  constructor({ minScale = 0.3, maxScale = 3, aspect = () => 1, minDistance = 0.02 } = {}) {
    this.minScale = minScale;
    this.maxScale = maxScale;
    this.aspect = aspect;
    this.minDistance = minDistance;
    this.active = false;
    this.hands = null; // [keyA, keyB]
    this.d0 = 1;
    this.a0 = 0;
    this.s0 = 1;
    this.r0 = 0;
  }

  _m(a, b) {
    const dx = (b.x - a.x) * this.aspect();
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    return { d: Math.max(d, this.minDistance), ang: Math.atan2(dy, dx), rawD: d };
  }

  begin(keyA, ndcA, keyB, ndcB, obj) {
    const m = this._m(ndcA, ndcB);
    this.hands = [keyA, keyB];
    this.d0 = m.d;
    this.a0 = m.ang;
    this.s0 = obj.scale.x;
    this.r0 = obj.rotation.z;
    this.active = true;
    return true;
  }

  update(ndcA, ndcB, obj) {
    if (!this.active) return false;
    const m = this._m(ndcA, ndcB);
    // ignore truly degenerate/identical points to avoid NaN jumps, but still allow
    // very close hands to drive scale toward min via clamped distance.
    if (!Number.isFinite(m.rawD) || m.rawD < 1e-5) return false;
    const ratio = m.d / this.d0;
    const nextScale = Math.min(this.maxScale, Math.max(this.minScale, this.s0 * ratio));
    obj.scale.setScalar(nextScale);
    obj.rotation.z = this.r0 + (m.ang - this.a0);
    return true;
  }

  end() {
    this.active = false;
    this.hands = null;
  }
}
