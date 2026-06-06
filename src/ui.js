// ============================================================
//  CYBER ZONE 3D — UI: localization, HUD, menus, leaderboard
// ============================================================

const STR = {
  ru: {
    title: 'CYBER ZONE',
    subtitle: 'Захватывай неоновые зоны, стоя внутри них.\nЦель и стреляй вручную, отбивайся от волн врагов и боссов.\nДобро пожаловать на кибер-арену!',
    start: '▶ НАЧАТЬ ИГРУ',
    howto: 'КАК ИГРАТЬ',
    controls: 'ПК: WASD / стрелки — движение, мышь — прицел, ЛКМ (зажать) — огонь.\nТелефон: левый джойстик — движение, правый — прицел и огонь (зажми и веди).\nСтой в неоновой зоне, чтобы захватить её. Берегись мин от минёров!',
    leaderboard: '🏆 ТАБЛИЦА ЛИДЕРОВ',
    back: '← НАЗАД',
    settings: '⚙ НАСТРОЙКИ',
    music: 'Музыка',
    sound: 'Звуки',
    quality: 'Качество',
    pause: 'ПАУЗА',
    resume: '▶ ПРОДОЛЖИТЬ',
    restart: '↻ ЗАНОВО',
    menu: '☰ В МЕНЮ',
    gameOver: 'ИГРА ОКОНЧЕНА',
    victory: 'ЗОНА ЗАЧИЩЕНА!',
    yourScore: 'ВАШ СЧЁТ',
    newRecord: '✦ НОВЫЙ РЕКОРД! ✦',
    enterName: 'ВВЕДИ ИМЯ:',
    nameLabel: 'ИМЯ:',
    save: 'СОХРАНИТЬ',
    wave: 'ВОЛНА',
    zone: 'ЗОНА',
    levelUpTitle: 'УРОВЕНЬ',
    chooseUpgrade: 'Выбери улучшение',
    boss: '⚠  БОСС  ⚠',
    captured: 'ЗОНА ЗАХВАЧЕНА  +',
    combo: 'КОМБО',
    on: 'ВКЛ', off: 'ВЫКЛ',
    noScores: '— рекордов пока нет —',
    tapStart: 'нажми чтобы начать',
    bossDown: 'БОСС УНИЧТОЖЕН',
    fullscreen: '⛶ ПОЛНЫЙ ЭКРАН', exitFullscreen: '⊡ СВЕРНУТЬ',
    statKills: 'УБИТО', statBosses: 'БОССОВ', statZones: 'ЗОН',
    statTime: 'ВРЕМЯ', statLevel: 'УРОВЕНЬ', statCombo: 'МАХ КОМБО',
    pickups: {
      hp: '+ЗДОРОВЬЕ', dmg: 'УРОН↑', multi: 'МУЛЬТИВЫСТРЕЛ', speed: 'СКОРОСТЬ↑',
      fire: 'СКОРОСТРЕЛЬНОСТЬ↑', shield: 'ЩИТ', nuke: 'ЗАЧИСТКА!'
    }
  },
  en: {
    title: 'CYBER ZONE',
    subtitle: 'Capture neon zones by standing inside them.\nAim and fire manually, survive waves of enemies and bosses.\nWelcome to the cyber arena!',
    start: '▶ START GAME',
    howto: 'HOW TO PLAY',
    controls: 'PC: WASD / arrows — move, mouse — aim, hold LMB — fire.\nMobile: left stick — move, right stick — aim & fire (hold and drag).\nStand in a neon zone to capture it. Watch out for miner mines!',
    leaderboard: '🏆 LEADERBOARD',
    back: '← BACK',
    settings: '⚙ SETTINGS',
    music: 'Music',
    sound: 'Sound',
    quality: 'Quality',
    pause: 'PAUSED',
    resume: '▶ RESUME',
    restart: '↻ RESTART',
    menu: '☰ MENU',
    gameOver: 'GAME OVER',
    victory: 'ZONE CLEARED!',
    yourScore: 'YOUR SCORE',
    newRecord: '✦ NEW RECORD! ✦',
    enterName: 'ENTER NAME:',
    nameLabel: 'NAME:',
    save: 'SAVE',
    wave: 'WAVE',
    zone: 'ZONE',
    levelUpTitle: 'LEVEL',
    chooseUpgrade: 'Choose an upgrade',
    boss: '⚠  BOSS  ⚠',
    captured: 'ZONE CAPTURED  +',
    combo: 'COMBO',
    on: 'ON', off: 'OFF',
    noScores: '— no scores yet —',
    tapStart: 'tap to start',
    bossDown: 'BOSS DESTROYED',
    fullscreen: '⛶ FULLSCREEN', exitFullscreen: '⊡ EXIT FULL',
    statKills: 'KILLS', statBosses: 'BOSSES', statZones: 'ZONES',
    statTime: 'TIME', statLevel: 'LEVEL', statCombo: 'MAX COMBO',
    pickups: {
      hp: '+HEALTH', dmg: 'DAMAGE↑', multi: 'MULTI-SHOT', speed: 'SPEED↑',
      fire: 'FIRE RATE↑', shield: 'SHIELD', nuke: 'NUKE!'
    }
  }
};

export class UI {
  constructor() {
    this.lang = (navigator.language || 'en').toLowerCase().startsWith('ru') ? 'ru' : 'en';
    this.$ = (id) => document.getElementById(id);
    this.bestScore = this._loadBest();
    this.playerName = this._loadName();
  }

  _loadName() { try { return localStorage.getItem('cz3d_name') || ''; } catch { return ''; } }
  setName(n) {
    this.playerName = (n || '').slice(0, 8).toUpperCase();
    try { localStorage.setItem('cz3d_name', this.playerName); } catch {}
  }

  applyQualityBtn(level) {
    const el = this.$('toggleQuality');
    if (!el) return;
    const hi = level === 'high';
    el.textContent = (this.lang === 'ru' ? 'Графика: ' : 'Graphics: ') + (hi ? (this.lang === 'ru' ? '⭐ ВЫСОКАЯ' : '⭐ HIGH') : (this.lang === 'ru' ? '⚡ НИЗКАЯ' : '⚡ LOW'));
    el.style.borderColor = hi ? 'var(--cyan)' : 'var(--orange)';
    el.style.color       = hi ? 'var(--cyan)' : 'var(--orange)';
  }

  t(key) { return STR[this.lang][key]; }
  pk(kind) { return STR[this.lang].pickups[kind] || kind; }

  setLang(l) { this.lang = l; this.applyStatic(); }
  toggleLang() { this.setLang(this.lang === 'ru' ? 'en' : 'ru'); }

  applyStatic() {
    const set = (id, txt) => { const e = this.$(id); if (e) e.textContent = txt; };
    set('menuTitle', this.t('title'));
    this.$('menuSubtitle').innerHTML = this.t('subtitle').replace(/\n/g, '<br>');
    set('btnStart', this.t('start'));
    set('btnLeaderboard', this.t('leaderboard'));
    set('btnHowto', this.t('howto'));
    set('howtoTitle', this.t('howto'));
    this.$('howtoText').innerHTML = this.t('controls').replace(/\n/g, '<br>');
    set('lbTitle', this.t('leaderboard'));
    set('lbBack', this.t('back'));
    set('howtoBack', this.t('back'));
    set('pauseTitle', '⏸ ' + this.t('pause'));
    set('btnResume', this.t('resume'));
    set('btnRestartPause', this.t('restart'));
    set('btnMenuPause', this.t('menu'));
    set('settingsTitle', this.t('settings'));
    set('lblMusic', this.t('music'));
    set('lblSound', this.t('sound'));
    set('lblQuality', this.t('quality'));
    set('goTitle', this.t('gameOver'));
    set('goScoreLabel', this.t('yourScore'));
    set('btnRestartGo', this.t('restart'));
    set('btnMenuGo', this.t('menu'));
    set('langBtn', this.lang === 'ru' ? 'EN' : 'RU');
    try { this.applyQualityBtn(localStorage.getItem('cz3d_quality') || 'low'); } catch {}
    set('menuNameLabel', this.t('nameLabel'));
    // stat grid labels (refreshed on lang change)
    set('lblStatKills',  this.t('statKills'));
    set('lblStatBosses', this.t('statBosses'));
    set('lblStatZones',  this.t('statZones'));
    set('lblStatTime',   this.t('statTime'));
    set('lblStatLevel',  this.t('statLevel'));
    set('lblStatCombo',  this.t('statCombo'));
    const nameInput = this.$('menuName');
    if (nameInput && this.playerName) nameInput.value = this.playerName;
    this.renderLeaderboard();
  }

  // ---------- screens ----------
  show(id) { this.$(id).classList.add('show'); }
  hide(id) { this.$(id).classList.remove('show'); }
  hideAll() {
    ['menu', 'pauseScreen', 'gameOverScreen', 'leaderboardScreen', 'howtoScreen', 'levelup'].forEach(id => this.hide(id));
  }

  // ---------- HUD ----------
  setHUD(state) {
    const hpPct = Math.max(0, state.hp / state.maxHp * 100);
    this.$('hpFill').style.width = hpPct + '%';
    this.$('hpFill').style.background = hpPct > 50 ? 'linear-gradient(90deg,#00ffc8,#4dff88)' :
      hpPct > 25 ? 'linear-gradient(90deg,#ffaa00,#ffe600)' : 'linear-gradient(90deg,#ff3b3b,#ff2da6)';
    const shEl = this.$('shieldFill');
    if (state.maxShield > 0) {
      this.$('shieldBar').style.display = 'block';
      shEl.style.width = Math.max(0, state.shield / state.maxShield * 100) + '%';
    } else {
      this.$('shieldBar').style.display = 'none';
    }
    this.$('hudScore').textContent = state.score.toLocaleString() + ' PTS';
    this.$('hudWave').textContent = this.t('wave') + ' ' + state.wave;
    this.$('hudBest').textContent = '★ ' + Math.max(this.bestScore, state.score).toLocaleString();
    // XP bar + level
    if (state.level !== undefined) {
      this.$('lvlBadge').textContent = 'LV ' + state.level;
      this.$('xpFill').style.width = Math.min(100, (state.xp / state.xpNext) * 100) + '%';
    }
    // zone objective
    const obj = this.$('hudObjective');
    if (state.objective) {
      obj.style.display = 'block';
      obj.textContent = '◈ ' + (this.lang === 'ru' ? 'ЗОНЫ ' : 'ZONES ') + state.objective.done + '/' + state.objective.need;
    } else { obj.style.display = 'none'; }
    // combo
    if (state.combo > 1) {
      this.$('comboBox').style.display = 'block';
      this.$('comboVal').textContent = 'x' + state.combo;
      this.$('comboBox').style.opacity = Math.min(1, state.comboTimer / 1.2);
    } else {
      this.$('comboBox').style.display = 'none';
    }
  }

  // ---------- level-up cards ----------
  showCards(cards, level, onPick) {
    this.$('levelupTitle').textContent = this.t('levelUpTitle') + ' ' + level;
    this.$('levelupSub').textContent = this.t('chooseUpgrade');
    const row = this.$('cardRow');
    row.innerHTML = '';
    cards.forEach((c, i) => {
      const txt = this.lang === 'ru' ? c.ru : c.en;
      const el = document.createElement('div');
      el.className = 'card';
      el.style.borderColor = c.color;
      const iconHtml = c.iconImg
        ? `<img class="c-icon-img" src="${c.iconImg}" alt="">`
        : `<div class="c-icon" style="color:${c.color}">${c.icon}</div>`;
      el.innerHTML =
        iconHtml +
        `<div class="c-title" style="color:${c.color}">${txt[0]}</div>` +
        `<div class="c-desc">${txt[1]}</div>`;
      el.addEventListener('click', () => onPick(i));
      row.appendChild(el);
    });
    this.show('levelup');
  }

  banner(text, color = '#00ffc8', sub = '') {
    const b = this.$('banner');
    b.innerHTML = `<div class="banner-main" style="color:${color};text-shadow:0 0 16px ${color}">${text}</div>` +
      (sub ? `<div class="banner-sub">${sub}</div>` : '');
    b.classList.remove('banner-anim'); void b.offsetWidth; b.classList.add('banner-anim');
  }

  bossBar(show, ratio = 1, name = '') {
    const el = this.$('bossBar');
    el.style.display = show ? 'block' : 'none';
    if (show) {
      this.$('bossFill').style.width = (ratio * 100) + '%';
      this.$('bossName').textContent = name;
    }
  }

  toast(text, color = '#ffe600') {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    el.style.color = color;
    el.style.textShadow = `0 0 12px ${color}`;
    this.$('toasts').appendChild(el);
    setTimeout(() => el.classList.add('toast-out'), 1100);
    setTimeout(() => el.remove(), 1700);
  }

  // ---------- session results ----------
  showStats(stats) {
    const S = STR[this.lang];
    const fmt = s => { const m = Math.floor(s / 60); return m + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
    const set = (id, val) => { const e = this.$(id); if (e) e.textContent = val; };
    set('statKills',  stats.kills);
    set('statBosses', stats.bosses);
    set('statZones',  stats.zones);
    set('statTime',   fmt(stats.timeAlive));
    set('statLevel',  stats.maxLevel);
    set('statCombo',  '×' + stats.maxCombo);
    // refresh labels (in case lang changed since last game)
    set('lblStatKills',  S.statKills);
    set('lblStatBosses', S.statBosses);
    set('lblStatZones',  S.statZones);
    set('lblStatTime',   S.statTime);
    set('lblStatLevel',  S.statLevel);
    set('lblStatCombo',  S.statCombo);
  }

  // ---------- leaderboard ----------
  _loadBest() {
    try { return parseInt(localStorage.getItem('cz3d_best') || '0', 10) || 0; } catch { return 0; }
  }
  _loadScores() {
    try { return JSON.parse(localStorage.getItem('cz3d_scores') || '[]'); } catch { return []; }
  }
  _saveScores(s) {
    try { localStorage.setItem('cz3d_scores', JSON.stringify(s)); } catch {}
  }
  isHighScore(score) {
    const s = this._loadScores();
    return s.length < 10 || score > (s[s.length - 1]?.score || 0);
  }
  addScore(name, score, wave) {
    const s = this._loadScores();
    s.push({ name: (name || this.playerName || 'ACE').slice(0, 8).toUpperCase(), score, wave });
    s.sort((a, b) => b.score - a.score);
    const top = s.slice(0, 10);
    this._saveScores(top);
    if (score > this.bestScore) { this.bestScore = score; try { localStorage.setItem('cz3d_best', String(score)); } catch {} }
    this.renderLeaderboard();
  }
  renderLeaderboard() {
    const el = this.$('lbList');
    if (!el) return;
    const s = this._loadScores();
    if (!s.length) { el.innerHTML = `<div class="lb-empty">${this.t('noScores')}</div>`; return; }
    el.innerHTML = s.map((r, i) => {
      const medal = ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;
      return `<div class="lb-row${i === 0 ? ' lb-first' : ''}"><span class="lb-rank">${medal}</span><span class="lb-name">${r.name}</span><span class="lb-score">${r.score.toLocaleString()}</span></div>`;
    }).join('');
  }
}
