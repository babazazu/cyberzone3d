// ============================================================
//  CYBER ZONE 3D — Main game orchestration & loop
// ============================================================
import * as THREE from 'three';
import { World, Zone, ARENA } from './world.js';
import { Player, Enemy, Boss, Bullet, Pickup, Mine, Coin } from './entities.js';
import { FX } from './fx.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { COL, renderUpgradeIcon } from './assets.js';

const ENEMY_TYPES = ['drone', 'charger', 'shooter', 'tank', 'swarm', 'miner'];
const PICKUP_KINDS = ['hp', 'dmg', 'multi', 'speed', 'fire', 'shield', 'nuke'];
const HIT_ASSIST = 1.4;   // extra hit radius around enemies (forgiving aim)

// Mobile detection — used to auto-select a lighter rendering profile
const IS_MOBILE = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
               || ('ontouchstart' in window && window.screen.width < 1366);

// Roguelike upgrade pool. `max(p)` returns false when the upgrade can't be taken
// anymore (so it stops appearing). `apply(p)` mutates the player.
const UPGRADES = [
  { id: 'dmg',    icon: '⚔', color: '#ff3b3b', ru: ['УРОН',        '+5 к урону пуль'],          en: ['DAMAGE',     '+5 bullet damage'],        apply: p => p.damage += 5 },
  { id: 'fire',   icon: '⚡', color: '#ffaa00', ru: ['СКОРОСТРЕЛ.', 'стреляешь чаще'],           en: ['RAPID FIRE', 'shoot faster'],            max: p => p.fireRate <= 0.06, apply: p => p.fireRate = Math.max(0.06, p.fireRate * 0.86) },
  { id: 'multi',  icon: '↔', color: '#00ffc8', ru: ['МУЛЬТИ-ВЫСТРЕЛ', '+1 пуля за выстрел'],     en: ['MULTI-SHOT', '+1 bullet per shot'],      max: p => p.multishot >= 5, apply: p => p.multishot += 1 },
  { id: 'speed',  icon: '💨', color: '#ffe600', ru: ['СКОРОСТЬ',   '+12% к скорости бега'],      en: ['SWIFT',      '+12% move speed'],         max: p => p.speed >= 26, apply: p => p.speed = Math.min(26, p.speed * 1.12) },
  { id: 'hp',     icon: '❤', color: '#4dff88', ru: ['ЖИВУЧЕСТЬ',  '+25 макс. HP и лечение'],    en: ['VITALITY',   '+25 max HP & heal'],       apply: p => { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 40); } },
  { id: 'regen',  icon: '✚', color: '#4dffd0', ru: ['РЕГЕН',      '+1.5 HP в секунду'],         en: ['REGEN',      '+1.5 HP per second'],      max: p => p.regen >= 8, apply: p => p.regen += 1.5 },
  { id: 'shield', icon: '🛡', color: '#2d7bff', ru: ['ЩИТ',        '+40 к щиту'],                en: ['SHIELD',     '+40 shield'],              apply: p => { p.maxShield = Math.max(p.maxShield, 0) + 40; p.shield = p.maxShield; } },
  { id: 'pierce', icon: '➹', color: '#9b5cff', ru: ['ПРОБИТИЕ',   'пули пробивают +1 врага'],   en: ['PIERCE',     'bullets pierce +1 enemy'], max: p => p.pierce >= 4, apply: p => p.pierce += 1 },
  { id: 'bspd',   icon: '»', color: '#7fdfff', ru: ['РАЗГОН ПУЛЬ','+20% к скорости пуль'],      en: ['VELOCITY',   '+20% bullet speed'],       max: p => p.bulletSpeed >= 90, apply: p => p.bulletSpeed = Math.min(90, p.bulletSpeed * 1.2) },
  { id: 'magnet', icon: '🧲', color: '#ff8adf', ru: ['МАГНИТ',     '+50% радиус сбора монет'],   en: ['MAGNET',     '+50% coin pickup range'],  max: p => p.magnetRadius >= 22, apply: p => p.magnetRadius = Math.min(22, p.magnetRadius * 1.5) },
];

class Game {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: !IS_MOBILE,          // AA off on mobile (big win)
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    // Mobile DPR cap at 1 — a 3× screen renders 9× pixels, huge savings
    this.renderer.setPixelRatio(IS_MOBILE ? Math.min(1, devicePixelRatio) : Math.min(2, devicePixelRatio));
    this.renderer.shadowMap.enabled = !IS_MOBILE;  // shadows off on mobile
    this.renderer.shadowMap.type = THREE.PCFShadowMap;  // lighter than PCFSoft even on desktop
    this.renderer.toneMapping = IS_MOBILE ? THREE.LinearToneMapping : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    document.getElementById('game').appendChild(this.renderer.domElement);

    this.world = new World(this.renderer, IS_MOBILE);
    this.fx = new FX(this.world.scene, this.world.camera, IS_MOBILE);
    this.audio = new AudioEngine();
    this.input = new Input(this.renderer.domElement);
    this.ui = new UI();
    this.ui.applyStatic();
    this.world.audioRef = this.audio;

    // Apply saved quality (default: low on mobile, high on desktop)
    const savedQ = localStorage.getItem('cz3d_quality') || (IS_MOBILE ? 'low' : 'high');
    this.world.setQuality(savedQ);
    this.ui.applyQualityBtn(savedQ);

    // pre-render 3D icons for upgrade cards (once)
    try { for (const u of UPGRADES) u.iconImg = renderUpgradeIcon(u.id); } catch (e) { /* icons optional */ }

    // start menu music on the very first user interaction (autoplay policy)
    const kick = () => { this._audioKick(); window.removeEventListener('pointerdown', kick); window.removeEventListener('keydown', kick); window.removeEventListener('touchstart', kick); };
    window.addEventListener('pointerdown', kick);
    window.addEventListener('keydown', kick);
    window.addEventListener('touchstart', kick);

    this.state = 'menu';       // menu | playing | paused | gameover
    this.scene = this.world.scene;

    this.player = null;
    this.enemies = [];
    this.bullets = [];
    this.eBullets = [];
    this.pickups = [];
    this.mines = [];
    this.coins = [];
    this.zones = [];
    this.boss = null;

    // wave objective (capture N zones) + roguelike level-up queue
    this.zonesNeeded = 2;
    this.zonesDone = 0;
    this._hpScale = 1;
    this._spawnTimer = 0;
    this._levelQueue = 0;

    // aiming: raycast mouse onto the ground plane
    this.raycaster = new THREE.Raycaster();
    this.aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8);
    this._aimPoint = new THREE.Vector3();

    this.score = 0;
    this.wave = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.killStreak = 0;
    this.t = 0;

    // session stats — reset on each startGame()
    this._stats = { kills:0, bosses:0, zones:0, timeAlive:0, maxLevel:1, maxCombo:1, upgrades:0 };
    this._gameStartTime = 0;
    this.timeScale = 1;
    this._hitStop = 0;
    this.waveActive = false;
    this.interWaveTimer = 0;
    this.bossActive = false;

    this.quality = 'high';

    this._bindUI();
    window.addEventListener('resize', () => this._onResize());
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => this._onResize());
    // orientationchange: iOS/Android report new dimensions with a variable delay.
    // Fire _onResize at 350ms, 700ms, and 1200ms to catch both fast and slow devices.
    window.addEventListener('orientationchange', () => {
      [350, 700, 1200].forEach(d => setTimeout(() => this._onResize(), d));
    });
    // Apply correct canvas size right away, then once more after 250ms
    // (iOS PWA sometimes reports wrong dimensions at t=0)
    this._onResize();
    setTimeout(() => this._onResize(), 250);
    this._last = performance.now();
    requestAnimationFrame((tt) => this._loop(tt));
  }

  // ---------------- UI wiring ----------------
  _bindUI() {
    const $ = (id) => document.getElementById(id);
    const click = (id, fn) => { const e = $(id); if (e) e.addEventListener('click', () => { this._audioKick(); this.audio.uiClick(); fn(); }); };

    click('btnStart', () => this.startGame());
    click('btnLeaderboard', () => { this.ui.hideAll(); this.ui.show('leaderboardScreen'); });
    click('btnHowto', () => { this.ui.hideAll(); this.ui.show('howtoScreen'); });
    click('lbBack', () => { this.ui.hideAll(); this.ui.show('menu'); });
    click('howtoBack', () => { this.ui.hideAll(); this.ui.show('menu'); });
    click('btnResume', () => this.togglePause());
    click('btnRestartPause', () => this.startGame());
    click('btnMenuPause', () => this.toMenu());
    click('btnRestartGo', () => this.startGame());
    click('btnMenuGo', () => this.toMenu());
    click('langBtn', () => this.ui.toggleLang());
    click('pauseBtn', () => this.togglePause());
    click('btnFullscreen',      () => this._toggleFullscreen());
    click('btnFullscreenPause', () => this._toggleFullscreen());
    document.addEventListener('fullscreenchange',       () => this._updateFullscreenBtn());
    document.addEventListener('webkitfullscreenchange', () => this._updateFullscreenBtn());
    // Hide fullscreen buttons if API is not supported (e.g. iOS Safari)
    if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) {
      ['btnFullscreen', 'btnFullscreenPause'].forEach(id => {
        const el = document.getElementById(id); if (el) el.style.display = 'none';
      });
    }

    // settings toggles
    click('toggleMusic', () => {
      this._musicOn = !this._musicOn;
      this.audio.setMusicEnabled(this._musicOn);
      $('toggleMusic').textContent = this.ui.t('music') + ': ' + (this._musicOn ? this.ui.t('on') : this.ui.t('off'));
    });
    click('toggleSound', () => {
      this._sfxOn = !this._sfxOn;
      this.audio.setSfxEnabled(this._sfxOn);
      $('toggleSound').textContent = this.ui.t('sound') + ': ' + (this._sfxOn ? this.ui.t('on') : this.ui.t('off'));
    });
    this._musicOn = true; this._sfxOn = true;

    // quality toggle — switches between 'high' and 'low' presets live
    click('toggleQuality', () => {
      const cur = localStorage.getItem('cz3d_quality') || 'low';
      const next = cur === 'high' ? 'low' : 'high';
      localStorage.setItem('cz3d_quality', next);
      this.world.setQuality(next);
      this.ui.applyQualityBtn(next);
    });

    // menu name input — persist as the player's name
    const menuName = $('menuName');
    if (menuName) {
      menuName.value = this.ui.playerName;
      menuName.addEventListener('input', () => this.ui.setName(menuName.value));
    }

    // save high score
    click('btnSaveScore', () => {
      const name = $('nameInput').value || this.ui.playerName || 'ACE';
      this.ui.setName(name);
      this.ui.addScore(name, this.score, this.wave);
      $('saveRow').style.display = 'none';
      this.ui.toast('SAVED ✓', '#4dff88');
    });

    // game-over / continue taps
    $('game').addEventListener('pointerdown', () => this._audioKick());
  }

  // Fullscreen toggle (Fullscreen API + webkit prefix for Safari)
  _toggleFullscreen() {
    try {
      const fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (fs) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else {
        const el = document.documentElement;
        (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      }
    } catch {}
  }

  _updateFullscreenBtn() {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    const S = this.ui;
    const txt = isFs ? S.t('exitFullscreen') : S.t('fullscreen');
    ['btnFullscreen', 'btnFullscreenPause'].forEach(id => {
      const el = document.getElementById(id); if (el) el.textContent = txt;
    });
  }

  _audioKick() {
    if (!this._audioInit) {
      this._audioInit = true;
      this.audio.init();
      this.audio.startMusic();
    }
    this.audio.resume();
  }

  // ---------------- state transitions ----------------
  startGame() {
    this._audioKick();
    this.ui.hideAll();
    this._clearWorld();

    this.player = new Player(this.scene);
    this.score = 0; this.wave = 0; this.combo = 1; this.comboTimer = 0;
    this.killStreak = 0;
    this._stats = { kills:0, bosses:0, zones:0, timeAlive:0, maxLevel:1, maxCombo:1, upgrades:0 };
    this._gameStartTime = performance.now();
    this.state = 'playing';
    this.waveActive = false;
    this.interWaveTimer = 1.5;
    this.bossActive = false;
    this.timeScale = 1;
    this.zonesDone = 0; this.zonesNeeded = 2; this._levelQueue = 0;
    this.ui.hide('levelup');
    this.audio.setIntensity(0.25);
    document.getElementById('hud').classList.add('show');
    document.getElementById('pauseBtn').style.display = 'flex';
    this.ui.bossBar(false);
    this.world.setWeather(0);   // clear weather at the start of a run
    this._spawnInitialZones();
    this.ui.banner(this.ui.t('wave') + ' 1', '#00ffc8');
  }

  toMenu() {
    this.state = 'menu';
    this._clearWorld();
    document.getElementById('hud').classList.remove('show');
    document.getElementById('pauseBtn').style.display = 'none';
    this.ui.bossBar(false);
    this.audio.setIntensity(0.15);
    this.ui.hideAll();
    this.ui.show('menu');
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.ui.show('pauseScreen');
      document.getElementById('pauseBtn').style.display = 'none';
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.ui.hide('pauseScreen');
      document.getElementById('pauseBtn').style.display = 'flex';
    }
  }

  gameOver() {
    this.state = 'gameover';
    this.audio.gameOver();
    this.audio.setIntensity(0.1);
    this.fx.explosion(this.player.x, 1, this.player.z, COL.cyan, 2.2);
    this.timeScale = 0.4;
    document.getElementById('pauseBtn').style.display = 'none';
    this.ui.bossBar(false);
    const $ = (id) => document.getElementById(id);
    $('goScore').textContent = this.score.toLocaleString();
    $('goWave').textContent = this.ui.t('wave') + ' ' + this.wave;
    const hs = this.ui.isHighScore(this.score) && this.score > 0;
    // auto-save the run to the leaderboard (uses the menu name) — no manual step needed
    if (this.score > 0) this.ui.addScore(this.ui.playerName, this.score, this.wave);
    $('newRecord').style.display = hs ? 'block' : 'none';
    $('saveRow').style.display = 'none';   // saving is automatic now
    // compute real time played and finalize session stats
    this._stats.timeAlive = (performance.now() - (this._gameStartTime || performance.now())) / 1000;
    if (this.player) this._stats.maxLevel = Math.max(this._stats.maxLevel, this.player.level);
    this._stats.maxCombo = Math.max(this._stats.maxCombo, this.combo);
    this.ui.showStats(this._stats);
    setTimeout(() => { this.ui.show('gameOverScreen'); }, 900);
  }

  _clearWorld() {
    for (const e of this.enemies) e.dispose(this.scene);
    for (const b of this.bullets) b.dispose(this.scene);
    for (const b of this.eBullets) b.dispose(this.scene);
    for (const p of this.pickups) p.dispose(this.scene);
    for (const m of this.mines) m.dispose(this.scene);
    for (const c of this.coins) c.dispose(this.scene);
    for (const z of this.zones) z.dispose();
    if (this.boss) { this.boss.dispose(this.scene); this.boss = null; }
    if (this.player) { this.player.dispose(this.scene); this.player = null; }
    this.enemies = []; this.bullets = []; this.eBullets = []; this.pickups = []; this.mines = []; this.coins = []; this.zones = [];
    this.bossActive = false;
  }

  // ---------------- zones ----------------
  // How many zones should be live on the map right now (starts at 2, grows to 4).
  _zoneTarget() { return Math.min(4, 2 + Math.floor(this.wave / 4)); }

  _spawnInitialZones() {
    this._spawnZones(2, 9);
  }

  // place up to `n` zones spread across the arena, away from the player and from
  // each other. If no valid (non-overlapping) spot is found, the zone is skipped
  // rather than placed on top of another one.
  _spawnZones(n, minPlayerDist = 10) {
    const MIN_GAP = 16;   // generous gap so zones never visually overlap
    for (let i = 0; i < n; i++) {
      let placed = false;
      for (let tries = 0; tries < 60 && !placed; tries++) {
        const x = (Math.random() * 2 - 1) * (ARENA - 6);
        const z = (Math.random() * 2 - 1) * (ARENA - 6);
        if (Math.hypot(x - (this.player?.x || 0), z - (this.player?.z || 0)) <= minPlayerDist) continue;
        let clear = true;
        for (const zone of this.zones) if (Math.hypot(x - zone.x, z - zone.z) < MIN_GAP) { clear = false; break; }
        if (!clear) continue;
        this.zones.push(new Zone(this.scene, x, z));
        placed = true;
      }
    }
  }

  // refill up to the current target — new zones placed far from the player so
  // they can't camp one spot; they must move across the arena.
  _topUpZones(minPlayerDist = 16) {
    let guard = 0;
    while (this.zones.length < this._zoneTarget() && guard++ < 6) {
      const before = this.zones.length;
      this._spawnZones(1, minPlayerDist);
      if (this.zones.length === before) break;   // couldn't find a free spot — stop
    }
  }

  _randEnemyType(w) {
    const r = Math.random();
    if (w < 2) return r < 0.7 ? 'drone' : 'swarm';
    if (w < 4) return r < 0.42 ? 'drone' : r < 0.66 ? 'swarm' : r < 0.86 ? 'charger' : 'miner';
    if (w < 7) return r < 0.26 ? 'drone' : r < 0.46 ? 'charger' : r < 0.66 ? 'shooter' : r < 0.8 ? 'swarm' : r < 0.92 ? 'miner' : 'tank';
    return r < 0.2 ? 'drone' : r < 0.38 ? 'charger' : r < 0.58 ? 'shooter' : r < 0.72 ? 'swarm' : r < 0.86 ? 'miner' : 'tank';
  }

  // ---------------- waves ----------------
  // Normal wave: CAPTURE the required zones to advance, while enemies spawn as a
  // constant threat. Boss wave (every 5th): kill the boss to advance.
  _startWave() {
    this.wave++;
    const w = this.wave;

    if (w % 5 === 0) { this._startBoss(Math.floor(w / 5)); return; }

    this.waveActive = true;
    this.bossActive = false;
    this._hpScale = 1 + (w - 1) * 0.14 + Math.max(0, w - 5) * 0.14;
    this.zonesNeeded = Math.min(4, 1 + Math.ceil(w / 3));
    this.zonesDone = 0;
    this._spawnTimer = 0.4;
    this.ui.banner(this.ui.t('wave') + ' ' + w, '#00ffc8',
      (this.ui.lang === 'ru' ? 'Захвати зон: ' : 'Capture zones: ') + this.zonesNeeded);
    this.audio.setIntensity(Math.min(0.85, 0.3 + w * 0.05));
    this._topUpZones(10);
  }

  _completeWave() {
    this.waveActive = false;
    this.interWaveTimer = 3.0;
    this.audio.levelUp();
    this.world.cheer(0.8);
    this.ui.banner(this.ui.lang === 'ru' ? 'ВОЛНА ПРОЙДЕНА' : 'WAVE CLEARED', '#4dff88');
  }

  _startBoss(tier) {
    this.bossActive = true;
    this.waveActive = false;
    // clear capture zones — the boss IS the objective of this wave
    for (const z of this.zones) z.dispose();
    this.zones = [];
    // HP scale: boss 1 = 1.0× ; boss 2 = 1.8× ; boss 3 = 2.9× ; boss 4 = 4.3×
    const bossHpMult = Math.pow(1.5, tier - 1);
    this.boss = new Boss(this.scene, tier, bossHpMult * (1 + (this.wave - 5) * 0.18));
    this.audio.bossWarn();
    this.audio.setIntensity(1.0);
    this.world.setBloom(0.8);
    this.ui.banner(this.ui.t('boss'), '#ff2da6', 'TIER ' + tier);
    this.ui.bossBar(true, 1, this.ui.t('boss'));
    this.fx.addShake(0.6);
    this.world.cheer(1);
  }

  spawnEnemy(type, x, z, hpScale = 1) {
    if (x === undefined) {
      // spawn at random arena edge
      const edge = Math.floor(Math.random() * 4);
      const m = ARENA - 2;
      if (edge === 0) { x = (Math.random() * 2 - 1) * m; z = -m; }
      else if (edge === 1) { x = (Math.random() * 2 - 1) * m; z = m; }
      else if (edge === 2) { x = -m; z = (Math.random() * 2 - 1) * m; }
      else { x = m; z = (Math.random() * 2 - 1) * m; }
    }
    const e = new Enemy(this.scene, type, x, z, hpScale);
    this.enemies.push(e);
    // teleport-in flash
    this.fx.ring(x, 0.5, z, e.def.color, 4, 0.4);
    this.fx.burst(x, 1, z, 10, { color: e.def.color, speed: 5, life: 0.5 });
    return e;
  }

  spawnEnemyBullet(x, y, z, nx, nz, speed, dmg, color = COL.red, radius = 0.4) {
    const b = new Bullet(this.scene, x, y, z, nx * speed, nz * speed, { friendly: false, damage: dmg, color, radius, life: 4 });
    this.eBullets.push(b);
  }

  spawnMine(x, z) {
    const lim = ARENA - 2;
    x = Math.max(-lim, Math.min(lim, x)); z = Math.max(-lim, Math.min(lim, z));
    this.mines.push(new Mine(this.scene, x, z));
    this.fx.ring(x, 0.3, z, COL.red, 2, 0.4);
  }

  // ---------------- combat ----------------
  // compute the aim angle from input (mouse raycast on desktop, stick on mobile)
  _updateAim() {
    const p = this.player;
    const inp = this.input;
    if (inp.aimMode === 'stick' && inp.aim.active) {
      // joystick aim: x/y vector -> world angle (y maps to z like movement)
      p.aimAngle = Math.atan2(inp.aim.x, inp.aim.y);
      p.aiming = true;
    } else if (inp.aimMode === 'mouse' && inp.mouseValid) {
      this.raycaster.setFromCamera(inp.mouseNDC, this.world.camera);
      if (this.raycaster.ray.intersectPlane(this.aimPlane, this._aimPoint)) {
        const dx = this._aimPoint.x - p.x, dz = this._aimPoint.z - p.z;
        if (Math.abs(dx) + Math.abs(dz) > 0.1) p.aimAngle = Math.atan2(dx, dz);
      }
      p.aiming = inp.firing;
    } else {
      p.aiming = false;
    }
  }

  _playerFire() {
    const p = this.player;
    if (!this.input.firing) return;
    if (p.fireTimer > 0) return;
    const ang = p.aimAngle;

    p.fireTimer = p.fireRate;
    const muzzles = p.worldMuzzles();
    const spread = p.multishot > 1 ? 0.12 : 0;
    let shot = 0;
    for (let i = 0; i < p.multishot; i++) {
      const off = p.multishot > 1 ? (i - (p.multishot - 1) / 2) * spread : 0;
      const a = ang + off;
      const mz = muzzles[shot % muzzles.length]; shot++;
      this.bullets.push(new Bullet(this.scene, mz.x, mz.y, mz.z,
        Math.sin(a) * p.bulletSpeed, Math.cos(a) * p.bulletSpeed,
        { friendly: true, damage: p.damage, color: COL.cyan, radius: 0.45, pierce: p.pierce, life: 2 }));
    }
    this.fx.burst(muzzles[0].x, muzzles[0].y, muzzles[0].z, 4, { color: COL.cyan, speed: 3, life: 0.2, dir: ang, spread: 0.6, grav: 0 });
    this.audio.shoot(0.9 + Math.random() * 0.2);
  }

  _addScore(n, x, z, color = '#ffe600') {
    const gained = Math.round(n * this.combo);
    this.score += gained;
    if (x !== undefined) this.fx.floatText('+' + gained, x, 2.5, z, color, 0.8);
  }

  _bumpCombo() {
    this.killStreak++;
    this.comboTimer = 1.6;
    this.combo = Math.min(8, 1 + Math.floor(this.killStreak / 3));
  }

  _killEnemy(e, idx) {
    this.fx.explosion(e.x, e.baseY, e.z, e.def.color, e.radius * 0.7);
    this.audio.explosion(e.radius > 1.5);
    this.world.cheer(0.12);
    this._bumpCombo();
    this._addScore(e.score, e.x, e.z, '#ffe600');
    // drop XP coins (count by enemy size)
    const coinN = e.type === 'tank' ? 4 : e.type === 'miner' ? 3 : e.type === 'swarm' ? 1 : 2;
    this._dropCoins(e.x, e.z, coinN);
    this._stats.kills++;
    e.dispose(this.scene);
    this.enemies.splice(idx, 1);
  }

  _dropCoins(x, z, n) {
    for (let i = 0; i < n; i++) this.coins.push(new Coin(this.scene, x, z, 1));
  }

  // ---- roguelike XP / level-up ----
  addXP(v) {
    const p = this.player;
    p.xp += v;
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext;
      p.level += 1;
      p.xpNext = 6 + (p.level - 1) * 5;
      this._levelQueue += 1;
    }
    if (this._levelQueue > 0 && this.state === 'playing') this._openLevelUp();
  }

  _openLevelUp() {
    this.state = 'levelup';
    document.getElementById('pauseBtn').style.display = 'none';
    // pick up to 3 distinct upgrades that aren't maxed out
    const pool = UPGRADES.filter(u => !(u.max && u.max(this.player)));
    const picks = [];
    while (picks.length < 3 && pool.length) picks.push(pool.splice((Math.random() * pool.length) | 0, 1)[0]);
    this.audio.levelUp();
    this.ui.showCards(picks, this.player.level, (i) => this._pickUpgrade(picks[i]));
  }

  _pickUpgrade(u) {
    if (u) { this._stats.upgrades++; u.apply(this.player); this.audio.pickup(); this.ui.toast((this.ui.lang === 'ru' ? u.ru : u.en)[0], u.color); }
    this._levelQueue -= 1;
    this.ui.hide('levelup');
    if (this._levelQueue > 0) this._openLevelUp();   // more pending level-ups
    else this.state = 'playing';
    if (this.state === 'playing') document.getElementById('pauseBtn').style.display = 'flex';
  }

  _applyPickup(kind) {
    const p = this.player;
    this.audio.pickup();
    switch (kind) {
      case 'hp': p.hp = Math.min(p.maxHp, p.hp + 35); break;
      case 'dmg': p.damage += 4; break;
      case 'multi': p.multishot = Math.min(4, p.multishot + 1); break;
      case 'speed': p.speed = Math.min(24, p.speed + 1.5); break;
      case 'fire': p.fireRate = Math.max(0.085, p.fireRate * 0.88); break;
      case 'shield': p.maxShield = Math.max(p.maxShield, 60); p.shield = p.maxShield; break;
      case 'nuke': this._nuke(); break;
    }
    this.ui.toast(this.ui.pk(kind), '#' + this._kindColor(kind).toString(16).padStart(6, '0'));
    this.audio.levelUp();
  }
  _kindColor(k) {
    return { hp: COL.green, dmg: COL.red, multi: COL.cyan, speed: COL.yellow, fire: COL.orange, shield: COL.blue, nuke: COL.magenta }[k] || COL.yellow;
  }

  _nuke() {
    this.fx.ring(this.player.x, 0.5, this.player.z, COL.magenta, ARENA * 1.4, 0.8);
    this.fx.addShake(0.8);
    this.audio.explosion(true);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.takeDamage(80)) this._killEnemy(e, i);
    }
    if (this.boss) this.boss.takeDamage(300);
  }

  // ---------------- main update ----------------
  update(dt) {
    this.world.updateAmbient(this.t);

    if (this.state !== 'playing') {
      // still animate zones & fx subtly for menu polish
      for (const z of this.zones) z.animate(this.t);
      this.fx.update(dt);
      return;
    }

    const p = this.player;
    p.update(dt, this.input, this.t);

    // ---- aim + firing ----
    this._updateAim();
    this._playerFire();

    // ---- combo timer ----
    if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0) { this.combo = 1; this.killStreak = 0; } }

    // ---- wave management ----
    if (!this.waveActive && !this.bossActive) {
      this.interWaveTimer -= dt;
      if (this.interWaveTimer <= 0) this._startWave();
    }
    // continuous enemy pressure during normal waves (capped alive count)
    // after wave 5 (first boss) density ramps up ~1.5×
    if (this.waveActive && !this.bossActive) {
      const postBossBonus = this.wave >= 6 ? Math.floor((this.wave - 5) * 1.5) : 0;
      const maxAlive = Math.min(9 + this.wave + postBossBonus, 30);
      this._spawnTimer -= dt;
      if (this._spawnTimer <= 0 && this.enemies.length < maxAlive) {
        this.spawnEnemy(this._randEnemyType(this.wave), undefined, undefined, this._hpScale);
        // faster spawn cadence after first boss
        const baseRate = this.wave >= 6 ? 0.9 : 1.2;
        this._spawnTimer = Math.max(0.32, baseRate - this.wave * 0.03);
      }
    }

    // ---- enemies ----
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.update(dt, this.t, p, this);
      // contact with player
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < e.radius + 1.0) {
        if (p.takeDamage(e.contact)) { this._hurtFx(); }
        else if (p.invuln > 0.55) this._hurtFx();
        // knockback enemy
        const a = Math.atan2(e.x - p.x, e.z - p.z);
        e.x += Math.sin(a) * 1.5; e.z += Math.cos(a) * 1.5;
        if (e.type === 'swarm' || e.type === 'charger') { if (e.takeDamage(9999)) this._killEnemy(e, i); }
      }
    }

    // ---- boss ----
    if (this.boss) {
      this.boss.update(dt, this.t, p, this);
      this.ui.bossBar(true, this.boss.hp / this.boss.maxHp, this.ui.t('boss') + ' · TIER ' + this.boss.tier);
      const d = Math.hypot(this.boss.x - p.x, this.boss.z - p.z);
      if (d < this.boss.radius + 1.2) { if (p.takeDamage(16 + this.boss.tier * 5)) this._hurtFx(); else this._hurtFx(); }
      if (!this.boss.alive) this._defeatBoss();
    }

    // ---- friendly bullets ----
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.update(dt);
      this.fx.trail(b.x, b.y, b.z, COL.cyan);
      let consumed = false;
      // vs enemies — generous aim-assist radius so you don't need pixel-perfect aim
      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (Math.hypot(b.x - e.x, b.z - e.z) < e.radius + b.radius + HIT_ASSIST) {
          this.fx.burst(b.x, b.y, b.z, 5, { color: COL.cyan, speed: 4, life: 0.3 });
          if (e.takeDamage(b.damage)) this._killEnemy(e, j);
          else this.audio.hit();
          if (b.pierce > 0) b.pierce--; else consumed = true;
          break;
        }
      }
      // vs mines — bullets shoot mines (detonate them at a safe distance)
      if (!consumed) {
        for (let j = this.mines.length - 1; j >= 0; j--) {
          const m = this.mines[j];
          if (Math.hypot(b.x - m.x, b.z - m.z) < 1.0 + b.radius) {
            m.detonated = true; m.alive = false;   // mine-loop handles the blast/fx
            this.fx.burst(b.x, b.y, b.z, 5, { color: COL.orange, speed: 4, life: 0.3 });
            consumed = true;
            break;
          }
        }
      }
      // vs boss
      if (!consumed && this.boss && this.boss.alive) {
        if (Math.hypot(b.x - this.boss.x, b.z - this.boss.z) < this.boss.radius + b.radius) {
          this.fx.burst(b.x, b.y + 1, b.z, 6, { color: COL.orange, speed: 5, life: 0.3 });
          this.boss.takeDamage(b.damage);
          this.audio.hit();
          this._addScore(5, undefined);
          if (b.pierce > 0) b.pierce--; else consumed = true;
          if (!this.boss.alive) this._defeatBoss();
        }
      }
      if (consumed || !b.alive) { b.dispose(this.scene); this.bullets.splice(i, 1); }
    }

    // ---- enemy bullets ----
    for (let i = this.eBullets.length - 1; i >= 0; i--) {
      const b = this.eBullets[i];
      b.update(dt);
      if (Math.hypot(b.x - p.x, b.z - p.z) < b.radius + 0.9) {
        if (p.takeDamage(b.damage)) this._hurtFx(); else this._hurtFx();
        this.fx.burst(b.x, b.y, b.z, 6, { color: COL.red, speed: 4, life: 0.3 });
        b.alive = false;
      }
      if (!b.alive) { b.dispose(this.scene); this.eBullets.splice(i, 1); }
    }

    // ---- pickups ----
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.update(dt, this.t);
      if (Math.hypot(pk.x - p.x, pk.z - p.z) < 1.6) {
        this.fx.burst(pk.x, 1, pk.z, 12, { color: pk.mesh.userData.color, speed: 5, life: 0.5 });
        this._applyPickup(pk.kind);
        pk.alive = false;
      }
      if (!pk.alive) { pk.dispose(this.scene); this.pickups.splice(i, 1); }
    }

    // ---- mines ----
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.update(dt, this.t, p);
      if (!m.alive) {
        if (m.detonated) {
          this.fx.explosion(m.x, 0.4, m.z, COL.red, 1.6);
          this.audio.explosion(false);
          this.fx.ring(m.x, 0.3, m.z, COL.orange, m.blastR * 2, 0.5);
          if (Math.hypot(m.x - p.x, m.z - p.z) < m.blastR) { if (p.takeDamage(m.damage)) this._hurtFx(); else this._hurtFx(); }
          // mines can also damage enemies caught in the blast
          for (let j = this.enemies.length - 1; j >= 0; j--) {
            const e = this.enemies[j];
            if (Math.hypot(e.x - m.x, e.z - m.z) < m.blastR) { if (e.takeDamage(40)) this._killEnemy(e, j); }
          }
        }
        m.dispose(this.scene); this.mines.splice(i, 1);
      }
    }

    // ---- coins (XP) ----
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.update(dt, this.t, p, p.magnetRadius);
      if (!c.alive) {
        if (c.collected) { this.addXP(c.value); this.fx.burst(p.x, 1, p.z, 3, { color: 0xffe24a, speed: 2, life: 0.25 }); if (Math.random() < 0.4) this.audio.pickup(); }
        c.dispose(this.scene); this.coins.splice(i, 1);
      }
    }

    // ---- zones ----
    this._updateZones(dt);

    // ---- player death ----
    if (!p.alive && this.state === 'playing') this.gameOver();

    // track session peak values continuously (combo resets when timer expires)
    if (this.combo > this._stats.maxCombo) this._stats.maxCombo = this.combo;
    if (p.level > this._stats.maxLevel) this._stats.maxLevel = p.level;

    this.fx.update(dt);
    this.ui.setHUD({
      hp: p.hp, maxHp: p.maxHp, shield: p.shield, maxShield: p.maxShield,
      score: this.score, wave: this.wave, combo: this.combo, comboTimer: this.comboTimer,
      level: p.level, xp: p.xp, xpNext: p.xpNext,
      objective: this.bossActive ? null : { done: this.zonesDone, need: this.zonesNeeded }
    });
  }

  _hurtFx() {
    this.fx.addShake(0.35);
    this.audio.playerHurt();
    document.getElementById('damageVignette').classList.remove('vig-anim');
    void document.getElementById('damageVignette').offsetWidth;
    document.getElementById('damageVignette').classList.add('vig-anim');
  }

  _updateZones(dt) {
    const p = this.player;
    let activeCap = 0;   // highest progress among zones being actively captured right now
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.animate(this.t);
      if (z.captured) continue;
      const inside = Math.hypot(p.x - z.x, p.z - z.z) < z.radius;
      // enemies inside contest the zone
      let enemyInside = false;
      for (const e of this.enemies) if (Math.hypot(e.x - z.x, e.z - z.z) < z.radius) { enemyInside = true; break; }
      z.contested = enemyInside && inside;

      if (inside && !enemyInside) {
        const prev = z.progress;
        z.progress = Math.min(1, z.progress + dt / 3.2);
        z.updateArc();
        z.setColor(COL.cyan);
        if (Math.floor(prev * 8) !== Math.floor(z.progress * 8)) this.audio.captureTick(z.progress);
        if (z.progress >= 1) {
          this._captureZone(z, i);
        } else {
          activeCap = Math.max(activeCap, z.progress);  // only count while actively capturing
        }
      } else if (inside && enemyInside) {
        z.setColor(COL.orange);
      } else {
        // slowly decay if abandoned
        z.progress = Math.max(0, z.progress - dt * 0.15);
        z.updateArc();
        z.setColor(COL.cyan);
      }
    }
    // drive the capture bell layer in music
    this.audio.setCaptureProgress(activeCap);
  }

  _captureZone(z, i) {
    z.captured = true;
    this._stats.zones++;
    this.audio.capture();
    this.fx.ring(z.x, 0.3, z.z, COL.cyan, z.radius * 2.2, 0.7);
    this.fx.burst(z.x, 1, z.z, 30, { color: COL.cyan, speed: 8, up: 6, life: 0.9 });
    this.fx.addShake(0.3);
    this.world.cheer(0.8);
    const bonus = 500 + this.wave * 100;
    this._addScore(bonus, z.x, z.z, '#00ffc8');
    z.dispose();
    this.zones.splice(i, 1);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 12);
    // capturing rewards a burst of XP coins
    this._dropCoins(z.x, z.z, 6);

    // count toward the wave objective
    this.zonesDone++;
    if (this.waveActive && this.zonesDone >= this.zonesNeeded) {
      this.ui.banner(this.ui.t('captured') + bonus, '#00ffc8');
      this._completeWave();
    } else {
      this.ui.banner(this.ui.t('captured') + bonus, '#00ffc8',
        (this.ui.lang === 'ru' ? 'Зон: ' : 'Zones: ') + this.zonesDone + '/' + this.zonesNeeded);
      this._topUpZones(18);   // refill far from player (no camping)
    }
  }

  _defeatBoss() {
    const b = this.boss;
    // capture everything BEFORE dispose
    const bx = b.x, bz = b.z, bscore = b.score, btier = b.tier;

    // only ONE big explosion right now (avoid same-frame audio spike)
    this.audio.explosion(true);
    // stagger the visual explosions — no heavy work in frame 0
    for (let k = 0; k < 5; k++) {
      setTimeout(() => {
        if (!this.player || !this.player.alive) return;
        this.fx.explosion(bx + (Math.random() - 0.5) * 6, 1 + Math.random() * 3, bz + (Math.random() - 0.5) * 6, COL.orange, 1.4);
      }, 180 + k * 160);
    }

    this.fx.ring(bx, 0.5, bz, COL.magenta, ARENA * 1.5, 1.2);
    this.fx.addShake(1.0);
    this.world.cheer(1);
    this._addScore(bscore, bx, bz, '#ff2da6');
    this.ui.banner(this.ui.t('bossDown'), '#ff2da6', '+' + Math.round(bscore * this.combo));
    this._stats.bosses++;

    // XP coins — start later so the frame isn't jammed at t=0
    for (let i = 0; i < 4; i++) {
      setTimeout(() => {
        if (this.state === 'playing' || this.state === 'levelup')
          this._dropCoins(bx + (Math.random() - 0.5) * 8, bz + (Math.random() - 0.5) * 8, 3);
      }, 900 + i * 200);
    }

    // slow-mo just briefly
    this.timeScale = 0.4; this._slowmoTimer = 0.8;

    b.dispose(this.scene); this.boss = null;
    this.bossActive = false;
    this.waveActive = false;
    this.interWaveTimer = 2.5;     // was 4 → at timeScale 0.4 real wait ≈ 2s not 11s
    this.world.setBloom(0.5);
    this.ui.bossBar(false);

    // weather: 1=rain 2=snow 3=wind 4=storm
    // tier saved above so it's always a valid number after dispose
    const stage = Math.min(4, btier);
    // defer setWeather one frame so it doesn't coincide with dispose work
    setTimeout(() => this.world.setWeather(stage), 50);
    const weatherNames = this.ui.lang === 'ru'
      ? { 1: '🌧 ПОШЁЛ ДОЖДЬ', 2: '❄ ПОШЁЛ СНЕГ', 3: '💨 ПОДНЯЛСЯ ВЕТЕР', 4: '⚡ НАЧАЛАСЬ ГРОЗА' }
      : { 1: '🌧 RAIN', 2: '❄ SNOW', 3: '💨 WIND', 4: '⚡ STORM' };
    if (weatherNames[stage]) setTimeout(() => this.ui.toast(weatherNames[stage], '#9fc0ff'), 1600);
  }

  // ---------------- loop ----------------
  _loop(now) {
    requestAnimationFrame((tt) => this._loop(tt));
    let dt = (now - this._last) / 1000;
    this._last = now;
    dt = Math.min(dt, 0.05);
    this.t += dt;

    // pause handling
    if (this.input.consumePause() && (this.state === 'playing' || this.state === 'paused')) this.togglePause();

    this.input.update();

    // slow-mo recovery
    if (this._slowmoTimer > 0) {
      this._slowmoTimer -= dt;
      if (this._slowmoTimer <= 0) this.timeScale = 1;
    } else if (this.state === 'gameover') {
      // keep slow
    } else {
      this.timeScale += (1 - this.timeScale) * Math.min(1, dt * 4);
    }

    const sdt = dt * this.timeScale;
    if (this.state === 'playing' || this.state === 'gameover') this.update(sdt);
    else this.update(0); // menus: animate world via update(0) path

    // camera follow + shake
    if (this.player && this.state !== 'menu') {
      this.world.followPlayer(this.player.x, this.player.z, dt);   // playing / paused / levelup / gameover
    } else {
      this.world.menuOrbit(this.t);   // cinematic orbit behind menus
    }
    this.fx.applyShake(this.world.camera, this.world.camBase);

    this.world.render();
  }

  _onResize() {
    const vp = window.visualViewport;
    // Use multiple fallbacks — some iOS builds report wrong values
    let W = vp ? vp.width  : 0;
    let H = vp ? vp.height : 0;
    if (!W || !H) { W = window.innerWidth;  H = window.innerHeight; }
    if (!W || !H) { W = document.documentElement.clientWidth; H = document.documentElement.clientHeight; }
    W = Math.round(W); H = Math.round(H);
    if (!W || !H) return;   // still bad — skip this tick

    const ox = (vp && isFinite(vp.offsetLeft)) ? Math.round(vp.offsetLeft) : 0;
    const oy = (vp && isFinite(vp.offsetTop))  ? Math.round(vp.offsetTop)  : 0;

    // Position + size the canvas to exactly fill the visible area
    const c = this.renderer.domElement;
    c.style.left   = ox + 'px';
    c.style.top    = oy + 'px';
    c.style.width  = W  + 'px';
    c.style.height = H  + 'px';

    // Resize Three.js renderer & camera
    this.world.resizeTo(W, H);
  }
}

// boot
window.addEventListener('DOMContentLoaded', () => {
  try {
    window.__game = new Game();
    document.getElementById('loading').style.display = 'none';
  } catch (err) {
    console.error(err);
    const l = document.getElementById('loading');
    if (l) l.innerHTML = '<div style="color:#ff5555;padding:20px;font-family:monospace">WebGL init failed:<br>' + err.message + '</div>';
  }
});
