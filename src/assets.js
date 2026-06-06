// ============================================================
//  CYBER ZONE 3D — Procedural Model Factory
//  Every 3D model is built from primitives with neon/emissive
//  materials. No external 3D files needed; total art control.
// ============================================================
import * as THREE from 'three';

export const COL = {
  cyan:    0x00ffc8,
  cyanDk:  0x007a63,
  magenta: 0xff2da6,
  red:     0xff3b3b,
  orange:  0xffaa00,
  yellow:  0xffe600,
  purple:  0x9b5cff,
  blue:    0x2d7bff,
  white:   0xffffff,
  green:   0x4dff88,
};

// Reusable material builders ------------------------------------------------
const _matCache = new Map();
export function neon(color, emissiveStrength = 1.4, opts = {}) {
  const key = color + '|' + emissiveStrength + '|' + JSON.stringify(opts);
  if (_matCache.has(key)) return _matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: emissiveStrength,
    metalness: opts.metalness ?? 0.2,
    roughness: opts.roughness ?? 0.35,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
  _matCache.set(key, m);
  return m;
}

export function metalMat(color = 0x20242e, rough = 0.55, metal = 0.7) {
  const key = 'metal' + color + rough + metal;
  if (_matCache.has(key)) return _matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  _matCache.set(key, m);
  return m;
}

// ----------------------------------------------------------------------------
//  HERO MECH
// ----------------------------------------------------------------------------
export function buildHero() {
  const g = new THREE.Group();
  // cover-art look: chunky green armour, dark panels, pink neon visor & accents,
  // holding a heavy rifle.
  const armor = new THREE.MeshStandardMaterial({ color: 0x4fd95f, roughness: 0.5, metalness: 0.35, emissive: 0x167a26, emissiveIntensity: 0.35 });
  const armorDk = new THREE.MeshStandardMaterial({ color: 0x2f9c3e, roughness: 0.55, metalness: 0.4 });
  const panel = metalMat(0x1b232e, 0.5, 0.7);
  const gun = metalMat(0x2b313c, 0.45, 0.8);
  const pink = neon(COL.magenta, 0.9);   // dim accents so bloom doesn't swallow the armour
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // ---- torso (stacked armour plates) ----
  const torso = new THREE.Mesh(B(1.55, 1.05, 0.95), armor);
  torso.position.y = 2.05; torso.castShadow = true; g.add(torso);
  const collar = new THREE.Mesh(B(1.2, 0.25, 0.85), armorDk);
  collar.position.y = 2.62; g.add(collar);
  const chestPlate = new THREE.Mesh(B(1.0, 0.6, 0.14), armorDk);
  chestPlate.position.set(0, 2.12, 0.5); g.add(chestPlate);
  // glowing pink chest core (own material so the hurt-flash only affects it)
  const coreMat = new THREE.MeshStandardMaterial({ color: COL.magenta, emissive: COL.magenta, emissiveIntensity: 1.3, roughness: 0.3, metalness: 0.2 });
  const core = new THREE.Mesh(B(0.42, 0.42, 0.12), coreMat);
  core.position.set(0, 2.14, 0.58); g.add(core);
  g.userData.core = core;

  // abdomen + belt
  const abdomen = new THREE.Mesh(B(1.05, 0.7, 0.8), armorDk);
  abdomen.position.y = 1.35; abdomen.castShadow = true; g.add(abdomen);
  const belt = new THREE.Mesh(B(1.1, 0.14, 0.85), pink);
  belt.position.y = 1.6; g.add(belt);

  // ---- shoulders ----
  for (const s of [-1, 1]) {
    const pad = new THREE.Mesh(B(0.62, 0.6, 0.95), armor);
    pad.position.set(s * 1.05, 2.35, 0); pad.castShadow = true; g.add(pad);
    const led = new THREE.Mesh(B(0.14, 0.4, 0.7), pink);
    led.position.set(s * 1.34, 2.35, 0); g.add(led);
  }

  // ---- head + pink visor ----
  const head = new THREE.Mesh(B(0.66, 0.54, 0.62), armor);
  head.position.set(0, 2.95, 0.02); head.castShadow = true; g.add(head);
  const visor = new THREE.Mesh(B(0.54, 0.18, 0.12), neon(COL.magenta, 1.6));
  visor.position.set(0, 2.99, 0.32); g.add(visor);
  const antenna = new THREE.Mesh(B(0.06, 0.35, 0.06), pink);
  antenna.position.set(0.22, 3.35, -0.05); g.add(antenna);

  // ---- backpack + thrusters ----
  const pack = new THREE.Mesh(B(0.8, 0.95, 0.4), panel);
  pack.position.set(0, 2.15, -0.62); g.add(pack);
  for (const s of [-1, 1]) {
    const thr = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.5, 10), gun);
    thr.position.set(s * 0.25, 1.65, -0.78); g.add(thr);
    const glowT = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 8), neon(COL.cyan, 1.2));
    glowT.position.set(s * 0.25, 1.42, -0.78); g.add(glowT);
  }

  // ---- shoulders/upper arms ----
  for (const s of [-1, 1]) {
    const upper = new THREE.Mesh(B(0.34, 0.7, 0.36), armor);
    upper.position.set(s * 0.98, 2.1, 0.05); upper.castShadow = true; g.add(upper);
  }
  // forearms reach to the RIGHT, both gripping the rifle held across the body
  // right hand = trigger grip (back), left hand = foregrip (forward) → "two-handed hold"
  const rfRight = new THREE.Mesh(B(0.3, 0.3, 0.6), armorDk);
  rfRight.position.set(0.62, 1.66, 0.55); g.add(rfRight);
  const handR = new THREE.Mesh(B(0.26, 0.26, 0.26), panel); handR.position.set(0.6, 1.62, 0.8); g.add(handR);
  const rfLeft = new THREE.Mesh(B(0.3, 0.28, 0.7), armorDk);
  rfLeft.position.set(0.2, 1.7, 1.05); rfLeft.rotation.y = 0.3; g.add(rfLeft);
  const handL = new THREE.Mesh(B(0.26, 0.26, 0.26), panel); handL.position.set(0.42, 1.66, 1.25); g.add(handL);

  // ---- rifle: offset to the right side, pointing forward ----
  const rifle = new THREE.Group();
  rifle.position.set(0.55, 1.66, 0);          // held on the right hip/side
  const rbody = new THREE.Mesh(B(0.32, 0.4, 1.4), gun);
  rbody.position.set(0, 0.06, 0.8); rbody.castShadow = true; rifle.add(rbody);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.0, 12), gun);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.12, 1.7); rifle.add(barrel);
  const mag = new THREE.Mesh(B(0.2, 0.5, 0.26), panel);
  mag.position.set(0, -0.28, 0.7); rifle.add(mag);
  const sight = new THREE.Mesh(B(0.09, 0.13, 0.45), neon(COL.magenta, 1.3));
  sight.position.set(0, 0.3, 0.8); rifle.add(sight);
  const muzzleTip = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.05, 8, 16), neon(COL.cyan, 1.4));
  muzzleTip.position.set(0, 0.12, 2.2); rifle.add(muzzleTip);
  g.add(rifle);
  // muzzle world-offset roughly at the barrel tip on the right
  g.userData.muzzles = [new THREE.Vector3(0.55, 1.78, 2.2)];

  // ---- legs ----
  for (const s of [-1, 1]) {
    const thigh = new THREE.Mesh(B(0.44, 0.8, 0.52), armor);
    thigh.position.set(s * 0.42, 0.95, 0); thigh.castShadow = true; g.add(thigh);
    const knee = new THREE.Mesh(B(0.46, 0.12, 0.5), pink);
    knee.position.set(s * 0.42, 0.55, 0.02); g.add(knee);
    const shin = new THREE.Mesh(B(0.42, 0.78, 0.46), armorDk);
    shin.position.set(s * 0.42, 0.4, 0.04); shin.castShadow = true; g.add(shin);
    const foot = new THREE.Mesh(B(0.52, 0.24, 0.78), panel);
    foot.position.set(s * 0.42, 0.1, 0.14); g.add(foot);
  }

  // hover glow under feet
  const glow = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24),
    new THREE.MeshBasicMaterial({ color: COL.magenta, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.05; g.add(glow);
  g.userData.glow = glow;

  g.scale.setScalar(0.68);
  return g;
}

// ----------------------------------------------------------------------------
//  ENEMIES — distinct silhouettes per type
// ----------------------------------------------------------------------------
export function buildEnemy(type) {
  switch (type) {
    case 'drone':   return buildDrone();
    case 'charger': return buildCharger();
    case 'shooter': return buildShooter();
    case 'tank':    return buildTank();
    case 'swarm':   return buildSwarm();
    case 'miner':   return buildMiner();
    default:        return buildDrone();
  }
}

function buildMiner() {
  const g = new THREE.Group();
  const body = neon(COL.yellow, 0.9, { metalness: 0.5, roughness: 0.4 });
  // hex hull
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.7, 6), body);
  hull.castShadow = true; g.add(hull);
  // claw arms (drops mines)
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.7), metalMat(0x3a2e08, 0.4, 0.8));
    arm.position.set(s * 0.55, -0.15, 0.3); arm.rotation.x = 0.5; g.add(arm);
  }
  // warning ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.07, 8, 6), neon(COL.orange, 1.8));
  ring.rotation.x = Math.PI / 2; g.add(ring);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.12), neon(COL.orange, 2.4));
  eye.position.set(0, 0.05, 0.62); g.add(eye);
  g.userData.spin = ring;
  g.userData.radius = 0.8; g.userData.hover = 0.5;
  return g;
}

// proximity mine left by the miner
export function buildMine() {
  const g = new THREE.Group();
  const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.3, 8), metalMat(0x3a1a08, 0.4, 0.7));
  puck.castShadow = true; g.add(puck);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), neon(COL.red, 2.4));
  lamp.position.y = 0.25; g.add(lamp);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.05, 6, 20), neon(COL.red, 1.4));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  g.userData.lamp = lamp; g.userData.ring = ring;
  return g;
}

function buildDrone() {
  const g = new THREE.Group();
  const body = neon(COL.magenta, 1.0, { metalness: 0.4, roughness: 0.4 });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), body);
  core.castShadow = true; g.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.1, 8, 24), neon(COL.magenta, 2.2));
  ring.rotation.x = Math.PI / 2; g.add(ring);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), neon(COL.white, 2.6));
  eye.position.z = 0.55; g.add(eye);
  g.userData.spin = ring;
  g.userData.radius = 0.7; g.userData.hover = 1.0;
  return g;
}

function buildCharger() {
  const g = new THREE.Group();
  const body = neon(COL.red, 1.1, { metalness: 0.4, roughness: 0.4 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 6), body);
  cone.rotation.x = Math.PI / 2; cone.castShadow = true; g.add(cone);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), neon(COL.orange, 2.6));
  tip.position.z = 0.8; g.add(tip);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.55), neon(COL.orange, 1.8));
  fin.position.z = -0.4; g.add(fin);
  g.userData.radius = 0.6; g.userData.hover = 0.7;
  return g;
}

function buildShooter() {
  const g = new THREE.Group();
  const body = neon(COL.purple, 1.0, { metalness: 0.45, roughness: 0.4 });
  const hull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), body);
  hull.castShadow = true; g.add(hull);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.6, 8), metalMat(0x15080f, 0.4, 0.9));
    turret.rotation.z = Math.PI / 2;
    turret.position.set(Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7);
    turret.lookAt(Math.cos(a) * 2, 0, Math.sin(a) * 2);
    g.add(turret);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.06, 8, 24), neon(COL.purple, 1.8));
  ring.rotation.x = Math.PI / 2.3; g.add(ring);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), neon(COL.purple, 2.2));
  g.add(eye);
  g.userData.spin = ring;
  g.userData.radius = 0.78; g.userData.hover = 1.3;
  return g;
}

function buildTank() {
  const g = new THREE.Group();
  // bright orange body so the heavy unit is clearly visible
  const body = neon(COL.orange, 0.8, { metalness: 0.45, roughness: 0.45 });
  const dark = metalMat(0x241405, 0.5, 0.7);   // dark accent elements
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 1.8), body);
  hull.position.y = 0.2; hull.castShadow = true; g.add(hull);
  // dark armor plates with a glowing seam
  for (const s of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.1, 1.9), dark);
    plate.position.set(s * 0.85, 0.2, 0); g.add(plate);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 1.6), neon(COL.yellow, 1.8));
    stripe.position.set(s * 0.97, 0.5, 0); g.add(stripe);
  }
  // dark detailing on the top of the hull
  const vent = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 1.2), dark);
  vent.position.y = 0.72; g.add(vent);
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.6, 8), body);
  turret.position.y = 0.95; turret.castShadow = true; g.add(turret);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 1.4, 10), dark);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.95, 0.9); g.add(barrel);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.16, 0.1), neon(COL.red, 2.6));
  eye.position.set(0, 1.0, 0.56); g.add(eye);
  g.userData.radius = 1.1; g.userData.hover = 0;
  g.userData.turret = turret;
  return g;
}

function buildSwarm() {
  const g = new THREE.Group();
  // bright blue so it never reads as a gold XP coin
  const core = new THREE.Mesh(new THREE.TetrahedronGeometry(0.36, 0), neon(COL.blue, 2.0));
  core.castShadow = true; g.add(core);
  const shell = new THREE.Mesh(new THREE.TetrahedronGeometry(0.48, 0),
    new THREE.MeshStandardMaterial({ color: 0x0a1840, emissive: COL.blue, emissiveIntensity: 0.7, wireframe: true }));
  g.add(shell);
  g.userData.radius = 0.4; g.userData.hover = 1.5;
  g.userData.spin = core;
  return g;
}

// ----------------------------------------------------------------------------
//  BOSSES — large multi-part models
// ----------------------------------------------------------------------------
// distinct colour per boss tier so each one looks different
const BOSS_COLORS = [COL.magenta, COL.purple, COL.red, COL.orange, COL.blue, COL.green, COL.cyan];
const BOSS_CORES = ['ico', 'dodec', 'octa', 'tetra'];

export function buildBoss(tier) {
  const g = new THREE.Group();
  const accent = BOSS_COLORS[(tier - 1) % BOSS_COLORS.length];
  const accent2 = BOSS_COLORS[tier % BOSS_COLORS.length];
  const dark = metalMat(0x161024, 0.45, 0.75);
  g.userData.accent = accent;

  // central core — shape changes per tier
  const cs = BOSS_CORES[(tier - 1) % BOSS_CORES.length];
  let coreGeo;
  if (cs === 'dodec') coreGeo = new THREE.DodecahedronGeometry(1.5, 0);
  else if (cs === 'octa') coreGeo = new THREE.OctahedronGeometry(1.6, 0);
  else if (cs === 'tetra') coreGeo = new THREE.TetrahedronGeometry(1.7, 0);
  else coreGeo = new THREE.IcosahedronGeometry(1.4, 1);
  const core = new THREE.Mesh(coreGeo, neon(accent, 2.0));
  core.position.y = 2.2; core.castShadow = true; g.add(core);
  g.userData.core = core;

  // rotating armour rings — more rings the higher the tier
  const ringGroup = new THREE.Group();
  ringGroup.position.y = 2.2;
  const nRings = Math.min(6, 2 + tier);
  for (let i = 0; i < nRings; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1.9 + i * 0.33, 0.11, 10, 40), neon(i % 2 ? accent2 : accent, 1.2));
    r.rotation.x = Math.random() * Math.PI;
    r.rotation.y = Math.random() * Math.PI;
    r.userData.ax = new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize();
    r.userData.sp = (Math.random() - 0.5) * 0.9;
    ringGroup.add(r);
  }
  g.add(ringGroup); g.userData.rings = ringGroup;

  // extra "grown" forms from tier 2+ : spikes radiating from the core
  if (tier >= 2) {
    const spikes = 4 + tier;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.2, 6), neon(accent2, 1.4));
      spike.position.set(Math.cos(a) * 1.6, 2.2, Math.sin(a) * 1.6);
      spike.rotation.z = -a + Math.PI / 2;
      spike.rotation.y = -a;
      g.add(spike);
    }
  }
  // tier 3+ : orbiting satellite pods (extra forms)
  if (tier >= 3) {
    const pods = new THREE.Group(); pods.position.y = 2.2;
    const n = 3 + Math.floor(tier / 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const pod = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 0), neon(accent, 1.8));
      pod.position.set(Math.cos(a) * 3.0, 0, Math.sin(a) * 3.0);
      pods.add(pod);
    }
    pods.userData.orbit = true;
    g.add(pods); g.userData.pods = pods;
  }

  // base / body
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.4 + tier * 0.1, 1.4, 8), dark);
  base.position.y = 0.7; base.castShadow = true; g.add(base);
  const baseGlow = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.1, 8, 32), neon(accent, 1.6));
  baseGlow.rotation.x = Math.PI / 2; baseGlow.position.y = 0.2; g.add(baseGlow);

  // cannon arms
  const cannons = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 12), dark);
    shoulder.position.set(s * 2.0, 1.8, 0); arm.add(shoulder);
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 2.0, 10), metalMat(0x0d0612, 0.4, 0.9));
    cannon.rotation.x = Math.PI / 2; cannon.position.set(s * 2.0, 1.8, 1.0); arm.add(cannon);
    const tip = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 8, 16), neon(COL.orange, 2.2));
    tip.position.set(s * 2.0, 1.8, 2.0); arm.add(tip);
    g.add(arm);
    cannons.push(new THREE.Vector3(s * 2.0, 1.8, 2.1));
  }
  g.userData.muzzles = cannons;

  // eye
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 16), neon(COL.red, 2.6));
  eye.position.set(0, 2.2, 1.3); g.add(eye);
  g.userData.eye = eye;

  // bosses grow noticeably each tier
  g.scale.setScalar(1.0 + tier * 0.12);
  return g;
}

// ----------------------------------------------------------------------------
//  PICKUPS  (geometries cached — spawning loot allocates nothing on the GPU)
// ----------------------------------------------------------------------------
const _PK_MAP = {
  hp:    { color: COL.green,   shape: 'heart' },
  dmg:   { color: COL.red,     shape: 'spike' },
  multi: { color: COL.cyan,    shape: 'tri' },
  speed: { color: COL.yellow,  shape: 'bolt' },
  fire:  { color: COL.orange,  shape: 'ring' },
  shield:{ color: COL.blue,    shape: 'orb' },
  nuke:  { color: COL.magenta, shape: 'star' },
};
const _pkIconGeo = {};
function _pkIcon(shape) {
  if (_pkIconGeo[shape]) return _pkIconGeo[shape];
  let geo;
  switch (shape) {
    case 'spike': geo = new THREE.ConeGeometry(0.35, 0.7, 5); break;
    case 'tri':   geo = new THREE.TetrahedronGeometry(0.45, 0); break;
    case 'bolt':  geo = new THREE.OctahedronGeometry(0.4, 0); break;
    case 'ring':  geo = new THREE.TorusGeometry(0.32, 0.12, 10, 20); break;
    case 'orb':   geo = new THREE.SphereGeometry(0.4, 16, 16); break;
    case 'star':  geo = new THREE.DodecahedronGeometry(0.42, 0); break;
    default:      geo = new THREE.IcosahedronGeometry(0.42, 0);
  }
  _pkIconGeo[shape] = geo;
  return geo;
}
const _pkCoreGeo = new THREE.SphereGeometry(0.16, 10, 10);
const _pkHaloGeo = new THREE.TorusGeometry(0.62, 0.05, 8, 24);
const _pkGroundGeo = new THREE.RingGeometry(0.7, 0.95, 28);
const _pkBeamGeo = new THREE.CylinderGeometry(0.08, 0.22, 3.2, 10, 1, true);
const _pkAddMatCache = new Map();
function _pkAddMat(color, opacity) {
  const key = color + '|' + opacity;
  if (_pkAddMatCache.has(key)) return _pkAddMatCache.get(key);
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  _pkAddMatCache.set(key, m);
  return m;
}

export function buildPickup(kind) {
  const g = new THREE.Group();
  const def = _PK_MAP[kind] || _PK_MAP.hp;

  const m = new THREE.Mesh(_pkIcon(def.shape), neon(def.color, 2.2));
  m.castShadow = true; g.add(m);

  const core = new THREE.Mesh(_pkCoreGeo, neon(COL.white, 3));
  g.add(core);

  const halo = new THREE.Mesh(_pkHaloGeo, neon(COL.white, 1.6));
  halo.rotation.x = Math.PI / 2; g.add(halo);

  const ground = new THREE.Mesh(_pkGroundGeo, _pkAddMat(def.color, 0.55));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.95; g.add(ground);

  // vertical glow beacon — unmistakably a collectible, no enemy has this.
  // own material instance (its opacity is animated per pickup)
  const beam = new THREE.Mesh(_pkBeamGeo, _pkAddMat(def.color, 0.3).clone());
  beam.position.y = 0.9; g.add(beam);

  g.userData.color = def.color;
  g.userData.spin = m;
  g.userData.halo = halo;
  g.userData.beam = beam;
  return g;
}

// ----------------------------------------------------------------------------
//  COIN (XP) — cached geometry, gold glowing disc
// ----------------------------------------------------------------------------
const _coinGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.08, 12);
const _coinGlowGeo = new THREE.SphereGeometry(0.34, 8, 8);
let _coinMat, _coinGlowMat;
export function buildCoin() {
  if (!_coinMat) {
    _coinMat = new THREE.MeshStandardMaterial({ color: 0xffe24a, emissive: 0xffc400, emissiveIntensity: 1.4, metalness: 0.6, roughness: 0.3 });
    _coinGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
  }
  const g = new THREE.Group();
  const coin = new THREE.Mesh(_coinGeo, _coinMat);
  coin.rotation.x = Math.PI / 2;
  g.add(coin);
  const glow = new THREE.Mesh(_coinGlowGeo, _coinGlowMat);
  g.add(glow);
  g.userData.spin = coin;
  return g;
}

// ----------------------------------------------------------------------------
//  PROJECTILES
// ----------------------------------------------------------------------------
const _bulletGeo = new THREE.CapsuleGeometry(0.12, 0.5, 4, 8);
const _ebulletGeo = new THREE.SphereGeometry(0.22, 10, 10);
// cached glow geometry (shared across all bullets — no per-bullet allocation)
const _glowGeoF = new THREE.SphereGeometry(0.3, 8, 8);
const _glowGeoE = new THREE.SphereGeometry(0.4, 8, 8);
const _glowMatCache = new Map();
function _glowMat(color) {
  if (_glowMatCache.has(color)) return _glowMatCache.get(color);
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
  _glowMatCache.set(color, m);
  return m;
}
export function buildBullet(color = COL.cyan, friendly = true) {
  const g = new THREE.Mesh(friendly ? _bulletGeo : _ebulletGeo, neon(color, 2.6));
  if (friendly) g.rotation.x = Math.PI / 2;
  const glow = new THREE.Mesh(friendly ? _glowGeoF : _glowGeoE, _glowMat(color));
  g.add(glow);
  return g;
}

// ----------------------------------------------------------------------------
//  UPGRADE CARD ICONS — tiny 3D neon shapes rendered to PNG data URLs (cached)
// ----------------------------------------------------------------------------
let _iconR, _iconScene, _iconCam;
const _iconCache = {};
function _ensureIconR() {
  if (_iconR) return;
  _iconR = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  _iconR.setSize(220, 220);
  _iconR.setClearColor(0x000000, 0);
  _iconScene = new THREE.Scene();
  _iconCam = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
  _iconCam.position.set(0, 1.0, 4.2); _iconCam.lookAt(0, 0, 0);
  _iconScene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const d = new THREE.DirectionalLight(0xffffff, 1.3); d.position.set(2, 4, 3); _iconScene.add(d);
  const d2 = new THREE.DirectionalLight(0x88aaff, 0.6); d2.position.set(-3, 1, -2); _iconScene.add(d2);
}
function _iconMesh(id) {
  const g = new THREE.Group();
  const M = (c) => neon(c, 1.5, { roughness: 0.35 });
  switch (id) {
    case 'dmg': { const c = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.5, 6), M(COL.red)); g.add(c); break; }
    case 'fire': { const t = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.24, 14, 30), M(COL.orange)); g.add(t); break; }
    case 'multi': { for (let i = -1; i <= 1; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 18), M(COL.cyan)); s.position.x = i * 0.7; g.add(s); } break; }
    case 'speed': { const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), M(COL.yellow)); g.add(o); break; }
    case 'hp': { g.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.42, 0.42), M(COL.green))); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.3, 0.42), M(COL.green))); break; }
    case 'regen': { g.add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.3, 0.3), M(0x4dffd0))); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.0, 0.3), M(0x4dffd0))); const r = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.08, 10, 28), M(0x4dffd0)); g.add(r); break; }
    case 'shield': { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 0), M(COL.blue)); g.add(s); break; }
    case 'pierce': { const c = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.7, 18), M(COL.purple)); c.rotation.z = -Math.PI / 2; g.add(c); const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.9, 10), M(COL.purple)); sh.rotation.z = Math.PI / 2; sh.position.x = -0.9; g.add(sh); break; }
    case 'bspd': { const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.9, 8, 18), M(0x7fdfff)); cap.rotation.z = Math.PI / 2.3; g.add(cap); break; }
    case 'magnet': { const t = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.24, 14, 26, Math.PI * 1.35), M(0xff8adf)); t.rotation.z = Math.PI * 0.33; g.add(t); for (const s of [-1, 1]) { const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 14), M(0xff8adf)); tip.position.set(0.52 * s, 0.62, 0); tip.rotation.z = Math.PI / 2; g.add(tip); } break; }
    default: { g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 0), M(COL.cyan))); }
  }
  return g;
}
export function renderUpgradeIcon(id) {
  if (_iconCache[id]) return _iconCache[id];
  _ensureIconR();
  while (_iconScene.children.length > 3) _iconScene.remove(_iconScene.children[3]); // keep the 3 lights
  const grp = _iconMesh(id);
  grp.rotation.set(0.35, 0.7, 0);
  _iconScene.add(grp);
  _iconR.render(_iconScene, _iconCam);
  const url = _iconR.domElement.toDataURL('image/png');
  _iconCache[id] = url;
  return url;
}
