import { GrabController } from './grabController.js';
import { TransformController } from './transformController.js';
import { InteractionStateMachine, IState } from './interactionStateMachine.js';

function pickHover(entries) {
  for (const e of entries) if (e.hit) return e;
  return null;
}

class SimpleRay {
  constructor() {
    this.raycaster = {
      ray: { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: -1 } },
      setFromCamera(ndc, camera) {
        // Minimal NDC->ray for tests / fallback: orthographic-ish mapping on z=5 plane looking -Z.
        const aspect = camera.aspect || 1;
        const fov = (camera.fov || 50) * Math.PI / 180;
        const h = Math.tan(fov / 2);
        this.ray.origin.x = (camera.position?.x ?? 0);
        this.ray.origin.y = (camera.position?.y ?? 0);
        this.ray.origin.z = (camera.position?.z ?? 5);
        // direction toward near plane point
        const x = ndc.x * h * aspect;
        const y = ndc.y * h;
        const z = -1;
        const len = Math.hypot(x, y, z) || 1;
        this.ray.direction.x = x / len;
        this.ray.direction.y = y / len;
        this.ray.direction.z = z / len;
      },
    };
  }
  cast() { return null; }
}

export class InteractionManager {
  constructor({
    camera,
    target,
    hitTargets,
    onChange = () => {},
    now = () => performance.now(),
    raycast = null,
    resolveTarget = null,    // (hit) => targetObject|null
    onGrab = null,           // ({ key, hit, target }) => void
    onRelease = null,        // ({ key, target, hover }) => void
    onHover = null,          // ({ key, hit, target }|null) => void
    allowTwoHand = true,
  }) {
    this.camera = camera;
    this.target = target;
    this.hitTargets = hitTargets;
    this.onChange = onChange;
    this.now = now;
    this.ray = raycast || new SimpleRay();
    this.grab = new GrabController();
    this.xf = new TransformController({ aspect: () => this.camera.aspect || 1 });
    this.sm = new InteractionStateMachine();
    this.prevPinch = new Map();
    this.state = 'idle'; // external label
    this.hoveredKey = null;
    this.lastReleaseAt = 0;
    this.resolveTarget = resolveTarget;
    this.onGrab = onGrab;
    this.onRelease = onRelease;
    this.onHover = onHover;
    this.allowTwoHand = allowTwoHand;
    this.activeTarget = target;
    this.activeHit = null;
  }

  setTargets(hitTargets, target = this.target) {
    this.hitTargets = hitTargets;
    this.target = target;
    if (!this.grab.active) this.activeTarget = target;
  }

  // NDC comes from the shared CoordinateMapper (same plane the virtual hands are drawn on).
  _ndc(h) { return h.gesture === 'pointing' ? h.indexNdc : h.pinchNdc; }

  /** hands: [{key, gesture, pinch, pinchNdc, indexNdc}] ; nowMs: ms */
  update(hands, nowMs = this.now()) {
    // Build per-hand entries (deterministic order as given).
    const entries = [];
    const byKey = new Map();
    for (const h of hands) {
      const ndc = this._ndc(h);
      const hit = this.ray.cast(ndc, this.camera, this.hitTargets);
      const startedPinch = !!h.pinch && !this.prevPinch.get(h.key);
      const e = { key: h.key, h, ndc, hit, pinch: !!h.pinch, startedPinch };
      entries.push(e);
      byKey.set(h.key, e);
    }

    const hoverEntry = pickHover(entries);
    const hovered = !!hoverEntry;
    const hoverKey = hoverEntry ? hoverEntry.key : null;

    // Holder / candidate info for state machine
    const holderEntry = this.sm.holderKey ? byKey.get(this.sm.holderKey) : null;
    const holderPresent = !!holderEntry;
    const holderPinching = !!(holderEntry && holderEntry.pinch);

    // Candidate is hover hand when not grabbing; otherwise irrelevant
    const candidateEntry = hoverEntry;
    const candidatePresent = !!candidateEntry;
    const candidatePinching = !!(candidateEntry && candidateEntry.pinch);

    // Other pinching hand for two-hand transform (not the holder)
    let otherPinchEntry = null;
    if (this.allowTwoHand && this.sm.holderKey) {
      for (const e of entries) {
        if (e.key !== this.sm.holderKey && e.pinch) { otherPinchEntry = e; break; }
      }
    }

    const step = this.sm.step({
      hovered,
      hoverKey,
      holderPresent,
      holderPinching,
      candidatePresent,
      candidatePinching,
      otherPinching: !!otherPinchEntry,
      now: nowMs,
    });

    // Execute action
    if (step.action === 'beginGrab') {
      const grabHand = byKey.get(this.sm.holderKey) || candidateEntry;
      if (grabHand) {
        this.ray.raycaster.setFromCamera(grabHand.ndc, this.camera);
        this.activeHit = grabHand.hit || this.activeHit;
        const resolved = this.resolveTarget ? this.resolveTarget(this.activeHit) : this.target;
        this.activeTarget = resolved || this.target;
        const ok = this.grab.begin(this.sm.holderKey, this.ray.raycaster, this.camera, this.activeTarget);
        if (!ok) {
          // Failed to start (no plane hit) - reset state machine
          this.sm.reset();
          this.activeTarget = this.target;
          this.activeHit = null;
        } else {
          this.onGrab?.({ key: this.sm.holderKey, hit: this.activeHit, target: this.activeTarget });
        }
      } else {
        this.sm.reset();
      }
    } else if (step.action === 'release') {
      const releasedTarget = this.activeTarget;
      this._doRelease();
      this.sm.acknowledgeRelease();
      this.onRelease?.({ key: this.sm.holderKey || null, target: releasedTarget, hover: hoverEntry || null });
      this.activeTarget = this.target;
      this.activeHit = null;
    } else if (step.action === 'beginTwoHand') {
      if (holderEntry && otherPinchEntry) {
        this.xf.begin(this.sm.holderKey, holderEntry.ndc, otherPinchEntry.key, otherPinchEntry.ndc, this.activeTarget);
      } else {
        this.sm.twoHand = false;
      }
    } else if (step.action === 'endTwoHand') {
      this.xf.end();
      // Re-anchor grab from current holder position to avoid a jump after scaling.
      if (holderEntry) {
        this.ray.raycaster.setFromCamera(holderEntry.ndc, this.camera);
        this.grab.begin(this.sm.holderKey, this.ray.raycaster, this.camera, this.activeTarget);
      }
    }

    // While grabbed, update transform/drag
    if (this.sm.state === IState.GRABBING && this.grab.active && holderEntry) {
      if (this.xf.active) {
        const a = byKey.get(this.xf.hands?.[0]);
        const b = byKey.get(this.xf.hands?.[1]);
        if (a && b && a.pinch && b.pinch) {
          this.xf.update(a.ndc, b.ndc, this.activeTarget);
        } else {
          // one hand dropped out of transform unexpectedly
          this.xf.end();
          this.sm.twoHand = false;
          this.ray.raycaster.setFromCamera(holderEntry.ndc, this.camera);
          this.grab.begin(this.sm.holderKey, this.ray.raycaster, this.camera, this.activeTarget);
        }
      } else {
        this.ray.raycaster.setFromCamera(holderEntry.ndc, this.camera);
        this.grab.drag(this.ray.raycaster, this.activeTarget);
      }
    }

    // If state machine is TRACKING_LOST we keep object where it is (no drag).

    // Update previous pinch map
    for (const k of this.prevPinch.keys()) this.prevPinch.set(k, false);
    for (const e of entries) this.prevPinch.set(e.key, e.pinch);
    // prune removed hands
    for (const k of [...this.prevPinch.keys()]) if (!byKey.has(k)) this.prevPinch.delete(k);

    // External visible state label
    const label = this._label(this.sm.state, hovered);
    if (label !== this.state) { this.state = label; this.onChange(label); }
    this.hoveredKey = hovered ? hoverKey : null;
    this.onHover?.(hoverEntry ? { key: hoverEntry.key, hit: hoverEntry.hit, target: this.resolveTarget ? this.resolveTarget(hoverEntry.hit) : this.target } : null);

    return {
      state: this.sm.state,
      label,
      hover: hovered,
      hoverKey: this.hoveredKey,
      grabbed: this.grab.active,
      twoHand: this.xf.active,
      trackingLost: this.sm.state === IState.TRACKING_LOST,
      candidate: this.sm.state === IState.PINCH_CANDIDATE,
      releasedPulse: this.sm.state === IState.RELEASING,
      target: this.activeTarget,
      hit: hoverEntry?.hit || this.activeHit || null,
    };
  }

  _doRelease() {
    this.grab.release();
    if (this.xf.active) this.xf.end();
    this.lastReleaseAt = this.now();
  }

  _label(smState, hovered) {
    if (smState === IState.GRABBING) return this.xf.active ? 'scaling/rotating' : 'grabbed';
    if (smState === IState.TRACKING_LOST) return 'tracking lost';
    if (smState === IState.RELEASING) return 'released';
    if (smState === IState.PINCH_CANDIDATE) return 'pinch ready';
    if (smState === IState.HOVERING) return 'hover';
    return hovered ? 'hover' : 'idle';
  }

  // For tests / debug
  get machine() { return this.sm; }
}
