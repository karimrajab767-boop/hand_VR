// Drags an object on a camera-facing plane through its position at grab time.
// The grab offset is preserved so the object does not jump at grab start.
// Uses plain math to avoid a hard dependency on Three.js for tests; works with Three objects.
function dot(a,b){ return a.x*b.x + a.y*b.y + a.z*b.z; }
function sub(a,b){ return { x:a.x-b.x, y:a.y-b.y, z:a.z-b.z }; }
function add(a,b){ return { x:a.x+b.x, y:a.y+b.y, z:a.z+b.z }; }
function mul(a,s){ return { x:a.x*s, y:a.y*s, z:a.z*s }; }

export class GrabController {
  constructor() {
    this.holder = null;
    this.planePoint = { x:0, y:0, z:0 }; // object position at grab
    this.planeNormal = { x:0, y:0, z:1 }; // camera forward
    this.offset = { x:0, y:0, z:0 };
    this.lastGoodHit = { x:0, y:0, z:0 };
    this.hasLastGoodHit = false;
    this.active = false;
    this._tmpHit = { x:0, y:0, z:0 };
  }

  _cameraForward(camera, out) {
    // camera.getWorldDirection equivalent (Three.js expects a Vector3 instance)
    if (typeof camera.getWorldDirection === 'function') {
      if (!this._dirVec && camera.position && typeof camera.position.clone === 'function') {
        this._dirVec = camera.position.clone().set(0, 0, 0);
      }
      if (this._dirVec) {
        camera.getWorldDirection(this._dirVec);
        out.x = this._dirVec.x; out.y = this._dirVec.y; out.z = this._dirVec.z;
        return out;
      }
    }
    // fallback: assume looking down -Z
    out.x = 0; out.y = 0; out.z = -1; return out;
  }

  _intersectPlane(ray, out) {
    // ray: {origin, direction}
    const denom = dot(this.planeNormal, ray.direction);
    if (Math.abs(denom) < 1e-6) return false;
    const t = dot(this.planeNormal, sub(this.planePoint, ray.origin)) / denom;
    if (t < 0) return false;
    out.x = ray.origin.x + ray.direction.x * t;
    out.y = ray.origin.y + ray.direction.y * t;
    out.z = ray.origin.z + ray.direction.z * t;
    return true;
  }

  /** Begin grabbing obj. raycaster must already be set from the grabbing hand NDC. */
  begin(key, raycaster, camera, obj) {
    this._cameraForward(camera, this.planeNormal);
    this.planePoint.x = obj.position.x; this.planePoint.y = obj.position.y; this.planePoint.z = obj.position.z;
    if (!this._intersectPlane(raycaster.ray, this._tmpHit)) return false;
    // Preserve offset between object origin and the grab point on the plane.
    this.offset.x = obj.position.x - this._tmpHit.x;
    this.offset.y = obj.position.y - this._tmpHit.y;
    this.offset.z = obj.position.z - this._tmpHit.z;
    this.holder = key;
    this.active = true;
    this.lastGoodHit.x = this._tmpHit.x; this.lastGoodHit.y = this._tmpHit.y; this.lastGoodHit.z = this._tmpHit.z;
    this.hasLastGoodHit = true;
    return true;
  }

  /** Move object toward the ray/plane intersection, preserving grab offset. */
  drag(raycaster, obj, follow = 0.35) {
    if (!this.active) return false;
    if (!this._intersectPlane(raycaster.ray, this._tmpHit)) {
      // Keep last known good position; do not jump to origin.
      if (!this.hasLastGoodHit) return false;
      this._tmpHit.x = this.lastGoodHit.x; this._tmpHit.y = this.lastGoodHit.y; this._tmpHit.z = this.lastGoodHit.z;
    } else {
      this.lastGoodHit.x = this._tmpHit.x; this.lastGoodHit.y = this._tmpHit.y; this.lastGoodHit.z = this._tmpHit.z;
      this.hasLastGoodHit = true;
    }
    const tx = this._tmpHit.x + this.offset.x;
    const ty = this._tmpHit.y + this.offset.y;
    const tz = this._tmpHit.z + this.offset.z;
    if (typeof obj.position.lerp === 'function') {
      // Three.Vector3
      const target = this._lerpTarget || (this._lerpTarget = { x:0,y:0,z:0, set(x,y,z){this.x=x;this.y=y;this.z=z; return this;} });
      target.set(tx, ty, tz);
      obj.position.lerp(target, follow);
    } else {
      obj.position.x += (tx - obj.position.x) * follow;
      obj.position.y += (ty - obj.position.y) * follow;
      obj.position.z += (tz - obj.position.z) * follow;
    }
    return true;
  }

  /** Snap target to the current hit+offset without smoothing. */
  snapToCurrent(obj) {
    if (!this.active || !this.hasLastGoodHit) return;
    const tx = this.lastGoodHit.x + this.offset.x;
    const ty = this.lastGoodHit.y + this.offset.y;
    const tz = this.lastGoodHit.z + this.offset.z;
    if (typeof obj.position.copy === 'function' && typeof obj.position.set !== 'function') {
      obj.position.x = tx; obj.position.y = ty; obj.position.z = tz;
    } else if (typeof obj.position.set === 'function') {
      obj.position.set(tx, ty, tz);
    } else {
      obj.position.x = tx; obj.position.y = ty; obj.position.z = tz;
    }
  }

  release() {
    this.holder = null;
    this.active = false;
    this.hasLastGoodHit = false;
  }
}
