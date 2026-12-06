import './style.css';
const $ = id => document.getElementById(id);
export class Hud {
  constructor() { this.el = { cam: $('s-cam'), track: $('s-track'), conf: $('s-conf'), left: $('s-left'), right: $('s-right'), fps: $('s-fps'), tfps: $('s-tfps'), cube: $('s-cube'), msg: $('msg'), btn: $('start'), calib: $('calib'), cal: $('cal'), video: $('cam') }; }
  onStart(fn) { this.el.btn.addEventListener('click', fn); }
  onCalibrate(fn) { this.el.calib.addEventListener('click', fn); }
  setCal(text, onSkip) { const c = this.el.cal; c.style.display = text ? 'block' : 'none'; c.textContent = text || ''; if (text && onSkip) { const b = document.createElement('button'); b.textContent = 'Skip'; b.onclick = onSkip; c.appendChild(b); } }
  render(s) {
    const e = this.el;
    e.cam.textContent = s.camera; e.track.textContent = s.tracking; e.left.textContent = s.left; e.right.textContent = s.right;
    e.conf.textContent = s.confidence == null ? '—' : Math.round(s.confidence * 100) + '%';
    e.fps.textContent = s.renderFps + (s.perf === 'reduced' ? ' (reduced)' : ''); e.tfps.textContent = s.trackFps; e.cube.textContent = s.cube;
    e.msg.textContent = s.error; e.btn.disabled = s.camera === 'running' || s.camera === 'starting';
    e.video.style.display = s.camera === 'running' ? 'block' : 'none';
  }
}
