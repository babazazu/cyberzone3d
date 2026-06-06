// ============================================================
//  CYBER ZONE 3D — Entities: Player, Enemies, Bullets, Pickups, Boss
// ============================================================
import * as THREE from 'three';
import { buildHero, buildEnemy, buildBoss, buildPickup, buildBullet, buildMine, buildCoin, COL } from './assets.js';
import { ARENA } from './world.js';

const TMP = new THREE.Vector3();

// ----------------------------------------------------------------------------
export class Player {
  constructor(scene) {
    this.mesh = buildHero();
    this.mesh.position.set(0, 0, 0);
    scene.add(this.mesh);
    this.x = 0; this.z = 0;
    this.vx = 0; this.vz = 0;
    this.facing = 0;
    this.aimAngle = 0;
    this.aiming = false;

    // stats
    this.maxHp = 100; this.hp = 100;
    this.shield = 0; this.maxShield = 0;
    this.speed = 15;
    this.damage = 10;
    this.fireRate = 0.18;   // seconds between shots
    this.bulletSpeed = 45;
    this.multishot = 1;
    this.pierce = 0;

    // roguelike progression
    this.xp = 0;
    this.level = 1;
    this.xpNext = 6;
    this.magnetRadius = 5;
    this.regen = 0;          // hp per second

    this.fireTimer = 0;
    this.invuln = 0;
    this.hurtFlash = 0;
    this.alive = true;
    this.bob = 0;
  }

  update(dt, input, t) {
    // movement
    const ax = input.move.x, az = input.move.y;
    const targetVx = ax * this.speed;
    const targetVz = az * this.speed;
    this.vx += (targetVx - this.vx) * Math.min(1, dt * 12);
    this.vz += (targetVz - this.vz) * Math.min(1, dt * 12);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const lim = ARENA - 2;
    this.x = Math.max(-lim, Math.min(lim, this.x));
    this.z = Math.max(-lim, Math.min(lim, this.z));

    // facing toward movement when no target, else toward aim
    if (Math.abs(this.vx) + Math.abs(this.vz) > 0.5) {
      this.facing = Math.atan2(this.vx, this.vz);
    }

    this.bob += dt * 6;
    this.mesh.position.set(this.x, 0.15 + Math.sin(this.bob) * 0.08, this.z);
    // smoothly rotate model toward aim (combat) or movement (idle)
    const target = this.aiming ? this.aimAngle : this.facing;
    let diff = ((target - this.mesh.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI;
    this.mesh.rotation.y += diff * Math.min(1, dt * 16);

    if (this.mesh.userData.core) this.mesh.userData.core.rotation.y += dt * 2;
    if (this.mesh.userData.glow) this.mesh.userData.glow.material.opacity = 0.18 + Math.sin(t * 8) * 0.08;

    if (this.invuln > 0) this.invuln -= dt;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    if (this.fireTimer > 0) this.fireTimer -= dt;
    if (this.regen > 0 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + this.regen * dt);

    // hurt flash tint on core
    if (this.mesh.userData.core) {
      this.mesh.userData.core.material.emissiveIntensity = this.hurtFlash > 0 ? 3.2 : 1.3;
    }
  }

  worldMuzzles() {
    const out = [];
    for (const m of this.mesh.userData.muzzles) {
      TMP.copy(m).applyMatrix4(this.mesh.matrixWorld);
      out.push(TMP.clone());
    }
    return out;
  }

  takeDamage(dmg) {
    if (this.invuln > 0) return false;
    if (this.shield > 0) {
      this.shield -= dmg;
      if (this.shield < 0) { this.hp += this.shield; this.shield = 0; }
    } else {
      this.hp -= dmg;
    }
    this.hurtFlash = 0.25;
    this.invuln = 0.6;
    if (this.hp <= 0) { this.hp = 0; this.alive = false; }
    return true;
  }

  dispose(scene) { scene.remove(this.mesh); }
}

// ----------------------------------------------------------------------------
//  ENEMY
// ----------------------------------------------------------------------------
const ENEMY_DEFS = {
  drone:   { hp: 26,  speed: 6.0, score: 100, contact: 7,  radius: 1.2, color: COL.magenta },
  charger: { hp: 34,  speed: 5.5, score: 150, contact: 14, radius: 1.1, color: COL.red },
  shooter: { hp: 38,  speed: 4.0, score: 180, contact: 6,  radius: 1.3, color: COL.purple },
  tank:    { hp: 150, speed: 2.2, score: 400, contact: 18, radius: 2.0, color: COL.red },
  swarm:   { hp: 11,  speed: 8.5, score: 60,  contact: 5,  radius: 0.8, color: COL.blue },
  miner:   { hp: 48,  speed: 3.6, score: 240, contact: 9,  radius: 0.9, color: COL.yellow },
};

export class Enemy {
  constructor(scene, type, x, z, hpScale = 1) {
    this.type = type;
    const d = ENEMY_DEFS[type];
    this.def = d;
    this.mesh = buildEnemy(type);
    this.x = x; this.z = z;
    this.mesh.position.set(x, d.radius * 0.6 + (this.mesh.userData.hover || 0), z);
    this.baseY = d.radius * 0.6 + (this.mesh.userData.hover || 0);
    scene.add(this.mesh);

    this.hp = d.hp * hpScale;
    this.maxHp = this.hp;
    this.speed = d.speed;
    this.radius = d.radius;
    this.score = d.score;
    this.contact = d.contact;
    this.alive = true;
    this.hitFlash = 0;
    this.phase = Math.random() * Math.PI * 2;

    // type-specific state
    this.fireTimer = 1 + Math.random() * 2;
    this.chargeTimer = 1.5 + Math.random();
    this.charging = false;
    this.chargeVx = 0; this.chargeVz = 0;
    this.chargeTime = 0;
  }

  update(dt, t, player, game) {
    const dx = player.x - this.x;
    const dz = player.z - this.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist, nz = dz / dist;

    switch (this.type) {
      case 'drone':
      case 'swarm': {
        // weave toward player
        const weave = Math.sin(t * 3 + this.phase) * 0.5;
        this.x += (nx + -nz * weave) * this.speed * dt;
        this.z += (nz + nx * weave) * this.speed * dt;
        break;
      }
      case 'charger': {
        if (this.charging) {
          this.chargeTime -= dt;
          this.x += this.chargeVx * dt;
          this.z += this.chargeVz * dt;
          if (this.chargeTime <= 0) this.charging = false;
        } else {
          // approach then charge
          if (dist > 8) { this.x += nx * this.speed * dt; this.z += nz * this.speed * dt; }
          this.chargeTimer -= dt;
          if (this.chargeTimer <= 0 && dist < 20) {
            this.charging = true; this.chargeTime = 0.6;
            this.chargeVx = nx * 28; this.chargeVz = nz * 28;
            this.chargeTimer = 2.5 + Math.random();
          }
        }
        // point cone forward
        this.mesh.rotation.y = Math.atan2(this.charging ? this.chargeVx : nx, this.charging ? this.chargeVz : nz);
        break;
      }
      case 'shooter': {
        // maintain mid distance, strafe
        const desired = 14;
        if (dist > desired + 2) { this.x += nx * this.speed * dt; this.z += nz * this.speed * dt; }
        else if (dist < desired - 2) { this.x -= nx * this.speed * dt; this.z -= nz * this.speed * dt; }
        const sx = -nz, sz = nx;
        this.x += sx * this.speed * 0.6 * Math.sin(t + this.phase) * dt;
        this.z += sz * this.speed * 0.6 * Math.sin(t + this.phase) * dt;
        this.fireTimer -= dt;
        if (this.fireTimer <= 0 && dist < 30) {
          game.spawnEnemyBullet(this.x, this.baseY, this.z, nx, nz, 14, 8);
          this.fireTimer = 1.6 + Math.random() * 0.8;
        }
        break;
      }
      case 'tank': {
        this.x += nx * this.speed * dt; this.z += nz * this.speed * dt;
        if (this.mesh.userData.turret) this.mesh.userData.turret.rotation.y = Math.atan2(nx, nz);
        this.mesh.rotation.y += ((Math.atan2(nx, nz) - this.mesh.rotation.y) % (Math.PI * 2)) * Math.min(1, dt * 3);
        this.fireTimer -= dt;
        if (this.fireTimer <= 0 && dist < 34) {
          game.spawnEnemyBullet(this.x, 1.0, this.z, nx, nz, 18, 16, COL.red, 0.5);
          this.fireTimer = 2.4 + Math.random();
        }
        break;
      }
      case 'miner': {
        // keep mid distance, wander, and drop proximity mines
        const desired = 13;
        if (dist > desired + 3) { this.x += nx * this.speed * dt; this.z += nz * this.speed * dt; }
        else if (dist < desired - 3) { this.x -= nx * this.speed * dt; this.z -= nz * this.speed * dt; }
        const sx = -nz, sz = nx;
        this.x += sx * this.speed * 0.7 * Math.sin(t * 0.8 + this.phase) * dt;
        this.z += sz * this.speed * 0.7 * Math.sin(t * 0.8 + this.phase) * dt;
        this.fireTimer -= dt;
        if (this.fireTimer <= 0 && game.mines.length < 24) {
          game.spawnMine(this.x, this.z);
          this.fireTimer = 2.6 + Math.random() * 1.5;
        }
        break;
      }
    }

    // arena clamp
    const lim = ARENA - 1;
    this.x = Math.max(-lim, Math.min(lim, this.x));
    this.z = Math.max(-lim, Math.min(lim, this.z));

    // visual
    const hover = this.mesh.userData.hover || 0;
    this.mesh.position.set(this.x, this.baseY + Math.sin(t * 2 + this.phase) * (hover > 0 ? 0.3 : 0), this.z);
    if (this.mesh.userData.spin) this.mesh.userData.spin.rotation.z += dt * 2;
    if (this.type === 'drone') this.mesh.lookAt(player.x, this.mesh.position.y, player.z);

    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      this.mesh.scale.setScalar(1 + this.hitFlash * 0.6);
    } else this.mesh.scale.setScalar(1);
  }

  takeDamage(dmg) {
    this.hp -= dmg;
    this.hitFlash = 0.12;
    if (this.hp <= 0) { this.alive = false; return true; }
    return false;
  }

  dispose(scene) { scene.remove(this.mesh); }
}

// ----------------------------------------------------------------------------
//  BOSS
// ----------------------------------------------------------------------------
export class Boss {
  constructor(scene, tier, hpScale = 1) {
    this.tier = tier;
    this.mesh = buildBoss(tier);
    this.x = 0; this.z = -ARENA + 8;
    this.mesh.position.set(this.x, 0, this.z);
    scene.add(this.mesh);

    // scales harder per tier+wave so late bosses stay threatening
    this.maxHp = (1700 + tier * 1100) * hpScale;
    this.hp = this.maxHp;
    this.radius = 3.2;
    this.alive = true;
    this.hitFlash = 0;
    this.phase = 0;            // attack phase
    this.attackTimer = 2;
    this.moveAngle = Math.random() * Math.PI * 2;
    this.score = 5000 + tier * 2500;
    this.isBoss = true;
    this.spawnMinionTimer = 6;
    this.t = 0;
  }

  update(dt, t, player, game) {
    this.t += dt;
    // hover-move in a slow orbit around upper arena
    this.moveAngle += dt * 0.25;
    const tx = Math.cos(this.moveAngle) * (ARENA * 0.45);
    const tz = -ARENA * 0.35 + Math.sin(this.moveAngle * 1.3) * (ARENA * 0.18);
    this.x += (tx - this.x) * Math.min(1, dt * 0.8);
    this.z += (tz - this.z) * Math.min(1, dt * 0.8);
    this.mesh.position.set(this.x, Math.sin(t) * 0.4, this.z);
    this.mesh.rotation.y = Math.atan2(player.x - this.x, player.z - this.z);

    if (this.mesh.userData.rings) {
      for (const r of this.mesh.userData.rings.children) {
        r.rotateOnAxis(r.userData.ax, r.userData.sp * dt * 2);
      }
    }
    if (this.mesh.userData.core) this.mesh.userData.core.rotation.y += dt;
    if (this.mesh.userData.pods) this.mesh.userData.pods.rotation.y += dt * 0.9;

    const hpRatio = this.hp / this.maxHp;
    const enrage = hpRatio < 0.35 ? 2.0 : (hpRatio < 0.6 ? 1.45 : 1);
    // higher-tier bosses attack inherently faster
    const tierSpeedup = 1 + (this.tier - 1) * 0.22;

    // attack patterns
    this.attackTimer -= dt * enrage * tierSpeedup;
    if (this.attackTimer <= 0) {
      this._attack(player, game);
      // also fire a quick follow-up burst when enraged
      if (enrage >= 1.45 && Math.random() < 0.45) {
        this.attackTimer = 0.7 + Math.random() * 0.5;
      } else {
        this.attackTimer = (1.4 + Math.random() * 1.0) / (enrage * tierSpeedup);
      }
    }

    // spawn minions periodically (more minions per tier)
    this.spawnMinionTimer -= dt;
    if (this.spawnMinionTimer <= 0) {
      const n = 2 + Math.floor(this.tier * 0.8);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const type = this.tier >= 3 && Math.random() < 0.4 ? 'charger' : 'swarm';
        game.spawnEnemy(type, this.x + Math.cos(a) * 5, this.z + Math.sin(a) * 5);
      }
      this.spawnMinionTimer = Math.max(3.0, 7.5 - this.tier * 0.9);
    }

    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.mesh.userData.eye) {
      this.mesh.userData.eye.material.emissiveIntensity = this.hitFlash > 0 ? 5 : 2.6;
    }
  }

  _attack(player, game) {
    // more attack patterns unlock with tier; damage & density scale up
    const nPat = Math.min(5, 3 + Math.floor(this.tier / 2));
    const pat = Math.floor(Math.random() * nPat);
    const muzzles = this.mesh.userData.muzzles.map(m => {
      TMP.copy(m).applyMatrix4(this.mesh.matrixWorld); return TMP.clone();
    });
    const dx = player.x - this.x, dz = player.z - this.z;
    const ang = Math.atan2(dz, dx);
    const dmg = 12 + this.tier * 3;          // projectile damage grows with tier
    const col = this.mesh.userData.accent || COL.magenta;
    game.audio.enemyShoot();

    if (pat === 0) {
      // aimed bursts from both cannons (wider with tier)
      const spread = 1 + Math.floor(this.tier / 2);
      for (const mz of muzzles) {
        for (let i = -spread; i <= spread; i++) {
          const a = ang + i * 0.16;
          game.spawnEnemyBullet(mz.x, mz.y, mz.z, Math.cos(a), Math.sin(a), 24, dmg, COL.orange, 0.45);
        }
      }
    } else if (pat === 1) {
      // radial spray
      const N = 16 + this.tier * 3;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + this.t;
        game.spawnEnemyBullet(this.x, 2.2, this.z, Math.cos(a), Math.sin(a), 16, dmg, col, 0.4);
      }
    } else if (pat === 2) {
      // forward spiral fan
      const N = 10 + this.tier * 2;
      for (let i = 0; i < N; i++) {
        const a = ang + (i - N / 2) * 0.26;
        game.spawnEnemyBullet(this.x, 2.2, this.z, Math.cos(a), Math.sin(a), 18 + i, dmg, COL.purple, 0.4);
      }
    } else if (pat === 3) {
      // rotating cross / star — four arms that fill the arena
      const arms = 4 + (this.tier % 2) * 2;
      for (let k = 0; k < arms; k++) {
        const base = this.t * 1.5 + (k / arms) * Math.PI * 2;
        for (let r = 0; r < 3; r++) {
          game.spawnEnemyBullet(this.x, 2.2, this.z, Math.cos(base), Math.sin(base), 14 + r * 5, dmg, COL.red, 0.4);
        }
      }
    } else {
      // double counter-rotating rings
      const N = 14 + this.tier * 2;
      for (let i = 0; i < N; i++) {
        const a1 = (i / N) * Math.PI * 2 + this.t;
        const a2 = -(i / N) * Math.PI * 2 - this.t;
        game.spawnEnemyBullet(this.x, 2.2, this.z, Math.cos(a1), Math.sin(a1), 13, dmg, COL.magenta, 0.38);
        game.spawnEnemyBullet(this.x, 2.2, this.z, Math.cos(a2), Math.sin(a2), 20, dmg, col, 0.38);
      }
    }
  }

  takeDamage(dmg) {
    this.hp -= dmg;
    this.hitFlash = 0.1;
    if (this.hp <= 0) { this.alive = false; return true; }
    return false;
  }

  dispose(scene) { scene.remove(this.mesh); }
}

// ----------------------------------------------------------------------------
//  BULLET (friendly + enemy share class)
// ----------------------------------------------------------------------------
export class Bullet {
  constructor(scene, x, y, z, vx, vz, opts = {}) {
    this.friendly = opts.friendly ?? true;
    this.mesh = buildBullet(opts.color ?? (this.friendly ? COL.cyan : COL.red), this.friendly);
    this.mesh.position.set(x, y, z);
    scene.add(this.mesh);
    this.x = x; this.y = y; this.z = z;
    this.vx = vx; this.vz = vz;
    this.damage = opts.damage ?? 10;
    this.radius = opts.radius ?? 0.4;
    this.life = opts.life ?? 2.2;
    this.pierce = opts.pierce ?? 0;
    this.alive = true;
    if (this.friendly) this.mesh.rotation.y = Math.atan2(vx, vz);
  }

  update(dt) {
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.mesh.position.set(this.x, this.y, this.z);
    this.life -= dt;
    if (this.life <= 0 || Math.abs(this.x) > ARENA + 2 || Math.abs(this.z) > ARENA + 2) this.alive = false;
  }

  dispose(scene) { scene.remove(this.mesh); }
}

// ----------------------------------------------------------------------------
//  COIN — XP pickup. Pops out, then magnetises to the player. Once it starts
//  homing it never stops (flies all the way in).
// ----------------------------------------------------------------------------
export class Coin {
  constructor(scene, x, z, value = 1) {
    this.mesh = buildCoin();
    this.x = x; this.z = z; this.y = 0.5;
    this.mesh.position.set(x, this.y, z);
    scene.add(this.mesh);
    this.value = value;
    this.vx = (Math.random() - 0.5) * 5;
    this.vz = (Math.random() - 0.5) * 5;
    this.vy = 4 + Math.random() * 3;
    this.magnet = false;
    this.homeSpeed = 0;
    this.life = 22;
    this.alive = true;
    this.collected = false;
    this.phase = Math.random() * Math.PI * 2;
  }

  update(dt, t, player, magnetR) {
    const dx = player.x - this.x, dz = player.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (!this.magnet) {
      // pop & settle
      this.vy -= 16 * dt;
      this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt;
      this.vx *= 0.92; this.vz *= 0.92;
      if (this.y < 0.4) { this.y = 0.4; this.vy = 0; }
      if (dist < magnetR) this.magnet = true;     // enter homing — never leaves it
      this.life -= dt;
      if (this.life <= 0) this.alive = false;
    } else {
      this.homeSpeed += 42 * dt;
      const inv = 1 / (dist || 1);
      this.x += dx * inv * this.homeSpeed * dt;
      this.z += dz * inv * this.homeSpeed * dt;
      this.y += (1.0 - this.y) * Math.min(1, dt * 6);
      if (dist < 1.0) { this.collected = true; this.alive = false; }
    }
    this.mesh.position.set(this.x, this.y + Math.sin(t * 5 + this.phase) * 0.05, this.z);
    if (this.mesh.userData.spin) this.mesh.userData.spin.rotation.z += dt * 5;
  }

  dispose(scene) { scene.remove(this.mesh); }
}

// ----------------------------------------------------------------------------
//  MINE — dropped by miners; arms, then detonates near the player
// ----------------------------------------------------------------------------
export class Mine {
  constructor(scene, x, z) {
    this.mesh = buildMine();
    this.mesh.position.set(x, 0.2, z);
    scene.add(this.mesh);
    this.x = x; this.z = z;
    this.arm = 1.1;          // arming delay
    this.life = 13;
    this.triggerR = 3.2;
    this.blastR = 4.2;
    this.damage = 28;
    this.alive = true;
    this.detonated = false;
  }

  update(dt, t, player) {
    if (this.arm > 0) this.arm -= dt;
    this.life -= dt;
    const armed = this.arm <= 0;
    // blink rate increases when armed / near player
    const dist = Math.hypot(player.x - this.x, player.z - this.z);
    const rate = armed ? (dist < 7 ? 16 : 7) : 3;
    const lamp = this.mesh.userData.lamp;
    const blink = Math.sin(t * rate) > -0.2;
    lamp.material.emissiveIntensity = blink ? (armed ? 3.2 : 1.4) : 0.2;
    if (this.mesh.userData.ring) this.mesh.userData.ring.rotation.z += dt * 2;
    // detonate when armed and player steps into trigger radius, or at end of life
    if ((armed && dist < this.triggerR) || this.life <= 0) {
      this.detonated = this.life > 0; // life-expiry just fizzles out (no blast)
      this.alive = false;
    }
  }

  dispose(scene) { scene.remove(this.mesh); }
}

// ----------------------------------------------------------------------------
//  PICKUP
// ----------------------------------------------------------------------------
export class Pickup {
  constructor(scene, kind, x, z) {
    this.kind = kind;
    this.mesh = buildPickup(kind);
    this.mesh.position.set(x, 1, z);
    scene.add(this.mesh);
    this.x = x; this.z = z;
    this.life = 14;
    this.alive = true;
    this.phase = Math.random() * Math.PI * 2;
  }

  update(dt, t) {
    this.mesh.position.y = 1.1 + Math.sin(t * 2 + this.phase) * 0.25;
    const u = this.mesh.userData;
    if (u.spin) u.spin.rotation.y += dt * 2.2;
    if (u.halo) { u.halo.rotation.z += dt * 1.5; u.halo.rotation.x = Math.PI / 2 + Math.sin(t * 2) * 0.4; }
    if (u.beam) u.beam.material.opacity = 0.22 + Math.sin(t * 4 + this.phase) * 0.12;
    this.life -= dt;
    // blink near expiry
    if (this.life < 4) this.mesh.visible = Math.sin(this.life * 12) > -0.3;
    if (this.life <= 0) this.alive = false;
  }

  dispose(scene) { scene.remove(this.mesh); }
}
