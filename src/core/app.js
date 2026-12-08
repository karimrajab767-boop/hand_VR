import { createState } from './state.js';
import { Hud } from '../ui/hud.js';
import { DebugPanel } from '../ui/debugPanel.js';
import { HandTracker } from '../vision/handTracker.js';
import { HandSmoother } from '../vision/handSmoothing.js';
import { GestureRecognizer } from '../vision/gestureRecognizer.js';
import { TrackManager } from '../vision/trackManager.js';
import { Calibration } from '../vision/calibration.js';
import { CoordinateMapper } from '../world/coordinateMapper.js';
import { createCamera, planeHalfHeight } from '../world/camera.js';
import { createWorld } from '../world/scene.js';
import { VirtualHands } from '../world/virtualHands.js';
import { InteractionManager } from '../interaction/interactionManager.js';
import { RaycastController } from '../interaction/raycastController.js';
import { ChessInteraction } from '../interaction/chessInteraction.js';

export class App {
  constructor() {
    this.state = createState(); this.hud = new Hud(); this.state.subscribe(s => this.hud.render(s));
    this.camera = createCamera(innerWidth / innerHeight);
    this.world = createWorld(document.getElementById('scene'), this.camera);
    this.vhands = new VirtualHands(this.world.scene);
    this.smoother = new HandSmoother(); this.gestures = new GestureRecognizer(); this.manager = new TrackManager();
    this.mapper = new CoordinateMapper(); this.calib = new Calibration(); this.debug = new DebugPanel(document.getElementById('debug'));
    this.onResize(); addEventListener('resize', () => this.onResize());
    const hitTargets = [];
    if (this.world.chess?.hitTargets) hitTargets.push(...this.world.chess.hitTargets);
    if (this.world.proxy) hitTargets.push(this.world.proxy); // Phase 3 cube kept as regression object
    this.interaction = new InteractionManager({
      camera: this.camera,
      target: this.world.cube,
      hitTargets: hitTargets.length ? hitTargets : [this.world.proxy],
      raycast: new RaycastController(),
      allowTwoHand: false,
      onChange: s => { this.state.set({ cube: s }); },
    });
    this.chess = this.world.chess ? new ChessInteraction({ board: this.world.chessboard, pieces: this.world.chess, interaction: this.interaction }) : null;
    // Allow cube grabs too (regression object) while chess owns piece grabs.
    if (this.chess) {
      const baseResolve = this.interaction.resolveTarget;
      this.interaction.resolveTarget = (hit) => baseResolve(hit) || (hit?.object === this.world.proxy ? this.world.cube : null);
      this.interaction.allowTwoHand = true; // cube still supports two-hand scaling; chess path ignores scaling effect on pieces except through target
    }
    this.frames = []; this.slow = 0; this.last = performance.now(); this.vis = []; this.live = []; this.lastDet = 0; this.inferMs = 0; this.fpsT = 0; this.rt = 0;
    this.tracker = new HandTracker({ video: this.hud.el.video, onFrame: f => this.onTrack(f), onStatus: s => this.state.set({ camera: s }) });
    this.hud.onStart(() => this.start()); this.hud.onCalibrate(() => this.startCalibration());
    addEventListener('keydown', e => { if (e.key === 'd' || e.key === 'D') this.debug.toggle(); if (e.key === 'c' || e.key === 'C') this.startCalibration(); });
    this.hud.render(this.state.get()); requestAnimationFrame(t => this.loop(t));
  }

  onResize() { this.mapper.setViewport(innerWidth / innerHeight, planeHalfHeight(this.camera)); }   // mapping is uniform-scale → resize never stretches hands

  async start() {
    this.state.set({ camera: 'starting', error: '' });
    try {
      await this.tracker.start();
      const v = this.hud.el.video; if (v.videoWidth) { const a = v.videoWidth / v.videoHeight; this.mapper.configure({ videoAspect: a }); this.manager.o.videoAspect = a; this.gestures.o.aspect = a; }
      this.state.set({ camera: 'running' });
    } catch (e) { console.error(e); this.state.set({ camera: 'failed', error: e.message }); this.hud.el.btn.disabled = false; }
  }

  startCalibration() {
    if (this.state.get().camera !== 'running') { this.state.set({ error: 'Start the camera first.' }); return; }
    this.state.set({ error: '' });
    this.calib.start(performance.now(), r => { this.mapper.setCalibration(r); this.hud.setCal(this.calib.message); setTimeout(() => !this.calib.active && this.hud.setCal(''), 1500); });
    this.hud.setCal(this.calib.message, () => this.calib.skip());
  }

  /** Tracking rate (≈ camera fps). Render loop only reads results. */
  onTrack(f) {
    this.lastDet = f.t; this.inferMs = f.inferMs;
    const tracks = this.manager.update(f.hands, f.t); let conf = 0, n = 0;
    for (const tr of tracks) {
      if (!tr.det) continue;
      if (tr.resumed) { tr.resumed = false; this.smoother.reset(tr.id); this.gestures.reset(tr.id); this.mapper.reset(tr.id); }
      const sm = this.smoother.smooth(tr.id, tr.det, f.t), g = this.gestures.update(tr.id, sm.landmarks, sm.world);
      tr.gesture = g.gesture; tr.pinch = g.pinch; tr.pinchStrength = g.pinchStrength;
      tr.plane ||= new Float32Array(63); tr.pinchNdc ||= { x: 0, y: 0 }; tr.indexNdc ||= { x: 0, y: 0 };
      const m = this.mapper.mapHand(tr.id, tr.label, sm.landmarks, sm.world, tr.plane); tr.palm = m.palm; tr.pose = true;
      const p = tr.plane;                                                         // pinch point = thumb/index tip midpoint on the plane
      this.mapper.ndc((p[12] + p[24]) / 2, (p[13] + p[25]) / 2, tr.pinchNdc); this.mapper.ndc(p[24], p[25], tr.indexNdc);
      conf += tr.score; n++;
    }
    const keep = this.manager.ids(); this.smoother.prune(keep); this.gestures.prune(keep); this.mapper.prune(keep);
    this.calib.update(f.t, tracks.map(t => ({ id: t.id, label: t.label, gesture: t.gesture, palm: t.palm, visible: !!t.det && !!t.pose })));
    if (this.calib.active) this.hud.setCal(this.calib.message, () => this.calib.skip());
    this.state.set({ confidence: n ? conf / n : null, trackFps: this.tracker.fps });
  }

  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; const t = performance.now();
    this.vis.length = 0; this.live.length = 0;
    for (const tr of this.manager.tracks) {
      if (!tr.pose) continue; const a = this.manager.alpha(tr, t); if (a <= 0) continue; tr.alpha = a; this.vis.push(tr);
      // Only live (not fading) hands can interact. Held poses (within grace) remain live.
      if (this.manager.state(tr, t) !== 'fading') this.live.push(tr);
    }
    const r = this.interaction.update(this.live, t);
    const chessState = this.chess ? this.chess.update(r) : null;
    this.world.setFeedback({ ...r, chess: chessState });
    this.vhands.update(this.camera, this.vis);
    this.world.update(dt, r.grabbed); this.world.render();
    this.frames.push(now); while (now - this.frames[0] > 1000) this.frames.shift();
    this.fpsT += dt; this.rt += dt;
    if (this.fpsT > 0.5) {
      this.fpsT = 0; this.slow = this.frames.length < 24 ? this.slow + 0.5 : 0;
      let L = '—', R = '—'; for (const tr of this.vis) { if (tr.label === 'Left') L = tr.gesture; if (tr.label === 'Right') R = tr.gesture; }
      this.state.set({ renderFps: this.frames.length, tracking: this.vis.length ? this.vis.length + ' hand' + (this.vis.length > 1 ? 's' : '') : 'no hands', left: L, right: R, ...(this.vis.length ? {} : { confidence: null }) });
      if (this.slow >= 3 && this.state.get().perf !== 'reduced') { this.world.setPerfReduced(); this.state.set({ perf: 'reduced' }); }
    }
    this.debug.update(t, { tracks: this.manager.tracks, renderFps: this.frames.length, trackFps: this.tracker.fps, delegate: this.tracker.delegate, inferMs: this.inferMs,
      ageMs: this.lastDet ? t - this.lastDet : null, fit: this.mapper.cfg.fit, scaleMode: this.mapper.cfg.scaleMode, state: tr => this.manager.state(tr, t), alpha: tr => this.manager.alpha(tr, t),
      interaction: r.label, grab: r.grabbed ? 'yes' : 'no', twoHand: r.twoHand ? 'yes' : 'no' });
  }
}
