export class Store {
  constructor(initial) { this.s = { ...initial }; this.subs = new Set(); }
  get() { return this.s; }
  set(patch) { Object.assign(this.s, patch); for (const f of this.subs) f(this.s); }
  subscribe(f) { this.subs.add(f); return () => this.subs.delete(f); }
}
export const createState = () => new Store({
  camera: 'idle', tracking: '—', confidence: null, left: '—', right: '—',
  renderFps: 0, trackFps: 0, cube: 'idle', perf: 'normal', error: ''
});
