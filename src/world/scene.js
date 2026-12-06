import * as THREE from 'three';
import { createLighting } from './lighting.js';

export function createWorld(canvas, camera) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05070d); scene.fog = new THREE.FogExp2(0x05070d, 0.045);
  createLighting(scene);
  const grid = new THREE.GridHelper(30, 60, 0x2a6a8a, 0x12263a); grid.position.y = -1.6; scene.add(grid);

  // Cube: invisible larger proxy (forgiving hit target) + visible mesh + edges + halo
  const cube = new THREE.Group(); cube.position.set(0, 0.6, 0);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0b1a2b, emissive: 0x22d3ee, emissiveIntensity: 0.6, metalness: 0.7, roughness: 0.25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), bodyMat);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.85 });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry), edgeMat);
  const haloMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.08, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const halo = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), haloMat);
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), new THREE.MeshBasicMaterial({ visible: false }));
  const glow = new THREE.PointLight(0x22d3ee, 8, 6);
  cube.add(body, edges, halo, proxy, glow); scene.add(cube);

  // Small status ring shown during tracking loss (subtle, no heavy HUD).
  const ringGeo = new THREE.RingGeometry(0.85, 0.92, 48);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb86b, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -1.55;
  scene.add(ring);

  // Particles
  const N = 400, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - .5) * 16; pos[i * 3 + 1] = Math.random() * 7 - 1.5; pos[i * 3 + 2] = (Math.random() - .5) * 14 - 2; }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const particles = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x7dd3fc, size: 0.04, transparent: true, opacity: 0.7, depthWrite: false }));
  scene.add(particles);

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

  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  return {
    renderer, scene, cube, body, proxy, glow, particles, setFeedback,
    update(dt, held) {
      _t += dt;
      if (!held) cube.rotation.y += dt * 0.4;
      const a = particles.geometry.attributes.position.array;
      if (particles.visible) { for (let i = 1; i < a.length; i += 3) { a[i] += dt * 0.08; if (a[i] > 5.5) a[i] = -1.5; } particles.geometry.attributes.position.needsUpdate = true; }

      // Visual feedback
      feedback.pulse = Math.max(0, feedback.pulse - dt * 2.2);
      const pulse = feedback.pulse;
      const m = feedback.mode;
      let glowI = 8, emit = 0.6, haloO = 0.08, edgeO = 0.85;
      let bodyColor = 0x0b1a2b, emissive = 0x22d3ee, edgeColor = 0x9ff3ff, haloScale = 1.0;

      if (m === 'hover') { glowI = 12; emit = 0.9; haloO = 0.14; haloScale = 1.03; }
      else if (m === 'candidate') { glowI = 16; emit = 1.2; haloO = 0.2; haloScale = 1.06; bodyColor = 0x0e2238; emissive = 0x7dd3fc; edgeColor = 0xd6fbff; }
      else if (m === 'grabbed') { glowI = 22; emit = 1.6; haloO = 0.28; haloScale = 1.08; bodyColor = 0x10263f; emissive = 0x67e8f9; }
      else if (m === 'twoHand') { glowI = 26; emit = 1.9; haloO = 0.32; haloScale = 1.12; bodyColor = 0x1a1f3a; emissive = 0xc084fc; edgeColor = 0xe9d5ff; }
      else if (m === 'lost') { glowI = 6; emit = 0.35; haloO = 0.06; edgeO = 0.35; bodyColor = 0x1a1a1a; emissive = 0xffb86b; edgeColor = 0xffd29a; }

      // Release pulse overlay (brief confirmation)
      if (pulse > 0) { glowI += pulse * 10; emit += pulse * 0.8; haloO += pulse * 0.12; haloScale += pulse * 0.06; }

      glow.intensity = glowI;
      body.material.emissiveIntensity = emit;
      body.material.color.setHex(bodyColor);
      body.material.emissive.setHex(emissive);
      halo.material.opacity = haloO;
      halo.material.color.setHex(emissive);
      halo.scale.setScalar(haloScale);
      edgeMat.opacity = edgeO;
      edgeMat.color.setHex(edgeColor);

      // Tracking-lost ring
      ringMat.opacity = m === 'lost' ? (0.35 + Math.sin(_t * 6) * 0.1) : 0;
      ring.position.x = cube.position.x;
      ring.position.z = cube.position.z;
      ring.scale.setScalar(1 + (m === 'lost' ? Math.sin(_t * 3) * 0.02 : 0));
    },
    setPerfReduced() { renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); particles.visible = false; scene.fog = null; },
    render() { renderer.render(scene, camera); }
  };
}
