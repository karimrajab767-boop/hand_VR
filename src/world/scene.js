import * as THREE from 'three';
import { createLighting } from './lighting.js';
import { createRoom } from './room.js';
import { createTable } from './table.js';
import { fitCamera } from './camera.js';
import { CUBE } from './layout.js';
import { createChessboard } from './chessboard.js';
import { createChessPieces } from './chessPieces.js';

export function createWorld(canvas, camera) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x241b14);   // only visible through the open wall behind the camera
  createLighting(scene);
  createRoom(scene);
  createTable(scene, renderer);

  // Phase 4.4: chessboard + pieces occupy the tabletop centre.
  const chessboard = createChessboard(scene);
  const chess = createChessPieces(scene);

  // Cube: invisible larger proxy (forgiving hit target) + visible mesh + edges + halo.
  // It is the Phase 3 practice object, kept on the table but off-centre so the middle
  // of the tabletop stays clear for Phase 4.4.
  const cube = new THREE.Group();
  cube.position.set(CUBE.x, CUBE.y, CUBE.z);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3a281a, emissive: 0xffa95c, emissiveIntensity: 0.22, metalness: 0.18, roughness: 0.48 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(CUBE.size, CUBE.size, CUBE.size), bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xffd9a8, transparent: true, opacity: 0.42 });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry), edgeMat);
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, opacity: 0.06, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const halo = new THREE.Mesh(new THREE.BoxGeometry(CUBE.size * 1.28, CUBE.size * 1.28, CUBE.size * 1.28), haloMat);
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(CUBE.size * 1.42, CUBE.size * 1.42, CUBE.size * 1.42), new THREE.MeshBasicMaterial({ visible: false }));
  const glow = new THREE.PointLight(0xffb066, 3.0, 4.5, 2);
  cube.add(body, edges, halo, proxy, glow);
  scene.add(cube);

  // Small status ring shown during tracking loss, lying on the table around the cube.
  const ringGeo = new THREE.RingGeometry(0.74, 0.80, 48);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb86b, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(CUBE.x, 0.008, CUBE.z);
  scene.add(ring);

  const feedback = { mode: 'idle', pulse: 0, lost: 0 };
  let _t = 0;

  function setFeedback({ hover = false, candidate = false, grabbed = false, twoHand = false, trackingLost = false, releasedPulse = false } = {}) {
    if (trackingLost) feedback.mode = 'lost';
    else if (twoHand) feedback.mode = 'twoHand';
    else if (grabbed) feedback.mode = 'grabbed';
    else if (candidate) feedback.mode = 'candidate';
    else if (hover) feedback.mode = 'hover';
    else feedback.mode = 'idle';
    if (releasedPulse) feedback.pulse = 1;
    feedback.lost = trackingLost ? 1 : 0;
  }

  addEventListener('resize', () => {
    fitCamera(camera, innerWidth / innerHeight);
    renderer.setSize(innerWidth, innerHeight);
  });

  return {
    renderer, scene, cube, body, proxy, glow, chessboard, chess, setFeedback,
    update(dt, held) {
      _t += dt;
      if (!held) cube.rotation.y += dt * 0.35;

      // Visual feedback (warm amber instead of the old cyan sci-fi palette).
      feedback.pulse = Math.max(0, feedback.pulse - dt * 2.2);
      const pulse = feedback.pulse;
      const m = feedback.mode;
      let glowI = 3.0, emit = 0.22, haloO = 0.06, edgeO = 0.42;
      let bodyColor = 0x3a281a, emissive = 0xffa95c, edgeColor = 0xffd9a8, haloScale = 1.0;

      if (m === 'hover') { glowI = 4.6; emit = 0.40; haloO = 0.10; haloScale = 1.03; bodyColor = 0x432e1d; emissive = 0xffc17a; edgeColor = 0xffe6c4; }
      else if (m === 'candidate') { glowI = 6.4; emit = 0.55; haloO = 0.13; haloScale = 1.06; bodyColor = 0x4b331f; emissive = 0xffd29a; edgeColor = 0xfff0d8; }
      else if (m === 'grabbed') { glowI = 8.5; emit = 0.72; haloO = 0.17; haloScale = 1.08; bodyColor = 0x543a22; emissive = 0xffdcaa; edgeColor = 0xfff4e3; }
      else if (m === 'twoHand') { glowI = 10.0; emit = 0.82; haloO = 0.20; haloScale = 1.12; bodyColor = 0x5a3c23; emissive = 0xffe4b8; edgeColor = 0xfff7ea; }
      else if (m === 'lost') { glowI = 1.8; emit = 0.16; haloO = 0.03; edgeO = 0.20; bodyColor = 0x2c2017; emissive = 0xff8f6a; edgeColor = 0xffc7a8; }

      if (pulse > 0) { glowI += pulse * 6; emit += pulse * 0.6; haloO += pulse * 0.09; haloScale += pulse * 0.05; }

      glow.intensity = glowI;
      body.material.emissiveIntensity = emit;
      body.material.color.setHex(bodyColor);
      body.material.emissive.setHex(emissive);
      halo.material.opacity = haloO;
      halo.material.color.setHex(emissive);
      halo.scale.setScalar(haloScale);
      edgeMat.opacity = edgeO;
      edgeMat.color.setHex(edgeColor);

      ringMat.opacity = m === 'lost' ? (0.32 + Math.sin(_t * 6) * 0.10) : 0;
      ring.position.x = cube.position.x;
      ring.position.z = cube.position.z;
      ring.scale.setScalar(1 + (m === 'lost' ? Math.sin(_t * 3) * 0.02 : 0));
    },
    setPerfReduced() {
      renderer.setPixelRatio(1);
      renderer.setSize(innerWidth, innerHeight);
    },
    render() { renderer.render(scene, camera); }
  };
}
