import * as THREE from 'three';
import { TABLE } from './layout.js';
import { createTableMaterials } from './wood.js';

function roundedRectShape(hw, hd, r) {
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hd);
  s.lineTo(hw - r, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r);
  s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r);
  s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s;
}

/**
 * One warm wooden table, centred at the origin. The top uses a bevelled extrude so
 * the edge catches a soft highlight; the bevel is small enough to stay clean.
 */
export function createTable(scene, renderer) {
  const mats = createTableMaterials(renderer);
  const group = new THREE.Group();
  group.name = 'table';

  const bevel = 0.018;
  const shape = roundedRectShape(TABLE.width / 2, TABLE.depth / 2, TABLE.cornerRadius);
  const topGeo = new THREE.ExtrudeGeometry(shape, {
    depth: TABLE.thickness - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: 0.024,
    bevelSegments: 3,
    curveSegments: 8,
  });
  topGeo.rotateX(-Math.PI / 2);
  topGeo.computeBoundingBox();
  topGeo.translate(0, TABLE.topY - topGeo.boundingBox.max.y, 0);

  const top = new THREE.Mesh(topGeo, [mats.top, mats.edge]);
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  // Aprons sit just under the top and tie the legs together.
  const apronY = TABLE.topY - TABLE.thickness - TABLE.apronHeight / 2 + 0.004;
  const apronT = 0.075;
  const apronInset = 0.20;
  const longLen = TABLE.width - apronInset * 2;
  const shortLen = TABLE.depth - apronInset * 2;

  for (const side of [-1, 1]) {
    const front = new THREE.Mesh(new THREE.BoxGeometry(longLen, TABLE.apronHeight, apronT), mats.apron);
    front.position.set(0, apronY, side * (TABLE.depth / 2 - apronInset - apronT / 2));
    front.castShadow = true; front.receiveShadow = true;
    group.add(front);

    const end = new THREE.Mesh(new THREE.BoxGeometry(apronT, TABLE.apronHeight, shortLen), mats.apron);
    end.position.set(side * (TABLE.width / 2 - apronInset - apronT / 2), apronY, 0);
    end.castShadow = true; end.receiveShadow = true;
    group.add(end);
  }

  // Square tapered legs. Four radial segments + a 45 degree twist gives a clean
  // square section without a separate custom geometry.
  const legH = TABLE.height - TABLE.thickness; // top underside -> floor
  const legTopY = TABLE.topY - TABLE.thickness;
  const legGeo = new THREE.CylinderGeometry(0.125, 0.088, legH, 4, 1);
  legGeo.rotateY(Math.PI / 4);
  const legX = TABLE.width / 2 - TABLE.legInset;
  const legZ = TABLE.depth / 2 - 0.32;

  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, mats.leg);
    leg.position.set(sx * legX, legTopY - legH / 2, sz * legZ);
    leg.castShadow = true; leg.receiveShadow = true;
    group.add(leg);
  }

  scene.add(group);
  return { group, top, mats, dimensions: { ...TABLE } };
}
