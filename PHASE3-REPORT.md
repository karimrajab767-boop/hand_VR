# Phase 3 Report — Natural Interaction & Real-World Validation

## 1. Initial audit (before changes)

### Inspected
- `src/core/app.js` — render/tracking loop, wires tracker -> mapper -> interaction -> render.
- `src/interaction/interactionManager.js` — pinch-to-grab/drag/scale/rotate logic (pre-Phase-3).
- `src/interaction/grabController.js` — camera-facing plane drag with offset.
- `src/interaction/transformController.js` — two-hand scale/rotation.
- `src/interaction/raycastController.js` — NDC raycast against cube proxy.
- `src/vision/gestureRecognizer.js` — pinch/open/fist/pointing with hysteresis.
- `src/vision/trackManager.js` — spatial identity, loss/recovery, fade, label voting.
- `src/world/coordinateMapper.js` — shared landmark->plane mapping + NDC.
- `src/world/virtualHands.js` / `scene.js` / `camera.js` / `ui/*` / tests.

### Data flow (traced)
1. `HandTracker` (MediaPipe Tasks Vision) emits `onFrame({hands, t, inferMs})` at tracking rate.
2. `App.onTrack` runs `TrackManager.update()` for identity/loss/recovery.
3. For each detected track: `HandSmoother.smooth()` -> `GestureRecognizer.update()` -> `CoordinateMapper.mapHand()` -> NDC computed for pinch midpoint and index tip via same mapper.
4. Live tracks (visible, not fading) are passed to `InteractionManager.update(liveHands, now)`.
5. `InteractionManager` raycasts mapped NDCs against cube proxy, runs interaction state machine, applies grab drag / two-hand transform on the existing camera-facing plane.
6. `App.loop` renders virtual hands + world, applies visual feedback from interaction result.

### Existing interaction features (pre-Phase-3)
- Pinch-start grab when ray hit cube.
- Drag on camera-facing plane with offset.
- Two-hand scale + roll (Z rotation) when second hand pinches.
- Basic lost-hand debounce (150ms) before release.
- Hover/grabbed/scaling state label in HUD.

### Missing / risky (audit findings)
- **No explicit interaction state machine**: transitions were implicit; hard to reason/test.
- **No pinch confirmation/hysteresis at interaction layer**: any noisy pinch-start could grab.
- **No release confirmation**: momentary pinch drop could release.
- **Tracking-loss handling was coupled to map presence only**; no explicit TRACKING_LOST state.
- **Grab could fail to re-anchor cleanly after two-hand->one-hand transition** (re-begin existed but state was implicit).
- **No visual feedback for hover/candidate/release/tracking-lost/two-hand** beyond glow intensity.
- **No deterministic interaction tests**.
- **Transform had a degenerate-distance guard that also blocked valid min-scale clamp** (found by new test).
- **Interaction used `performance`/timing assumptions indirectly**; needed injectable time for tests.
- **No explicit "never leave grabbed indefinitely" guard beyond lost debounce**.

### Dependencies / assumptions
- Interaction depends on Phase 2 track IDs being stable (`key === tr.id`).
- NDC must come from `CoordinateMapper` (same as hand rendering) to keep visual/interaction alignment.
- Live interaction hands must exclude fading tracks (`TrackManager.state() !== 'fading'`).
- Single RGB webcam: no metric depth. Interaction stays on camera-facing plane (`GrabController` uses plane through object).
- Grab/transform mutate the same cube group (`world.cube`).

## 2. Interaction architecture (Phase 3)

### New/updated modules
- `src/interaction/interactionStateMachine.js` (**new**) — deterministic pure state machine.
- `src/interaction/interactionManager.js` (**refactored**) — orchestrates raycast + state machine + grab/transform.
- `src/interaction/grabController.js` (**refined**) — plane drag with preserved offset, no-jump, safe missing-ray handling.
- `src/interaction/transformController.js` (**refined**) — explicit baseline, min/max scale clamp, degenerate-distance guard.
- `src/interaction/raycastController.js` — kept (Three raycaster) but manager accepts injected raycast for tests.
- `src/world/scene.js` — visual feedback states (hover/candidate/grab/two-hand/release pulse/tracking-lost ring).
- `src/core/app.js` — passes interaction result to scene feedback; debug panel includes interaction state.
- `src/ui/debugPanel.js` — shows interaction/grab/two-hand.
- `tests/phase3.mjs` (**new**) — deterministic synthetic interaction tests.

### State machine
States:
- `IDLE` — no hover/grab.
- `HOVERING` — hand over target, not pinching.
- `PINCH_CANDIDATE` — hover + pinch seen, waiting confirmation.
- `GRABBING` — object held by one hand.
- `RELEASING` — release action emitted; short visual pulse window.
- `TRACKING_LOST` — holder disappeared while grabbed; waiting grace period.

Actions emitted:
- `beginGrab` — start grab (raycast plane hit required).
- `release` — release grab/transform.
- `beginTwoHand` — start two-hand transform (baseline captured).
- `endTwoHand` — end transform and re-anchor single-hand grab.

Transition rules (summary):
- IDLE/HOVERING + hovered + pinching -> PINCH_CANDIDATE (confirm frames).
- PINCH_CANDIDATE + pinch confirmed -> GRABBING (`beginGrab`).
- PINCH_CANDIDATE + pinch lost -> HOVERING/IDLE.
- GRABBING + holder pinching + other hand pinches -> beginTwoHand.
- GRABBING + twoHand active + other hand stops pinching -> endTwoHand + re-anchor grab.
- GRABBING + holder present but not pinching for N frames -> RELEASING (`release`).
- GRABBING + holder missing -> TRACKING_LOST (start grace timer).
- TRACKING_LOST + holder returns pinching before grace -> GRABBING (recover, no release).
- TRACKING_LOST + grace exceeded -> RELEASING (`release`).
- RELEASING + release animation elapsed -> IDLE/HOVERING.

Safety properties:
- No duplicate grab: `beginGrab` only on candidate confirmation; while GRABBING action is none/beginTwoHand/endTwoHand.
- No rapid flicker: pinch confirm frames + release confirm frames + lost grace.
- No infinite grab: tracking loss grace forces release; missing holder cannot keep dragging.
- Deterministic: pure `step(input)` with injected `now`.

## 3. Pinch-to-grab / drag details
- Uses existing `GestureRecognizer` pinch (hysteresis) + interaction-layer pinch confirmation.
- Uses shared `CoordinateMapper` NDC (`pinchNdc`/`indexNdc`), same as virtual hand rendering.
- Hover uses forgiving cube proxy (existing).
- Grab begins only when ray intersects camera-facing plane through object.
- **Offset preserved**: `offset = obj.position - hitPoint` at begin; drag target is `hitPoint + offset`.
- **No jump**: begin does not snap object except preserving offset; drag uses lerp (`follow=0.35`) for smooth movement.
- **Missing ray/plane hit during drag**: keeps last good hit (no jump to origin).
- **Release**: on confirmed pinch release or tracking-loss timeout; transform also ended.

## 4. Two-hand manipulation
- Kept existing concept (distance ratio scale + screen-space angle roll) but made baseline explicit.
- `begin()` captures `d0/a0/s0/r0`; first update with same positions produces no jump.
- Scale clamped to `[0.3, 3]`.
- Degenerate-distance guard avoids NaN/divide-by-near-zero but still allows min-scale clamp.
- When second hand leaves: transform ends and single-hand grab is re-anchored from holder NDC.
- Uses Phase 2 track IDs/keys; no second identity system.

## 5. Visual feedback
- Hover: brighter halo/glow.
- Pinch candidate: stronger cyan highlight.
- Grab: active cyan/teal highlight.
- Two-hand manipulation: distinct purple highlight.
- Release: short pulse.
- Tracking lost: dimmed object + amber pulsing ring on floor (subtle, no heavy HUD).

## 6. Edge cases handled
- One/both hands disappear: tracked by Phase 2; interaction releases after grace.
- Hand returns during grace: grab recovers (no release).
- Fading tracks excluded from interaction (`state !== 'fading'`).
- Pinch jitter/double-trigger: recognizer hysteresis + state-machine confirm frames.
- Second hand joins/leaves during grab: begin/end transform actions.
- Ray/plane miss during drag: last good hit retained.
- Window resize: camera aspect updated; mapper viewport updated by existing App logic.
- Low FPS: existing perf reduction remains.
- Stale landmarks: 
