import * as THREE from 'three';

// Deterministic PRNG so the procedural wood is identical on every load.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Warm oak grain drawn into a canvas. No downloaded textures: the pattern is a few
 * hundred wavy grain lines plus a light speckle, which is enough at the distance the
 * table is viewed from.
 */
export function createWoodTexture(renderer, {
  seed = 7,
  size = 512,
  base = '#9c6a41',
  shade = '#6b4024',
  highlight = '#c9945f',
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(seed);

  // Broad plank tone: slightly lighter through the middle, darker at the edges.
  const tone = ctx.createLinearGradient(0, 0, 0, size);
  tone.addColorStop(0.00, shade);
  tone.addColorStop(0.18, base);
  tone.addColorStop(0.52, highlight);
  tone.addColorStop(0.82, base);
  tone.addColorStop(1.00, shade);
  ctx.fillStyle = tone;
  ctx.fillRect(0, 0, size, size);

  const grainLine = (color, alpha, width, amp, wave, phase) => {
    ctx.beginPath();
    for (let x = -4; x <= size + 4; x += 4) {
      const y = phase
        + Math.sin((x / size) * Math.PI * 2 * wave + phase * 0.11) * amp
        + Math.sin((x / size) * Math.PI * 2 * (wave * 2.7) + phase * 0.23) * amp * 0.35;
      if (x < 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  // Long grain: mostly dark pores with a few light fibres between them.
  const lines = Math.round(size * 0.42);
  for (let i = 0; i < lines; i++) {
    const phase = rand() * size;
    const dark = rand() < 0.62;
    grainLine(
      dark ? shade : highlight,
      dark ? 0.035 + rand() * 0.075 : 0.025 + rand() * 0.055,
      0.55 + rand() * 1.45,
      2 + rand() * 8,
      0.55 + rand() * 1.5,
      phase,
    );
  }

  // A couple of quiet knots, kept subtle so the surface still reads as a table.
  for (let k = 0; k < 2; k++) {
    const cx = size * (0.18 + rand() * 0.64);
    const cy = size * (0.18 + rand() * 0.64);
    const rx = 9 + rand() * 10;
    const ry = 3.5 + rand() * 4;
    for (let ring = 0; ring < 5; ring++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx + ring * 5, ry + ring * 2.2, 0.08, 0, Math.PI * 2);
      ctx.strokeStyle = shade;
      ctx.globalAlpha = 0.11 - ring * 0.015;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Fine speckle to break up flat-shaded highlights.
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rand() < 0.5 ? shade : highlight;
    ctx.globalAlpha = 0.015 + rand() * 0.025;
    ctx.fillRect(rand() * size, rand() * size, 1, 1);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 1);
  return tex;
}

/** Shared table materials. The top and legs reuse one grain image at different scales. */
export function createTableMaterials(renderer) {
  const topTex = createWoodTexture(renderer, { seed: 11 });
  // ExtrudeGeometry UVs are in table units, so a sub-1 repeat keeps the grain from
  // looking like a tiny tiled photograph on a 5 x 3.4 surface.
  topTex.repeat.set(0.42, 0.42);

  const legTex = createWoodTexture(renderer, { seed: 19, base: '#8b5c36', highlight: '#b57c49' });
  legTex.repeat.set(1.2, 2.4);

  return {
    top: new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.52, metalness: 0.02 }),
    edge: new THREE.MeshStandardMaterial({ color: 0x6a4126, roughness: 0.62, metalness: 0.02 }),
    leg: new THREE.MeshStandardMaterial({ map: legTex, roughness: 0.58, metalness: 0.02 }),
    apron: new THREE.MeshStandardMaterial({ color: 0x74482a, roughness: 0.62, metalness: 0.02 }),
  };
}
