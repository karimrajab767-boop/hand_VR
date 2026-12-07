# Phase 4.2 Report — Virtual Human Hands (refinement)

Status at stop point: **implementation stopped on request; changes are uncommitted.**
The last geometry tweak (a stronger finger-root flare) is covered by automated tests but its
new screenshots were not visually reviewed before the stop request.

---

## 1. Scope and constraints

Continued the existing Phase 4.2 procedural hand from commit `16fdfd7` (`main`) in a fresh
clone at `D:\agent\hand_VR_phase42`. Nothing was reset, cleaned, or pushed.

Preserved and not rewritten:
- MediaPipe detection, 21 landmarks, identity tracking, smoothing.
- Gesture recognition (pinch / open / fist / point), cube hover/grab/drag/release.
- Two-hand scale/roll and the interaction state machine (Phase 3).
- The tracking → mapper → render pipeline (`src/core/app.js`, `src/world/coordinateMapper.js`).

Built on the existing 16-bone skinned hand (1 palm + 3 bones × 5 digits), shared geometry,
shared material per rig, GPU skinning, no new dependencies, no downloaded models, no new
renderer. Phase 4.3 (room/table), 4.4 (chessboard) and 4.5 (engine) were not started.

---

## 2. What was audited before editing

| Area | Finding |
|---|---|
| `src/world/handModel.js` | Palm built from 14 lofted sections; five finger tubes with per-ring weights; rig solved from landmarks; `scaleY` clamped at 0.35–2.4. |
| Palm silhouette | Flat, plate-like; wrist almost as wide as the palm; weak thenar/hypothenar. |
| Finger/palm junction | Tubes visibly punched through the palm plate; no knuckle mass. |
| Fingers | Near-cylindrical; little taper; flat tip cap. |
| Fist | Fingers barely curled in the reviewed harness (grown from a pose-harness defect, see §5). |
| Frames | Bone frame derived from the palm normal, which is degenerate when a phalanx points at the normal (a curled fist) → 90° frame snap. |
| Material | Smooth/plastic, no roughness variation, flat colour. |
| Tests | No hand-geometry/anatomy regression tests. |

Baseline images: `docs/phase4-2/before/` (16 views + app start + 4-pose baseline).
Baseline cost: ~1,022 vertices, 2,020 triangles, update ~0.034 ms, render ~0.19 ms.

---

## 3. Implementation

### 3.1 Palm (`addPalm`, `PALM_SECTIONS`)
- Reshaped sections: real wrist taper (wrist ≈ ⅓ palm width), broader palm body, arched
  knuckle line, deeper palmar cup, asymmetric thickness (palm side ≠ dorsal side).
- Added thenar eminence (two lobes), hypothenar eminence, distal palmar pad under the
  knuckles, and soft distal/wrist flexion creases — all as offsets on the palm rings, so
  the palm stays one clean lofted surface.
- Rounded wrist and knuckle end caps.

### 3.2 Knuckle mass (`addBlob`, `addKnuckles`)
- New palm-weighted ellipsoid domes over the four finger MCPs (wider than the finger) and a
  broader thenar mass at the thumb CMC. They sit under/around the tube roots, so a finger
  emerges from a dome instead of a flat plate. Because they are palm-weighted they do not
  smear when the finger bends.

### 3.3 Fingers (`addFinger`)
- Retuned radii with stronger, monotonic taper from MCP to tip.
- MCP flare + dorsal-only joint swelling (knuckles on the back, not the palm side).
- Fuller fingertip: three extra rings plus a rounded cap (pad extends past the tip
  landmark).
- Root flare: the buried base widens into a cone that meets the palm at a shallow angle
  (last tweak; `1 + 0.45·(1−smooth(s/MCP))`).
- **Cap winding fix:** the tip and base fan triangles were wound inward. From directly above
  the fingertips this rendered as black holes / hollow tubes. Winding was reversed; the
  vision review of the re-render reports **0 hollow tips**.

### 3.4 Bone frames / articulation (`HAND_BONES`, `solveBoneLocals`)
- Replaced the palm-normal-derived frame with one **constant lateral axis per digit**
  (`DIGIT_LATERAL`), taken from that digit's rest direction in the palm plane and shared by
  all three phalanges.
- Result: the elliptical cross-section cannot twist or flip when a phalanx points at the
  palm normal (full fist), and the frame is a pure swing from rest for in-plane flexion.
- Bone length is still normalised by palm scale and clamped to 0.35–2.4; no tracking
  change.
- No change to landmark→palm mapping other than the frame maths.

### 3.5 Material (`virtualHands.js`)
- Skin tone `0xefc0a1`, roughness `0.72`, emissive `0x4a2418` at intensity `0.30`,
  `FrontSide`. Kept per-rig fade/transparent behaviour and shared geometry.

### 3.6 Tooling / tests
- `tests/preview/poseMath.mjs` (**new**): canonical synthetic poses and length-preserving
  two-bone IK for the thumb; fixes the old harness artefact where hand-placed thumb points
  exceeded the bone clamp (this, not the model, caused the "broken fist/pinch" reviews).
- `tests/preview/hand-gallery.html` (**new**): multi-pose WebGL gallery with orbit views and
  `__stats` / `__bench` / `__probe` diagnostics.
- `tests/phase42hand.mjs` (**new**, 15 synthetic tests): palm taper/thenar/knuckle/cup, finger
  taper and tip pulp, preserved canonical joints, frame stability under roll and full curl,
  outlier clamp, palm-frame stability through a fist, per-step rotation smoothness for
  flexion and thumb opposition, pinch contact, deterministic/cheap build.
- `tests/dev-*.mjs` are temporary diagnostics; they are not part of `npm test` and can be
  deleted before commit.

---

## 4. Measured results (same gallery, same camera)

| Metric | Before | After |
|---|---|---|
| Vertices (hand) | 1,022 | 2,050 |
| Triangles (hand) | 2,020 | 3,936 |
| Draw calls (hand) | 1 | 1 skinned mesh |
| Geometry update | ~0.034 ms | ~0.029–0.057 ms |
| Render | ~0.19 ms | ~0.085–0.185 ms |
| Build | 26 modules, 649.92 kB (174.94 kB gzip) | 26 modules, 652.45 kB (176.01 kB gzip) |

The gallery additionally draws its grid helper (reported as a second call); the hand itself
is still one skinned mesh, one material, one draw call per hand. No per-frame geometry work
was added.

---

## 5. Validation

### 5.1 Automated (synthetic, no webcam)

`npm test` → **PASS**, all suites:
- Phase 2: 27
- Phase 2 hands: 13
- Phase 3: 21
- Phase 4.2 hands (new): 15
- Phase 1: PASS (unchanged suite)

`npm run build` → **PASS** (only the pre-existing >500 kB chunk warning).
`node tests/dev-pose-check.mjs` → 0 segment-length violations, 0 clamped bones,
pinch tip gap 0.021 canonical units, fist thumb across the fingers.

### 5.2 Browser / gallery (no real webcam)

- Renders in the gallery with **no console warnings/errors** and **no failed requests**.
- 16 final views captured under `docs/phase4-2/after/` (`a3-*`, `a4-*`), plus magnified
  crops in `docs/phase4-2/after/crops/`.
- Independent vision-model reviews (3 overview passes + 1 crop pass) were used only as
  visual evidence, because the primary model cannot view images.

### 5.3 Real webcam

- **PASS (earlier build):** camera `Integrated Webcam (0bda:58f6)` opened at 640×480, the
  start-camera flow worked, tracking updated, two hands were detected at 99% confidence, no
  console or network errors.
- **NOT TESTED (final build):** the app was not re-run on the webcam after the frame and
  cap fixes.
- **NOT TESTED:** a controlled pose sweep (hold open → fist → pinch → spread) with the real
  camera. Nobody was directed through those poses, so no real-webcam pose-quality claim is
  made.

### 5.4 Status summary

| Area | Status | Evidence |
|---|---|---|
| Tracking / interaction preserved | **PASS** | Phase 1–3 suites still pass; no state-machine edits |
| Palm anatomy (taper, cup, thenar/hypothenar, knuckles) | **PARTIAL** | Measured in tests; vision review still reads the palm as a rounded block and the hypothenar as weak |
| Fingertip closure | **PASS** | Winding fix; crop review: 0 hollow tips |
| Finger taper / rounded tips | **PASS** | Tests + reviews agree |
| Finger-root blend | **PARTIAL** | Root flare and knuckle domes added, but reviews still see a crease/ledge at the palmar base |
| Fist articulation | **PARTIAL** | Fingers curl and thumb crosses correctly, no clipping; still reads stiff/bundled |
| Pinch contact | **PASS** | 3D tip gap 0.014–0.021; crop review confirms contact, no gap |
| Frame stability (roll, curl, outliers) | **PASS** | New tests: no flip, smooth per-step rotation, clamps hold |
| Material | **PARTIAL** | Plausible skin tone; reviews still call it waxy/plastic |
| Performance | **PASS** | ~2× vertices, still 3.9k tris, ≤0.06 ms update |
| Build / tests | **PASS** | See 5.1 |
| Real-webcam pose quality | **NOT TESTED** | Only camera/tracking smoke test on an earlier build |

---

## 6. Remaining defects (ranked, honest)

1. **Finger-root seam / ledge (geometry).** The strongest remaining defect. Tubes still meet
   the palm with a visible crease, especially at the index and pinky on the palmar side.
   A true union/fillet mesh is the clean fix; the current root flare reduces but does not
   remove it.
2. **Palm reads as a soft block (geometry).** Hypothenar is weak and the wrist ends in a
   rounded nub; a stronger hypothenar and a slightly longer wrist would help.
3. **Fist looks stiff/bundled (pose + geometry).** The synthetic fist angles make fingers
   parallel; the real gesture recognizer drives smaller angles. Not a clipping bug.
4. **Waxy material (material).** Uniform roughness and a strong emissive make the surface
   read plastic; a subtle roughness/normal variation would help, but the project has no
   textures and Phase 4.2 is meant to stay dependency-free.
5. **Dark wrist patch (lighting, not geometry).** The downward-facing wrist cap is simply
   unlit; its normals are correct. Not a hole or inverted face.

Notes on vision-review reliability: one overview pass claimed the pinch had no contact; the
numeric solve (tip gap 0.014 world units) and a dedicated side/front crop review both show
contact. That overview finding is considered a misread. The same pass confused a
foreshortened thumb with a "stub".

---

## 7. Files

Changed:
- `src/world/handModel.js` — palm, knuckle blobs, fingers, cap winding, per-digit frames.
- `src/world/virtualHands.js` — material retune.
- `tests/run.mjs` — adds the Phase 4.2 suite.

Added:
- `tests/phase42hand.mjs`
- `tests/preview/poseMath.mjs`
- `tests/preview/hand-gallery.html`
- `docs/phase4-2/before/`, `docs/phase4-2/mid1/`, `docs/phase4-2/after/`
- temporary `tests/dev-*.mjs` diagnostics

Nothing is committed. Only `16fdfd7` exists on `main` besides the initial commit.

---

## 8. Reproduce

```powershell
cd D:\agent\hand_VR_phase42
npm.cmd test
npm.cmd run build
npm.cmd run dev
# gallery:
# http://localhost:5173/tests/preview/hand-gallery.html?poses=open,relaxed,fist,pinch&dist=4.7
# single pose / orbit:
# http://localhost:5173/tests/preview/hand-gallery.html?poses=pinch&dist=2.2&view=right
```

---

## 9. Phase boundary

Phase 4.2 only. No room, table, chessboard, or engine work was started. No tracking,
gesture, interaction, or coordinate-mapping behaviour was rewritten.
