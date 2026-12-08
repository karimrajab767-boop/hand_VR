import { DirectionalLight, HemisphereLight, PointLight } from 'three';

/**
 * Warm, soft interior light. One shadow-casting key from the open front-left,
 * a cool-neutral hemisphere for ambient fill, and a very soft bounce over the
 * table so the underside of the top and the legs do not go black.
 */
export function createLighting(scene) {
  const hemi = new HemisphereLight(0xfff1dc, 0x6a4c37, 1.05);
  scene.add(hemi);

  const key = new DirectionalLight(0xffe0b5, 2.35);
  key.position.set(-3.8, 5.6, 4.4);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -5.6;
  key.shadow.camera.right = 5.6;
  key.shadow.camera.top = 5.6;
  key.shadow.camera.bottom = -5.6;
  key.shadow.camera.near = 1.0;
  key.shadow.camera.far = 18;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);

  const fill = new DirectionalLight(0xffead2, 0.55);
  fill.position.set(4.5, 3.0, 3.2);
  scene.add(fill);

  const bounce = new PointLight(0xffc58f, 4.5, 7, 2);
  bounce.position.set(0, 1.15, 1.4);
  scene.add(bounce);

  return { hemi, key, fill, bounce };
}
