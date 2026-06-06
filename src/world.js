// ============================================================
//  CYBER ZONE 3D — World: scene, arena, lighting, camera, bloom
//  Bright sports-arena vibe: lit floor, glowing edge "shields",
//  tiered stands with an animated reactive crowd.
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { COL, neon, metalMat } from './assets.js';

export const ARENA = 26; // half-extent of playfield (square)

// Always returns the true VISIBLE viewport size.
// On mobile browsers the address bar makes innerHeight > visual area;
// visualViewport gives the actual rendered canvas region.
function vw() { return (window.visualViewport ? window.visualViewport.width  : window.innerWidth)  | 0; }
function vh() { return (window.visualViewport ? window.visualViewport.height : window.innerHeight) | 0; }

// reusable colours for the capture-beam progress gradient (no per-frame alloc)
const _ZCYAN = new THREE.Color(0x00ffc8);
const _ZYELLOW = new THREE.Color(0xffe600);
const _ZWHITE = new THREE.Color(0xffffff);
const _zc = new THREE.Color();

export class World {
  constructor(renderer, mobile = false) {
    this.renderer = renderer;
    this.mobile = mobile;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1226);
    // lighter fog on mobile so the GPU clips fewer transparent layers
    this.scene.fog = new THREE.FogExp2(0x0c1226, mobile ? 0.018 : 0.0085);

    // ---- Camera ----
    this.camera = new THREE.PerspectiveCamera(58, vw() / vh(), 0.1, 500);
    this.camBase = new THREE.Vector3(0, 22, 17);
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(0, 0, 0);
    this.camTarget = new THREE.Vector3();
    this._camPull = 1.0;   // portrait zoom-out factor (>1 in portrait mode)
    this.camLook = new THREE.Vector3();

    this.excite = 0;        // crowd excitement 0..1
    this._lastT = 0;
    this._px = 0; this._pz = 0;
    this.audioRef = null;   // set by main, used for thunder

    this._buildLights();
    this._buildArena();
    this._buildStands();
    this.crowd = new Crowd(this.scene, mobile);
    this.weather = new Weather(this.scene);

    // ---- Post-processing ----
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Mobile: weaker bloom + higher threshold = far fewer pixels processed
    this.bloom = new UnrealBloomPass(new THREE.Vector2(vw(), vh()),
      mobile ? 0.22 : 0.5,   // strength
      mobile ? 0.35 : 0.5,   // radius
      mobile ? 0.92 : 0.95   // threshold — higher = fewer bright pixels trigger effect
    );
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
  }

  _buildLights() {
    this.scene.add(new THREE.AmbientLight(0x6076a0, 1.7));
    this.scene.add(new THREE.HemisphereLight(0x9fc0ff, 0x202840, 1.4));

    const key = new THREE.DirectionalLight(0xcfe2ff, 1.25);
    key.position.set(18, 46, 22);
    if (!this.mobile) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);  // 1024 instead of 2048
      key.shadow.camera.left = -ARENA; key.shadow.camera.right = ARENA;
      key.shadow.camera.top = ARENA; key.shadow.camera.bottom = -ARENA;
      key.shadow.camera.near = 1; key.shadow.camera.far = 140;
      key.shadow.bias = -0.0004;
    }
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xff7ac8, 0.45);
    fill.position.set(-26, 24, -20);
    this.scene.add(fill);

    // edge "shield" lights — diffuse glow radiating inward from the 4 walls
    // Order: front(cyan), back(magenta), right(orange), left(purple)
    // Intensities must overcome the strong blue ambient (1.7) — use 4-6× values.
    this.edgeLights = [];
    const edgeCols  = [COL.cyan, COL.cyan, COL.cyan, COL.cyan];
    this._edgeBase  = [2.8,      2.8,      2.8,      2.8];
    const edgePos = [
      [0, 5, ARENA - 1], [0, 5, -ARENA + 1],
      [ARENA - 1, 5, 0], [-ARENA + 1, 5, 0],
    ];
    for (let i = 0; i < 4; i++) {
      // decay 1.0 = softer falloff so glow reaches the arena center
      const pl = new THREE.PointLight(edgeCols[i], this._edgeBase[i], ARENA * 2.2, 1.0);
      pl.position.set(...edgePos[i]);
      this.scene.add(pl);
      this.edgeLights.push(pl);
    }

    // orbiting accent lights
    this.accentLights = [];
    const colors = [COL.cyan, COL.magenta, COL.purple];
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(colors[i], 0.7, 55, 2);
      pl.position.set(Math.cos(i * 2.1) * 20, 10, Math.sin(i * 2.1) * 20);
      this.scene.add(pl);
      this.accentLights.push(pl);
    }

    this.playerLight = new THREE.PointLight(COL.cyan, 1.1, 20, 2);
    this.playerLight.position.set(0, 6, 0);
    this.scene.add(this.playerLight);
  }

  _buildArena() {
    // floor (lighter, lit)
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x1b2747, roughness: 0.55, metalness: 0.35 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 2, ARENA * 2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.floor = floor;

    // glowing grid
    const grid = new THREE.GridHelper(ARENA * 2, 26, 0x4fd8ff, 0x244a66);
    grid.material.transparent = true;
    grid.material.opacity = 0.3;
    grid.position.y = 0.02;
    this.scene.add(grid);

    // perimeter "shield" walls — bright glowing panels
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x12203a, roughness: 0.4, metalness: 0.6, emissive: 0x0a2030, emissiveIntensity: 0.5 });
    const H = 2.6, T = 1.0;
    const sides = [
      [0, H / 2, ARENA, ARENA * 2 + T, H, T, COL.cyan],
      [0, H / 2, -ARENA, ARENA * 2 + T, H, T, COL.cyan],
      [ARENA, H / 2, 0, T, H, ARENA * 2 + T, COL.cyan],
      [-ARENA, H / 2, 0, T, H, ARENA * 2 + T, COL.cyan],
    ];
    for (const [x, y, z, sx, sy, sz, c] of sides) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), wallMat);
      w.position.set(x, y, z); w.receiveShadow = !this.mobile; this.scene.add(w);
      // translucent shield panel — skip on mobile (expensive overdraw)
      if (!this.mobile) {
        const shield = new THREE.Mesh(new THREE.BoxGeometry(sx * 0.98, sy * 1.5, sz * 0.3),
          new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
        shield.position.set(x, y + 0.4, z); this.scene.add(shield);
      }
      // bright top edge
      const e = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.05, 0.16, sz + 0.05), neon(c, this.mobile ? 0.7 : 1.1));
      e.position.set(x, H + 0.08, z); this.scene.add(e);
    }

    // distant starfield — skip on mobile (transparent points = overdraw)
    if (!this.mobile) {
      const starGeo = new THREE.BufferGeometry();
      const N = 500; const arr = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const r = 130 + Math.random() * 120, a = Math.random() * Math.PI * 2, e = (Math.random() - 0.1) * Math.PI;
        arr[i * 3] = Math.cos(a) * Math.cos(e) * r;
        arr[i * 3 + 1] = Math.abs(Math.sin(e)) * r * 0.5 + 20;
        arr[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x6f86c8, size: 1.0, transparent: true, opacity: 0.6 }));
      this.scene.add(this.stars);
    }
  }

  // tiered stands surrounding the arena
  _buildStands() {
    const rows = 6, depth = 1.6, rise = 1.0;
    const standMat = new THREE.MeshStandardMaterial({ color: 0x10182e, roughness: 0.7, metalness: 0.3 });
    const sides = [
      { axis: 'z', sign: 1,  col: COL.cyan },
      { axis: 'z', sign: -1, col: COL.cyan },
      { axis: 'x', sign: 1,  col: COL.cyan },
      { axis: 'x', sign: -1, col: COL.cyan },
    ];
    for (const s of sides) {
      for (let r = 0; r < rows; r++) {
        const off = ARENA + 2 + r * depth;
        const y = 0.5 + r * rise;
        const len = ARENA * 2 + 8;
        const step = new THREE.Mesh(new THREE.BoxGeometry(s.axis === 'x' ? depth : len, rise * 0.9, s.axis === 'x' ? len : depth), standMat);
        if (s.axis === 'z') step.position.set(0, y, s.sign * off);
        else step.position.set(s.sign * off, y, 0);
        this.scene.add(step);
      }
      // neon facade line at the base of the stand
      const len = ARENA * 2 + 8;
      const facade = new THREE.Mesh(new THREE.BoxGeometry(s.axis === 'x' ? 0.3 : len, 0.3, s.axis === 'x' ? len : 0.3), neon(s.col, 1.0));
      const off = ARENA + 1.6;
      if (s.axis === 'z') facade.position.set(0, 2.2, s.sign * off);
      else facade.position.set(s.sign * off, 2.2, 0);
      this.scene.add(facade);
    }
  }

  // smooth gameplay camera follow
  followPlayer(px, pz, dt) {
    this._px = px; this._pz = pz;
    const pull = this._camPull;
    this.camTarget.set(px * 0.55, 22 * pull, pz * 0.55 + 17 * pull);
    this.camBase.lerp(this.camTarget, 1 - Math.pow(0.001, dt));
    this.camLook.lerp(new THREE.Vector3(px * 0.7, 1, pz * 0.7), 1 - Math.pow(0.001, dt));
    this.camera.lookAt(this.camLook);
    this.playerLight.position.set(px, 6, pz);
  }

  setWeather(stage) { this.weather.setStage(stage); this._applyTheme(stage); }

  // each weather stage paints the arena like a different planet
  _applyTheme(stage) {
    const themes = [
      { bg: 0x0c1226, floor: 0x1b2747 }, // 0 clear  — deep blue
      { bg: 0x0a2018, floor: 0x174a32 }, // 1 rain   — dark green
      { bg: 0x18202e, floor: 0x33425e }, // 2 snow   — cold steel (lighter)
      { bg: 0x231708, floor: 0x4a3518 }, // 3 wind   — desert brown
      { bg: 0x180b26, floor: 0x301d4a }, // 4 storm  — dark violet
    ];
    const th = themes[Math.max(0, Math.min(4, stage))];
    this.scene.background.setHex(th.bg);
    this.scene.fog.color.setHex(th.bg);
    if (this.floor) this.floor.material.color.setHex(th.floor);
  }

  menuOrbit(t) {
    const pull = this._camPull;
    const a = t * 0.15, r = 30 * pull;
    this.camBase.set(Math.sin(a) * r, (20 + Math.sin(t * 0.3) * 3) * pull, Math.cos(a) * r);
    this.camera.lookAt(0, 2, 0);
    this.playerLight.position.set(Math.sin(a * 1.3) * 10, 6, Math.cos(a * 1.3) * 10);
  }

  cheer(amount) { this.excite = Math.min(1, this.excite + amount); }

  updateAmbient(t) {
    const dt = Math.max(0, Math.min(0.1, t - this._lastT));
    this._lastT = t;
    this.excite = Math.max(0, this.excite - dt * 0.5);

    for (let i = 0; i < this.accentLights.length; i++) {
      const pl = this.accentLights[i];
      const a = t * 0.3 + i * 2.1;
      pl.position.x = Math.cos(a) * 22;
      pl.position.z = Math.sin(a) * 22;
      pl.intensity = 0.6 + Math.sin(t * 2 + i) * 0.25;
    }
    for (let i = 0; i < this.edgeLights.length; i++) {
      if (this.edgeLights[i].visible) {
        const base = this._edgeBase ? this._edgeBase[i] : 1.0;
        // pulse around base intensity — different phase per wall so they breathe independently
        this.edgeLights[i].intensity = base * (0.8 + Math.sin(t * 1.5 + i) * 0.18) + this.excite * 0.6;
      }
    }
    if (this.stars) this.stars.rotation.y = t * 0.008;
    this.crowd.update(t, this.excite);
    if (this.weather.update(dt, t, this._px, this._pz) && this.audioRef) this.audioRef.thunder();
  }

  setBloom(strength) { this.bloom.strength = strength; }

  // ---- Quality preset — can be called at any time, changes take effect next frame ----
  setQuality(level) {
    // level: 'high' | 'low'
    const hi = level === 'high';
    // Bloom: high = subtle, low = very light to avoid bright-wall spikes
    this.bloom.strength  = hi ? 0.5  : 0.18;
    this.bloom.threshold = hi ? 0.95 : 0.94;
    this.bloom.radius    = hi ? 0.5  : 0.3;

    // Edge PointLights are the #1 lag source near bright walls — disable on low
    for (const l of this.edgeLights)   l.visible = hi;
    // Accent/orbit lights — keep one weak one on low for basic colour
    for (let i = 0; i < this.accentLights.length; i++) {
      this.accentLights[i].visible = hi || i === 0;
      if (i === 0) this.accentLights[i].intensity = hi ? 0.7 : 0.3;
    }
    this.playerLight.intensity = hi ? 1.1 : 0.5;

    // Pixel ratio — the biggest GPU-fill win on high-DPI phones
    const maxDpr = hi ? 2 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxDpr));
    // Shadows
    this.renderer.shadowMap.enabled = hi && !this.mobile;
  }

  resizeTo(W, H) {
    const aspect = W / H;
    this.camera.aspect = aspect;

    // Portrait compensation: narrow horizontal FOV becomes unplayable (<30°).
    // Widen vertical FOV and pull camera back so ~75% of arena stays visible.
    if (aspect < 1) {
      // Extra vertical FOV — capped at 76° to avoid fisheye distortion
      this.camera.fov = Math.min(76, 58 + (1 - aspect) * 24);
      // Pull factor: how far to zoom out the camera in followPlayer / menuOrbit
      this._camPull = Math.min(2.2, 1.0 / (aspect * 0.78));
    } else {
      this.camera.fov = 58;
      this._camPull = 1.0;
    }

    this.camera.updateProjectionMatrix();
    // false = don't let Three.js overwrite canvas CSS (we do it in _onResize)
    this.renderer.setSize(W, H, false);
    this.composer.setSize(W, H);
    this.bloom.setSize(W, H);
  }

  resize() {
    this.resizeTo(vw(), vh());
  }

  render() { this.composer.render(); }
}

// ----------------------------------------------------------------------------
//  CROWD — instanced spectators on the stands, animated + reactive
// ----------------------------------------------------------------------------
class Crowd {
  constructor(scene, mobile = false) {
    this._mobile = mobile;
    this._frame = 0;
    // Mobile: fewer rows and seats — reduce instanced draw overhead
    const rows = mobile ? 3 : 6, perRow = mobile ? 14 : 26, depth = 1.6, rise = 1.0;
    const sides = [
      { axis: 'z', sign: 1 }, { axis: 'z', sign: -1 },
      { axis: 'x', sign: 1 }, { axis: 'x', sign: -1 },
    ];
    const palette = [0x00ffc8, 0xff2da6, 0x9b5cff, 0xffaa00, 0xffe600, 0x4dff88, 0x2d7bff, 0xffffff];
    const data = []; // {x,y,z, color, phase}
    const span = ARENA * 2 - 2;
    for (const s of sides) {
      for (let r = 0; r < rows; r++) {
        const off = ARENA + 2.4 + r * depth;
        const y = 0.5 + r * rise + 0.7;
        for (let c = 0; c < perRow; c++) {
          const along = -span / 2 + (span / (perRow - 1)) * c + (Math.random() - 0.5) * 0.6;
          let x, z;
          if (s.axis === 'z') { x = along; z = s.sign * off; }
          else { x = s.sign * off; z = along; }
          data.push({ x, y, z, color: palette[(Math.random() * palette.length) | 0], phase: Math.random() * Math.PI * 2 });
        }
      }
    }
    this.count = data.length;
    this.phase = new Float32Array(this.count);
    this.baseY = new Float32Array(this.count);
    this.px = new Float32Array(this.count);
    this.pz = new Float32Array(this.count);

    const geo = new THREE.BoxGeometry(0.5, 0.95, 0.5);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1, emissiveIntensity: 0.4, vertexColors: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.count);
    this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < this.count; i++) {
      const d = data[i];
      this.phase[i] = d.phase; this.baseY[i] = d.y; this.px[i] = d.x; this.pz[i] = d.z;
      dummy.position.set(d.x, d.y, d.z);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
      col.setHex(d.color);
      this.mesh.setColorAt(i, col);
    }
    // make emissive follow instance color for glow
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor * 0.5;'
      );
    };
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this._dummy = dummy;
  }

  update(t, excite) {
    // Mobile: update crowd matrices every 3 frames (crowd animation doesn't need 60fps)
    this._frame++;
    if (this._mobile && this._frame % 3 !== 0) return;
    const d = this._dummy;
    const amp = 0.06 + excite * 0.7;
    const speed = 4 + excite * 8;
    for (let i = 0; i < this.count; i++) {
      const bob = Math.max(0, Math.sin(t * speed + this.phase[i])) * amp;
      d.position.set(this.px[i], this.baseY[i] + bob, this.pz[i]);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ----------------------------------------------------------------------------
//  WEATHER — purely cosmetic, progresses after each boss
//  stage 0 clear · 1 rain+puddles · 2 snow+piles · 3 wind · 4 storm+lightning
// ----------------------------------------------------------------------------
class Weather {
  constructor(scene) {
    this.scene = scene;
    this.mode = 'clear';
    this.area = 60;
    this.topY = 42;

    this.N = 1000;
    this.px = new Float32Array(this.N);
    this.py = new Float32Array(this.N);
    this.pz = new Float32Array(this.N);
    this.vx = new Float32Array(this.N);
    this.vy = new Float32Array(this.N);
    this.vz = new Float32Array(this.N);
    this.ph = new Float32Array(this.N);
    const geo = new THREE.BufferGeometry();
    this._pos = new Float32Array(this.N * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this._pos, 3));
    this.posAttr = geo.attributes.position;
    this.mat = new THREE.PointsMaterial({ color: 0x8fb6ff, size: 0.5, transparent: true, opacity: 0.7, depthWrite: false });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);

    this.decals = [];
    this.flashLight = new THREE.DirectionalLight(0xdfeBff, 0);
    this.flashLight.position.set(0, 40, 0);
    scene.add(this.flashLight);
    this.flashI = 0; this.boltTimer = 5;
  }

  _seed(px, pz) {
    for (let i = 0; i < this.N; i++) {
      this.px[i] = px + (Math.random() * 2 - 1) * this.area;
      this.py[i] = Math.random() * this.topY;
      this.pz[i] = pz + (Math.random() * 2 - 1) * this.area;
      this.ph[i] = Math.random() * Math.PI * 2;
      this._setVel(i);
    }
  }
  _setVel(i) {
    if (this.mode === 'rain' || this.mode === 'storm') { this.vx[i] = -6; this.vy[i] = -(38 + Math.random() * 14); this.vz[i] = 2; }
    else if (this.mode === 'snow') { this.vx[i] = (Math.random() - 0.5) * 2; this.vy[i] = -(4 + Math.random() * 3); this.vz[i] = (Math.random() - 0.5) * 2; }
    else if (this.mode === 'wind') { this.vx[i] = 16 + Math.random() * 10; this.vy[i] = -(1 + Math.random() * 2); this.vz[i] = (Math.random() - 0.5) * 3; }
  }

  setStage(stage) {
    const map = ['clear', 'rain', 'snow', 'wind', 'storm'];
    this.mode = map[Math.max(0, Math.min(4, stage))];
    this._clearDecals();
    if (this.mode === 'clear') { this.points.visible = false; return; }
    this.points.visible = true;
    // visual tuning per mode
    if (this.mode === 'rain' || this.mode === 'storm') { this.mat.color.setHex(0x9fc0ff); this.mat.size = 0.4; this.mat.opacity = 0.4; }
    else if (this.mode === 'snow') { this.mat.color.setHex(0xffffff); this.mat.size = 0.55; this.mat.opacity = 0.65; }
    else if (this.mode === 'wind') { this.mat.color.setHex(0xc6d2e0); this.mat.size = 0.35; this.mat.opacity = 0.3; }
    this._seed(this._lastPx || 0, this._lastPz || 0);
    if (this.mode === 'rain' || this.mode === 'storm') this._addDecals('puddle', 5);
    else if (this.mode === 'snow') this._addDecals('pile', 6);
  }

  _addDecals(kind, n) {
    for (let i = 0; i < n; i++) {
      const r = 1.4 + Math.random() * 1.8;
      const geo = new THREE.CircleGeometry(r, 18);
      let mat;
      if (kind === 'puddle') mat = new THREE.MeshStandardMaterial({ color: 0x12243c, roughness: 0.12, metalness: 0.85, transparent: true, opacity: 0 });
      else mat = new THREE.MeshStandardMaterial({ color: 0xdce8ff, roughness: 0.9, metalness: 0, transparent: true, opacity: 0 });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((Math.random() * 2 - 1) * (ARENA - 4), kind === 'puddle' ? 0.04 : 0.06, (Math.random() * 2 - 1) * (ARENA - 4));
      m.scale.set(1, 1, 0.7 + Math.random() * 0.6);
      this.scene.add(m);
      this.decals.push({ mesh: m, target: kind === 'puddle' ? 0.38 : 0.5 });
    }
  }
  _clearDecals() {
    for (const d of this.decals) { this.scene.remove(d.mesh); d.mesh.geometry.dispose(); d.mesh.material.dispose(); }
    this.decals = [];
  }

  update(dt, t, px, pz) {
    this._lastPx = px; this._lastPz = pz;
    let bolt = false;
    if (this.mode !== 'clear') {
      const pos = this._pos, A = this.area, topY = this.topY;
      const sway = this.mode === 'snow';
      for (let i = 0; i < this.N; i++) {
        this.px[i] += this.vx[i] * dt + (sway ? Math.sin(t * 1.6 + this.ph[i]) * 1.2 * dt : 0);
        this.py[i] += this.vy[i] * dt;
        this.pz[i] += this.vz[i] * dt;
        if (this.py[i] < 0 || this.px[i] - px > A || this.px[i] - px < -A || this.pz[i] - pz > A || this.pz[i] - pz < -A) {
          this.px[i] = px + (Math.random() * 2 - 1) * A;
          this.pz[i] = pz + (Math.random() * 2 - 1) * A;
          this.py[i] = topY * (0.7 + Math.random() * 0.3);
        }
        const o = i * 3;
        pos[o] = this.px[i]; pos[o + 1] = this.py[i]; pos[o + 2] = this.pz[i];
      }
      this.posAttr.needsUpdate = true;
    }
    // decals fade in
    for (const d of this.decals) if (d.mesh.material.opacity < d.target) d.mesh.material.opacity = Math.min(d.target, d.mesh.material.opacity + dt * 0.3);
    // lightning (storm only)
    if (this.flashI > 0) { this.flashI = Math.max(0, this.flashI - dt * 7); this.flashLight.intensity = this.flashI * (Math.random() > 0.35 ? 1 : 0.2); }
    else this.flashLight.intensity = 0;
    if (this.mode === 'storm') {
      this.boltTimer -= dt;
      if (this.boltTimer <= 0) {
        this.flashI = 3.2;
        this.flashLight.position.set(px + (Math.random() * 2 - 1) * 25, 45, pz + (Math.random() * 2 - 1) * 25);
        this.boltTimer = 4 + Math.random() * 7;
        bolt = true;
      }
    }
    return bolt;
  }
}

// ----------------------------------------------------------------------------
//  CAPTURE ZONE — floor pad with an animated light beam from above
// ----------------------------------------------------------------------------
export class Zone {
  constructor(scene, x, z, radius = 4.5) {
    this.scene = scene;
    this.x = x; this.z = z; this.radius = radius;
    this.progress = 0;
    this.captured = false;
    this.contested = false;
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);

    this.baseRing = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.4, radius, 48),
      new THREE.MeshBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.baseRing.rotation.x = -Math.PI / 2; this.baseRing.position.y = 0.06;
    this.group.add(this.baseRing);

    this.fill = new THREE.Mesh(
      new THREE.CircleGeometry(radius - 0.5, 48),
      new THREE.MeshBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.14, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.fill.rotation.x = -Math.PI / 2; this.fill.position.y = 0.05;
    this.group.add(this.fill);

    this.arc = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.35, radius - 0.05, 48, 1, 0, 0.01),
      new THREE.MeshBasicMaterial({ color: COL.yellow, transparent: true, opacity: 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.arc.rotation.x = -Math.PI / 2; this.arc.position.y = 0.08;
    this.group.add(this.arc);

    // ---- light beam from above (searchlight) ----
    const beamH = 16;
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, radius * 0.7, beamH, 28, 1, true),
      new THREE.MeshBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    this.beam.position.y = beamH / 2;
    this.group.add(this.beam);
    // emitter at the top (glows via bloom — no real light, so spawning zones
    // never changes the scene light count and never triggers shader recompiles)
    this.emitter = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 12), neon(COL.cyan, 1.6));
    this.emitter.position.y = beamH;
    this.group.add(this.emitter);

    this._lastArc = -1;
    scene.add(this.group);
  }

  setColor(c) {
    // pad colour (beam/emitter colour is driven by capture progress in animate)
    this.baseRing.material.color.setHex(c);
    this.fill.material.color.setHex(c);
  }

  updateArc() {
    // only rebuild geometry when progress moves enough — avoids per-frame churn
    if (Math.abs(this.progress - this._lastArc) < 0.02 && this.progress < 1) return;
    this._lastArc = this.progress;
    const r = this.radius;
    this.arc.geometry.dispose();
    this.arc.geometry = new THREE.RingGeometry(r - 0.35, r - 0.05, 48, 1, Math.PI / 2, -this.progress * Math.PI * 2);
  }

  animate(t) {
    const p = this.progress;
    // beam colour shifts with capture progress: cyan -> yellow -> white
    // (orange when an enemy is contesting the point)
    if (this.contested) {
      _zc.setHex(0xffaa00);
    } else if (p < 0.5) {
      _zc.copy(_ZCYAN).lerp(_ZYELLOW, p / 0.5);
    } else {
      _zc.copy(_ZYELLOW).lerp(_ZWHITE, (p - 0.5) / 0.5);
    }
    this.beam.material.color.copy(_zc);
    this.emitter.material.color.copy(_zc);
    this.emitter.material.emissive.copy(_zc);

    // beam spins; faster + brighter while capturing
    this.beam.rotation.y = t * (0.4 + p * 3 + (this.contested ? 1 : 0));
    this.beam.material.opacity = 0.1 + p * 0.34 + Math.sin(t * 6) * 0.03 * (1 + p * 3);
    this.beam.scale.set(1 + p * 0.15, 1, 1 + p * 0.15);
    this.emitter.scale.setScalar(0.8 + Math.sin(t * (4 + p * 8)) * 0.15 + p * 0.5);
    this.emitter.material.emissiveIntensity = 1.4 + p * 2.5;
    this.baseRing.rotation.z = t * (this.contested ? 2 : 0.4);
    this.fill.scale.setScalar(1 + Math.sin(t * 5) * 0.03 * (this.captured ? 0 : 1));
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }
}
