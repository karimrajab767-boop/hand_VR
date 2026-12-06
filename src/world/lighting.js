import { AmbientLight, DirectionalLight, PointLight } from 'three';
export function createLighting(scene) {
  scene.add(new AmbientLight(0x223355, 0.6));
  const key = new DirectionalLight(0x88aaff, 1.1); key.position.set(3, 5, 4); scene.add(key);
  const rim = new PointLight(0xa855f7, 40, 20); rim.position.set(-4, 2, -3); scene.add(rim);
  const warm = new PointLight(0x22d3ee, 25, 20); warm.position.set(4, 0, 2); scene.add(warm);
}
