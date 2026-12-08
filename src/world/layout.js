// Phase 4.3 — shared scene layout.
//
// The hands live on a camera-facing plane at a fixed distance from the camera
// (HAND_DEPTH in camera.js). The table is placed so that plane sits comfortably
// above the tabletop: the wrist origin is roughly 0.9 units up, and the hand
// grows upward from there. Keep these numbers together so the camera, table and
// room cannot silently drift apart.

export const TABLE = {
  width: 5.0,
  depth: 3.4,
  topY: 0.0,          // tabletop surface (the cube sits on this plane)
  thickness: 0.14,
  height: 0.9,        // floor -> tabletop
  legInset: 0.34,
  legThickness: 0.18,
  apronHeight: 0.16,
  cornerRadius: 0.07,
};

export const ROOM = {
  width: 11.2,
  depth: 10.6,
  floorY: -TABLE.height,
  ceilingY: 3.0,
  backZ: -5.4,
  frontZ: 5.2,
};

export const CAMERA = {
  position: [0, 2.4, 5.0],
  target: [0, 0.55, 0],
  fov: 50,
  near: 0.1,
  far: 100,
  // extra horizontal room around the table when adapting to narrow viewports
  tableMargin: 0.55,
};

// The cube is the Phase 3 practice object. It stays on the table but is moved
// off-centre so the middle of the tabletop is clear for Phase 4.4's board.
export const CUBE = {
  x: 1.55,
  y: TABLE.topY + 0.6,
  z: 0.55,
  size: 1.2,
};
