// Hand identity + loss/recovery. Pure logic, no Three.js, time is injected (testable).
//  * Identity is SPATIAL (wrist continuity), not the model's Left/Right label, so a flickering
//    handedness score never resets a hand's smoothing/gesture state.
//  * Left/Right is an EMA vote of the model's labels (identityConfidence). If two hands claim the same
//    label, position decides (unmirrored camera image: user's LEFT hand is on the image's RIGHT).
//  * Loss: hold last pose for graceMs → fade out over fadeOutMs → hidden. Remembered for memoryMs so a
//    returning hand keeps its id; on return it fades IN (no visible teleport) and `resumed` tells the
//    caller to reset smoothing.  A hand can never stay visible longer than graceMs+fadeOutMs after its last detection.
export const DEFAULT_TRACKING = { graceMs: 150, fadeOutMs: 200, fadeInMs: 150, memoryMs: 1500, matchDist: 0.25, matchSpeed: 0.6, voteAlpha: 0.2, videoAspect: 4 / 3 };
const other = l => (l === 'Left' ? 'Right' : 'Left');
export class TrackManager {
  constructor(o = {}) { this.o = { ...DEFAULT_TRACKING, ...o }; this.tracks = []; this.nextId = 1; }
  alpha(tr, now) {
    const o = this.o, gone = now - tr.lastSeen;
    if (gone <= o.graceMs) return Math.min(1, tr.alphaBase + (now - tr.resumeAt) / o.fadeInMs);
    const f = 1 - (gone - o.graceMs) / o.fadeOutMs; return f > 0 ? tr.alphaAtLoss * f : 0;
  }
  state(tr, now) { const g = now - tr.lastSeen, o = this.o; return g <= o.graceMs ? (tr.det ? 'tracking' : 'held') : g <= o.graceMs + o.fadeOutMs ? 'fading' : 'lost'; }
  /** dets: [{label|null, score, landmarks, world}] at time t (ms). Mutates and returns this.tracks. */
  update(dets, t) {
    const o = this.o, va = o.videoAspect, pairs = [];
    this.tracks = this.tracks.filter(tr => t - tr.lastSeen <= o.memoryMs);
    this.tracks.forEach(tr => { tr.det = null; });
    dets.forEach((d, di) => { d.x = d.landmarks[0].x * va; d.y = d.landmarks[0].y; });
    for (const tr of this.tracks) for (let di = 0; di < dets.length; di++) {
      const d = dets[di], gone = t - tr.lastSeen, dist = Math.hypot(d.x - tr.x, d.y - tr.y), lm = d.label && d.label === tr.label;
      const thr = gone > o.graceMs + o.fadeOutMs && lm ? 9 : o.matchDist + o.matchSpeed * Math.min(gone / 1000, 1);
      if (dist < thr) pairs.push({ tr, di, c: dist - (lm ? 0.08 : 0) });
    }
    pairs.sort((a, b) => a.c - b.c);
    const usedT = new Set(), usedD = new Set();
    const apply = (tr, d) => {
      const gone = t - tr.lastSeen;
      if (gone > o.graceMs) { tr.alphaBase = this.alpha(tr, t); tr.resumeAt = t; tr.resumed = true; }
      tr.det = d; tr.x = d.x; tr.y = d.y; tr.lastSeen = t; tr.score = d.score;
      let n = 0; for (let i = 0; i < 21; i++) { const l = d.landmarks[i]; if (l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1) n++; }
      tr.inFrame = n; tr.partial = n < 21;
      if (d.label) { const a = o.voteAlpha, v = tr.votes; v[d.label] += (d.score - v[d.label]) * a; v[other(d.label)] += (0 - v[other(d.label)]) * a; }
      tr.alphaAtLoss = this.alpha(tr, t);
    };
    for (const p of pairs) { if (usedT.has(p.tr) || usedD.has(p.di)) continue; usedT.add(p.tr); usedD.add(p.di); apply(p.tr, dets[p.di]); }
    dets.forEach((d, di) => {
      if (usedD.has(di)) return;
      const tr = { id: this.nextId++, key: 0, label: null, votes: { Left: 0, Right: 0 }, x: d.x, y: d.y, lastSeen: t - 1e9, alphaBase: 0, resumeAt: t, alphaAtLoss: 0, resumed: true, det: null, score: 0, inFrame: 21, partial: false, labelSource: 'vote', identityConfidence: 0 };
      tr.key = tr.id; if (d.label) tr.votes[d.label] = d.score; this.tracks.push(tr); apply(tr, d);
    });
    for (const tr of this.tracks) { const v = tr.votes, sum = v.Left + v.Right; tr.label = sum > 0 ? (v.Left >= v.Right ? 'Left' : 'Right') : null; tr.identityConfidence = sum > 0 ? Math.max(v.Left, v.Right) / sum : 0; tr.labelSource = 'vote'; }
    const live = this.tracks.filter(tr => tr.det);
    if (live.length === 2 && live[0].label && live[0].label === live[1].label) {
      const [a, b] = live[0].x > live[1].x ? [live[0], live[1]] : [live[1], live[0]];   // larger image-x = user's Left
      a.label = 'Left'; b.label = 'Right'; a.labelSource = b.labelSource = 'position';
    }
    return this.tracks;
  }
  ids() { return new Set(this.tracks.map(t => t.id)); }
}
