// Deterministic interaction state machine. Pure logic, no Three.js / DOM.
// States: IDLE, HOVERING, PINCH_CANDIDATE, GRABBING, RELEASING, TRACKING_LOST
export const IState = Object.freeze({
  IDLE: 'IDLE',
  HOVERING: 'HOVERING',
  PINCH_CANDIDATE: 'PINCH_CANDIDATE',
  GRABBING: 'GRABBING',
  RELEASING: 'RELEASING',
  TRACKING_LOST: 'TRACKING_LOST',
});

export const DEFAULT_INTERACTION = {
  pinchConfirmFrames: 2,      // frames pinch must be seen while hovering before grab
  releaseConfirmFrames: 2,    // frames without pinch before release (when holder present)
  lostGraceMs: 120,           // ms to wait for holder to reappear before dropping grab
  releaseAnimMs: 180,         // how long RELEASING is reported before returning to idle/hover
  minTransformDistance: 0.02, // NDC distance floor to avoid scale blowups
  maxScale: 3,
  minScale: 0.3,
};

export class InteractionStateMachine {
  constructor(o = {}) {
    this.o = { ...DEFAULT_INTERACTION, ...o };
    this.state = IState.IDLE;
    this.hoverKey = null;
    this.holderKey = null;
    this.pinchFrames = 0;
    this.releaseFrames = 0;
    this.lostSince = null;
    this.releaseUntil = 0;
    this.twoHand = false;
  }

  /** Reset to idle (used on hard reset). */
  reset() {
    this.state = IState.IDLE; this.hoverKey = null; this.holderKey = null;
    this.pinchFrames = 0; this.releaseFrames = 0; this.lostSince = null; this.releaseUntil = 0; this.twoHand = false;
  }

  /**
   * Compute next state. This does NOT mutate external objects; it only mutates this machine.
   * @param {object} input
   * @param {boolean} input.hovered - any hand is hovering a target
   * @param {string|null} input.hoverKey - key of hovering hand (first hit)
   * @param {boolean} input.holderPresent - the grabbing hand is present in live hands
   * @param {boolean} input.holderPinching - the grabbing hand is currently pinching
   * @param {boolean} input.candidatePresent - the hover/candidate hand is present
   * @param {boolean} input.candidatePinching - the hover/candidate hand is pinching
   * @param {boolean} input.otherPinching - a second hand is pinching (for two-hand)
   * @param {number} input.now - ms timestamp
   * @returns {{state:string, action:string|null}} action is one of: 'beginGrab','release','beginTwoHand','endTwoHand','none'
   */
  step(input) {
    const { hovered, hoverKey, holderPresent, holderPinching, candidatePresent, candidatePinching, otherPinching, now } = input;
    const o = this.o;
    let action = 'none';

    // Active grab states
    if (this.state === IState.GRABBING || this.state === IState.TRACKING_LOST) {
      if (!holderPresent) {
        // holder missing
        if (this.state !== IState.TRACKING_LOST) { this.state = IState.TRACKING_LOST; this.lostSince = now; }
        if (now - (this.lostSince ?? now) >= o.lostGraceMs) {
          this._enterReleasing(now, 'release');
          return { state: this.state, action: 'release' };
        }
        return { state: this.state, action: 'none' };
      }

      // holder present again
      this.lostSince = null;
      if (this.state === IState.TRACKING_LOST) this.state = IState.GRABBING; // recovered

      if (!holderPinching) {
        this.releaseFrames++;
        if (this.releaseFrames >= o.releaseConfirmFrames) {
          this._enterReleasing(now, 'release');
          return { state: this.state, action: 'release' };
        }
        // wait for confirmation, stay grabbed
        return { state: this.state, action: 'none' };
      }

      // holder present and pinching
      this.releaseFrames = 0;
      this.state = IState.GRABBING;
      if (otherPinching && !this.twoHand) { this.twoHand = true; action = 'beginTwoHand'; }
      else if (!otherPinching && this.twoHand) { this.twoHand = false; action = 'endTwoHand'; }
      else action = 'none';
      return { state: this.state, action };
    }

    // Releasing animation window
    if (this.state === IState.RELEASING) {
      if (now < this.releaseUntil) return { state: this.state, action: 'none' };
      // fall through to idle/hover evaluation after release window
      this._clearGrab();
    }

    // Idle / Hover / Pinch candidate
    if (hovered && candidatePresent && candidatePinching) {
      if (this.state === IState.PINCH_CANDIDATE && this.hoverKey === hoverKey) {
        this.pinchFrames++;
      } else {
        this.state = IState.PINCH_CANDIDATE;
        this.hoverKey = hoverKey;
        this.pinchFrames = 1;
      }
      if (this.pinchFrames >= o.pinchConfirmFrames) {
        // commit grab
        this.state = IState.GRABBING;
        this.holderKey = hoverKey;
        this.releaseFrames = 0;
        this.lostSince = null;
        this.twoHand = false;
        this.pinchFrames = 0;
        return { state: this.state, action: 'beginGrab' };
      }
      return { state: this.state, action: 'none' };
    }

    // not a valid pinch-candidate progression
    this.pinchFrames = 0;
    if (hovered) {
      this.state = IState.HOVERING;
      this.hoverKey = hoverKey;
    } else {
      this.state = IState.IDLE;
      this.hoverKey = null;
    }
    return { state: this.state, action: 'none' };
  }

  _enterReleasing(now) {
    this.state = IState.RELEASING;
    this.releaseUntil = now + this.o.releaseAnimMs;
    this.lostSince = null;
    this.releaseFrames = 0;
    this.pinchFrames = 0;
    this.twoHand = false;
    // holderKey kept until clearGrab so caller knows who released; caller clears after release action.
  }

  _clearGrab() {
    this.holderKey = null;
    this.hoverKey = null;
    this.pinchFrames = 0;
    this.releaseFrames = 0;
    this.lostSince = null;
    this.twoHand = false;
  }

  /** Call after the caller has executed a 'release' action. */
  acknowledgeRelease() {
    // move out of releasing immediately if timer already passed; otherwise let timer expire
    this._clearGrab();
    if (this.state === IState.RELEASING) { /* will fall through on next step */ }
  }
}
