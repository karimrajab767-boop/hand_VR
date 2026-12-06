// Optional debug overlay (toggle with D). Updates at ~4 Hz; DOM only, no per-frame cost when hidden.
export class DebugPanel {
  constructor(el) { this.el = el; this.on = false; this.t = 0; }
  toggle() { this.on = !this.on; this.el.style.display = this.on ? 'block' : 'none'; }
  update(now, d) {
    if (!this.on || now - this.t < 250) return; this.t = now;
    const f = (v, n = 2) => (v == null ? '—' : v.toFixed(n));
    let s = `hands ${d.tracks.filter(t => t.det).length} | render ${d.renderFps} fps | track ${d.trackFps} fps (${d.delegate || '?'})\n`;
    s += `infer ${f(d.inferMs, 1)} ms | detection→render ${f(d.ageMs, 0)} ms | mapping ${d.fit}/${d.scaleMode}\n`;
    s += `interaction ${d.interaction || '—'} | grabbed ${d.grab || 'no'} | two-hand ${d.twoHand || 'no'}\n`;
    for (const t of d.tracks) {
      const w = t.plane ? `${f(t.plane[0])},${f(t.plane[1])},${f(t.plane[2])}` : '—';
      s += `#${t.id} ${t.label || '?'} id-conf ${f(t.identityConfidence)} (${t.labelSource}) score ${f(t.score)} ${d.state(t)} α${f(d.alpha(t))}\n   in-frame ${t.inFrame}/21${t.partial ? ' PARTIAL' : ''} wrist(plane) ${w} palm ${f(t.palm, 3)}\n`;
    }
    this.el.textContent = s;
  }
}
