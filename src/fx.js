// ============================================================
//  CYBER ZONE 3D — Visual Effects
//  GPU particle pool, explosions, shockwave rings, floating
//  damage numbers, screen shake.
// ============================================================
import * as THREE from 'three';

export class FX {
  constructor(scene, camera, mobile = false) {
    this.scene = scene;
    this.camera = camera;
    this.mobile = mobile;
    this.shake = 0;
    this._shakeDecay = 0;

    // ---- pooled point-sprite particles ----
    // Mobile: smaller pool to keep GPU buffer small and reduce per-frame work
    this.MAX = mobile ? 700 : 2000;
    this.count = 0;
    const geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(this.MAX * 3);
    this.colors = new Float32Array(this.MAX * 3);
    this.sizes = new Float32Array(this.MAX);
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geo = geo;

    const mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: this._makeSprite() } },
      vertexShader: `
        attribute float aSize;
        varying vec3 vColor;
        void main(){
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = aSize * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uTex;
        varying vec3 vColor;
        void main(){
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(vColor,1.0) * t;
          if (gl_FragColor.a < 0.01) discard;
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    // particle state arrays
    this.px = new Float32Array(this.MAX);
    this.py = new Float32Array(this.MAX);
    this.pz = new Float32Array(this.MAX);
    this.vx = new Float32Array(this.MAX);
    this.vy = new Float32Array(this.MAX);
    this.vz = new Float32Array(this.MAX);
    this.life = new Float32Array(this.MAX);
    this.maxLife = new Float32Array(this.MAX);
    this.cr = new Float32Array(this.MAX);
    this.cg = new Float32Array(this.MAX);
    this.cb = new Float32Array(this.MAX);
    this.sz = new Float32Array(this.MAX);
    this.grav = new Float32Array(this.MAX);
    this.drag = new Float32Array(this.MAX);

    // ---- shockwave rings ----
    this.rings = [];
    this._ringGeo = new THREE.RingGeometry(0.9, 1.0, 48);

    // ---- floating text sprites ----
    this.texts = [];
  }

  _makeSprite() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const grd = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.3, 'rgba(255,255,255,0.8)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  _hex(color) {
    return [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
  }

  spawn(x, y, z, opts = {}) {
    const i = this.count < this.MAX ? this.count++ : (Math.random() * this.MAX) | 0;
    if (this.count >= this.MAX) this.count = this.MAX;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    const spd = opts.speed ?? 4;
    const ang = opts.dir !== undefined ? opts.dir + (Math.random() - 0.5) * (opts.spread ?? Math.PI * 2) : Math.random() * Math.PI * 2;
    const up = opts.up ?? (Math.random() * spd);
    this.vx[i] = Math.cos(ang) * spd * (0.4 + Math.random() * 0.6);
    this.vz[i] = Math.sin(ang) * spd * (0.4 + Math.random() * 0.6);
    this.vy[i] = up;
    const [r, g, b] = this._hex(opts.color ?? 0xffffff);
    const tint = 0.7 + Math.random() * 0.3;
    this.cr[i] = r * tint; this.cg[i] = g * tint; this.cb[i] = b * tint;
    this.maxLife[i] = this.life[i] = opts.life ?? (0.5 + Math.random() * 0.5);
    this.sz[i] = opts.size ?? (0.4 + Math.random() * 0.6);
    this.grav[i] = opts.grav ?? -9;
    this.drag[i] = opts.drag ?? 1.8;
  }

  burst(x, y, z, n, opts = {}) {
    for (let k = 0; k < n; k++) this.spawn(x, y, z, opts);
  }

  explosion(x, y, z, color = 0xffaa00, scale = 1) {
    const n = this.mobile ? 0.45 : 1;   // fewer particles on mobile
    this.burst(x, y, z, ((28 * scale * n) | 0) || 1, { color, speed: 7 * scale, up: 5 * scale, life: 0.8, size: 0.9 * scale, grav: -10, drag: 2.2 });
    if (!this.mobile) this.burst(x, y, z, (14 * scale) | 0, { color: 0xffffff, speed: 4 * scale, up: 3, life: 0.4, size: 0.6 * scale });
    this.ring(x, y + 0.1, z, color, 6 * scale, 0.5);
    this.addShake(0.25 * scale);
  }

  trail(x, y, z, color) {
    this.spawn(x, y, z, { color, speed: 0.4, up: 0.2, life: 0.3, size: 0.4, grav: 0, drag: 3 });
  }

  ring(x, y, z, color, maxR = 6, dur = 0.5) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(this._ringGeo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.scale.setScalar(0.2);
    this.scene.add(m);
    this.rings.push({ mesh: m, t: 0, dur, maxR });
  }

  addShake(amt) { this.shake = Math.min(1.2, this.shake + amt); }

  _textTex(text, color) {
    if (!this._texCache) this._texCache = new Map();
    const key = text + '|' + color;
    let tex = this._texCache.get(key);
    if (tex) return tex;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.font = 'bold 64px "Press Start 2P", monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 16;
    ctx.fillText(text, 128, 64);
    tex = new THREE.CanvasTexture(c);
    if (this._texCache.size > 80) { const k = this._texCache.keys().next().value; this._texCache.get(k).dispose(); this._texCache.delete(k); }
    this._texCache.set(key, tex);
    return tex;
  }

  floatText(text, x, y, z, color = '#fff', size = 1) {
    const tex = this._textTex(String(text), color);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(2.5 * size, 1.25 * size, 1);
    this.scene.add(sp);
    this.texts.push({ sp, t: 0, dur: 1.0 });
  }

  update(dt) {
    // particles
    const pos = this.positions, col = this.colors, sizes = this.sizes;
    let write = 0;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) continue;
      const dragF = Math.max(0, 1 - this.drag[i] * dt);
      this.vx[i] *= dragF; this.vz[i] *= dragF;
      this.vy[i] += this.grav[i] * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      if (this.py[i] < 0.05) { this.py[i] = 0.05; this.vy[i] *= -0.3; this.vx[i] *= 0.6; this.vz[i] *= 0.6; }
      const lifeRatio = this.life[i] / this.maxLife[i];
      const o = write * 3;
      pos[o] = this.px[i]; pos[o + 1] = this.py[i]; pos[o + 2] = this.pz[i];
      col[o] = this.cr[i] * lifeRatio; col[o + 1] = this.cg[i] * lifeRatio; col[o + 2] = this.cb[i] * lifeRatio;
      sizes[write] = this.sz[i] * (0.4 + lifeRatio * 0.6);
      write++;
    }
    this.geo.setDrawRange(0, write);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    // compact occasionally handled implicitly by reuse; reset count slowly
    if (write === 0) this.count = 0;

    // rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const p = r.t / r.dur;
      if (p >= 1) { this.scene.remove(r.mesh); r.mesh.material.dispose(); this.rings.splice(i, 1); continue; }
      const s = 0.2 + p * r.maxR;
      r.mesh.scale.setScalar(s);
      r.mesh.material.opacity = 0.9 * (1 - p);
    }

    // texts
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const ft = this.texts[i];
      ft.t += dt;
      const p = ft.t / ft.dur;
      if (p >= 1) { this.scene.remove(ft.sp); ft.sp.material.dispose(); this.texts.splice(i, 1); continue; } // map is cached/shared — don't dispose
      ft.sp.position.y += dt * 2.2;
      ft.sp.material.opacity = 1 - p * p;
    }

    // shake decay
    this.shake *= Math.max(0, 1 - dt * 6);
  }

  applyShake(camera, baseOffset) {
    if (this.shake > 0.001) {
      const s = this.shake;
      camera.position.x = baseOffset.x + (Math.random() - 0.5) * s * 1.2;
      camera.position.y = baseOffset.y + (Math.random() - 0.5) * s * 1.2;
      camera.position.z = baseOffset.z + (Math.random() - 0.5) * s * 1.2;
    } else {
      camera.position.copy(baseOffset);
    }
  }
}
