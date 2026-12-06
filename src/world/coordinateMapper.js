// Webcam landmarks → a camera-facing "interaction plane". Pure math, no Three.js.
//
// ASSUMPTIONS (read these):
//  * A single RGB webcam gives no reliable absolute depth. Hands live on ONE plane at a fixed
//    virtual depth; the pixel position of the wrist drives plane X/Y. Moving a hand toward the
//    camera does NOT move it in depth.
//  * Plane units: X right, Y up, Z toward the viewer; 1 unit = 1 world unit at the plane. The plane
//    is as tall as the viewport (2*halfHeight), so NDC = (X/(hh*aspect), Y/hh).
//  * Uniform scale on both axes (video px → plane): hands are never stretched by window resize or
//    by a different camera aspect. `fit:'contain'` shows the whole camera image (letterboxed);
//    `'cover'` fills the window but crops the camera edges.
//  * Hand SHAPE = (landmark − wrist) scaled by one uniform factor. `scaleMode:'stable'` normalises the
//    factor by the (low-passed) palm length so hands keep roughly constant on-screen size as they move
//    nearer/farther (palmEma low-passes the palm estimate: lower = less size noise but the hand "breathes"
//    for ~1/palmEma frames after a sudden size change); `scaleFollow` (0..1) blends back toward true image size (1 = pure image scale).
//  * Z (depth hint) comes from world landmarks (preferred) or image-z, expressed in palm lengths,
//    clamped. It is a RELATIVE SHAPE hint for rendering only — never metric 3D.
export const DEFAULT_MAPPING = {
  mirror: true, videoAspect: 4 / 3, fit: 'contain', gain: 1, centerX: 0, centerY: 0,
  scaleMode: 'stable', scaleFollow: 0.35, refPalm: 0.17, palmEma: 0.35,
  useWorldDepth: true, depthGain: 1, depthClamp: 1.5
};
const WRIST = 0, MID_MCP = 9;
/** Wrist→middle-MCP length in video-HEIGHT units (aspect-corrected). */
export function palmLength(lm, videoAspect) { return Math.hypot((lm[MID_MCP].x - lm[WRIST].x) * videoAspect, lm[MID_MCP].y - lm[WRIST].y); }

export class CoordinateMapper {
  constructor(cfg = {}) { this.cfg = { ...DEFAULT_MAPPING, ...cfg }; this.vp = { aspect: 16 / 9, hh: 1 }; this.palm = new Map(); this.ref = {}; }
  configure(p) { Object.assign(this.cfg, p); }
  setViewport(aspect, halfHeight) { this.vp.aspect = aspect; this.vp.hh = halfHeight; }
  setCalibration(refs) { this.ref = {}; for (const k of ['Left', 'Right']) if (refs[k] > 0) this.ref[k] = Math.min(0.4, Math.max(0.06, refs[k])); }
  refFor(label) {
    if (this.ref[label]) return this.ref[label];
    const v = Object.values(this.ref); return v.length ? v.reduce((a, b) => a + b) / v.length : this.cfg.refPalm;
  }
  /** Plane units per video-height unit. */
  unit() {
    const { videoAspect: va, fit, gain } = this.cfg, r = this.vp.aspect / va;
    return (fit === 'cover' ? Math.max(r, 1) : Math.min(r, 1)) * gain * 2 * this.vp.hh;
  }
  /** Normalised video point → plane XY (write into out[i], out[i+1]). */
  point(nx, ny, out, i = 0) {
    const c = this.cfg, s = this.unit();
    out[i] = ((c.mirror ? 0.5 - nx : nx - 0.5) * c.videoAspect) * s + c.centerX; out[i + 1] = (0.5 - ny) * s + c.centerY;
    return out;
  }
  ndc(px, py, out) { out.x = px / (this.vp.hh * this.vp.aspect); out.y = py / this.vp.hh; return out; }
  /** Fills out (Float32Array 63) with plane XYZ for 21 landmarks. Returns { palm, shape }. */
  mapHand(key, label, lm, world, out, reset = false) {
    const c = this.cfg, va = c.videoAspect, s = this.unit(), meas = palmLength(lm, va) || 1e-6;
    let p = this.palm.get(key); p = (p === undefined || reset) ? meas : p + (meas - p) * c.palmEma; this.palm.set(key, p);
    const shape = c.scaleMode === 'stable' ? s * Math.pow(this.refFor(label) / p, 1 - c.scaleFollow) : s;
    const w = lm[WRIST]; this.point(w.x, w.y, out, 0);
    const ax = out[0], ay = out[1], sx = c.mirror ? -1 : 1;
    const useW = c.useWorldDepth && world, palmWorldUnits = p * shape;
    let dp = 1; // palm length in the depth source's own units
    if (useW) dp = Math.hypot(world[MID_MCP].x - world[WRIST].x, world[MID_MCP].y - world[WRIST].y, world[MID_MCP].z - world[WRIST].z) || 1e-6;
    else dp = Math.hypot(lm[MID_MCP].x - w.x, (lm[MID_MCP].y - w.y) / va) || 1e-6;       // image-z is in image-width units
    const z0 = useW ? world[WRIST].z : w.z;
    for (let i = 0; i < 21; i++) {
      const l = lm[i], j = i * 3;
      out[j] = ax + sx * (l.x - w.x) * va * shape; out[j + 1] = ay - (l.y - w.y) * shape;
      const z = -((useW ? world[i].z : l.z) - z0) / dp * c.depthGain;                       // + = toward camera
      out[j + 2] = Math.max(-c.depthClamp, Math.min(c.depthClamp, z)) * palmWorldUnits;
    }
    return { palm: p, shape };
  }
  reset(key) { this.palm.delete(key); }
  prune(keep) { for (const k of this.palm.keys()) if (!keep.has(k)) this.palm.delete(k); }
}
