// MediaPipe Hand Landmarker wrapper. No Three.js dependency.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
const CAM_ERR = {
  NotAllowedError: 'Camera permission denied. Allow camera access and try again.',
  NotFoundError: 'No camera found.', NotReadableError: 'Camera is in use by another application.',
  OverconstrainedError: 'Camera does not support the requested resolution.', SecurityError: 'Camera requires HTTPS or localhost.'
};
export class HandTracker {
  constructor({ video, onFrame, onStatus = () => {}, wasmPath = '/mediapipe/wasm', modelPath = '/models/hand_landmarker.task', minReliable = 0.7 }) {
    Object.assign(this, { video, onFrame, onStatus, wasmPath, modelPath, minReliable });
    this.lm = null; this.stream = null; this.running = false; this._last = -1; this._ticks = []; this.fps = 0;
  }
  async init() {
    this.onStatus('loading model');
    const head = await fetch(this.modelPath, { method: 'HEAD' }).catch(() => null);
    if (!head || !head.ok || (head.headers.get('content-type') || '').includes('html'))
      throw new Error('Model missing at ' + this.modelPath + '. Run `npm run setup`.');
    const fileset = await FilesetResolver.forVisionTasks(this.wasmPath);
    const base = d => ({ baseOptions: { modelAssetPath: this.modelPath, delegate: d }, runningMode: 'VIDEO', numHands: 2,
      minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
    try { this.lm = await HandLandmarker.createFromOptions(fileset, base('GPU')); this.delegate = 'GPU'; }
    catch { this.lm = await HandLandmarker.createFromOptions(fileset, base('CPU')); this.delegate = 'CPU'; }
  }
  async startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(CAM_ERR.SecurityError);
    this.onStatus('requesting camera');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
    } catch (e) { throw new Error(CAM_ERR[e.name] || 'Camera error: ' + e.message); }
    this.video.srcObject = this.stream; await this.video.play();
    this.stream.getVideoTracks()[0].addEventListener('ended', () => { this.stop(); this.onStatus('camera disconnected'); });
  }
  async start() { await this.init(); await this.startCamera(); this.running = true; this._schedule(); this.onStatus('running'); }
  stop() { this.running = false; this.stream?.getTracks().forEach(t => t.stop()); }
  _schedule() {
    if (this.video.requestVideoFrameCallback) this.video.requestVideoFrameCallback(this._tick);
    else requestAnimationFrame(this._tick);
  }
  _tick = () => {
    if (!this.running) return;
    this._schedule();                                   // always latest frame only: no queue, no stale frames
    const v = this.video;
    if (v.readyState < 2 || v.currentTime === this._last) return;
    this._last = v.currentTime;
    const t0 = performance.now(), r = this.lm.detectForVideo(v, t0), t1 = performance.now();
    this._ticks.push(t1); while (this._ticks.length && t1 - this._ticks[0] > 1000) this._ticks.shift(); this.fps = this._ticks.length;
    const hands = [], used = new Set();
    for (let i = 0; i < r.landmarks.length; i++) {
      const c = r.handedness[i]?.[0], score = c?.score ?? 0;
      // MediaPipe assumes a mirrored selfie image; our video is un-mirrored, so labels are swapped.
      const label = c ? (c.categoryName === 'Left' ? 'Right' : 'Left') : null;
      const reliable = !!label && score >= this.minReliable && !used.has(label);
      const key = reliable ? label : 'hand' + i; if (reliable) used.add(label);
      hands.push({ key, label, reliable, score, landmarks: r.landmarks[i], world: r.worldLandmarks?.[i] || null });
    }
    this.onFrame({ t: t1, inferMs: t1 - t0, hands });
  };
}
