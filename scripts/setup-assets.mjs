// Copies the pinned MediaPipe WASM runtime from node_modules and downloads the
// version-pinned hand_landmarker model ONCE into /public so runtime is fully local.
import { existsSync, mkdirSync, cpSync, writeFileSync } from 'node:fs';
const wasmSrc = 'node_modules/@mediapipe/tasks-vision/wasm';
const wasmDst = 'public/mediapipe/wasm';
const modelDst = 'public/models/hand_landmarker.task';
// Pinned: model bundle version "1" (float16)
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
if (!existsSync(wasmSrc)) { console.error('Run `npm install` first.'); process.exit(1); }
if (!existsSync(wasmDst)) { mkdirSync(wasmDst, { recursive: true }); cpSync(wasmSrc, wasmDst, { recursive: true }); console.log('Copied WASM runtime.'); }
if (!existsSync(modelDst)) {
  mkdirSync('public/models', { recursive: true });
  console.log('Downloading model (one time)...');
  const r = await fetch(MODEL_URL);
  if (!r.ok) { console.error('Model download failed: HTTP ' + r.status + '\nDownload ' + MODEL_URL + ' manually to ' + modelDst); process.exit(1); }
  writeFileSync(modelDst, Buffer.from(await r.arrayBuffer()));
  console.log('Model saved.');
}
