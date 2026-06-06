// ============================================================
//  CYBER ZONE 3D — Input
//  Desktop : WASD move + mouse aim + hold LMB to fire
//  Mobile  : left joystick = move, right joystick = aim & fire
// ============================================================

export class Input {
  constructor(domElement) {
    this.el = domElement;
    this.keys = {};
    this.move = { x: 0, y: 0 };          // movement vector (-1..1)
    this.aim = { x: 0, y: 1, active: false }; // aim direction vector (world x/z)
    this.firing = false;
    this.mouseNDC = { x: 0, y: -0.3 };   // normalized device coords for raycast
    this.mouseValid = false;
    this.aimMode = 'mouse';              // 'mouse' | 'stick'
    this.pausePressed = false;

    this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

    this._moveId = null;
    this._aimId = null;
    this._moveBase = { x: 0, y: 0 };
    this._aimBase = { x: 0, y: 0 };

    window.addEventListener('keydown', (e) => this._onKey(e, true));
    window.addEventListener('keyup', (e) => this._onKey(e, false));

    this._setupMouse();
    this._setupTouch();
  }

  _onKey(e, down) {
    const k = e.key.toLowerCase();
    this.keys[k] = down;
    if (down && (k === 'escape' || k === 'p')) this.pausePressed = true;
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && e.preventDefault) e.preventDefault();
  }

  consumePause() { const p = this.pausePressed; this.pausePressed = false; return p; }

  // -------- Mouse (desktop) --------
  _setupMouse() {
    const onMove = (e) => {
      this.aimMode = 'mouse';
      this.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.mouseValid = true;
      const ch = document.getElementById('crosshair');
      if (ch) { ch.style.left = e.clientX + 'px'; ch.style.top = e.clientY + 'px'; ch.style.display = 'block'; }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mousedown', (e) => { if (e.button === 0) this.firing = true; });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.firing = false; });
    window.addEventListener('blur', () => { this.firing = false; });
  }

  update() {
    // keyboard movement
    let kx = 0, ky = 0;
    if (this.keys['w'] || this.keys['arrowup'] || this.keys['ц']) ky -= 1;
    if (this.keys['s'] || this.keys['arrowdown'] || this.keys['ы']) ky += 1;
    if (this.keys['a'] || this.keys['arrowleft'] || this.keys['ф']) kx -= 1;
    if (this.keys['d'] || this.keys['arrowright'] || this.keys['в']) kx += 1;
    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky) || 1;
      this.move.x = kx / len; this.move.y = ky / len;
    } else if (this._moveId === null) {
      this.move.x = 0; this.move.y = 0;
    }
  }

  // -------- Touch: dual virtual joysticks --------
  _setupTouch() {
    const joyL = document.getElementById('joystick');
    const knobL = document.getElementById('joyKnob');
    const joyR = document.getElementById('joystickR');
    const knobR = document.getElementById('joyKnobR');
    if (!joyL || !joyR) return;
    const R = 60;

    const place = (joy, t) => {
      const W = window.innerWidth, H = window.innerHeight;
      // clamp so the 140×140 circle never goes off any screen edge
      const safeB = 20; // extra margin for home-indicator safe area
      const x = Math.max(0, Math.min(t.clientX - 70, W - 140));
      const y = Math.max(0, Math.min(t.clientY - 70, H - 140 - safeB));
      joy.style.display = 'block';
      joy.style.left = x + 'px';
      joy.style.top  = y + 'px';
    };

    const start = (e) => {
      for (const t of e.changedTouches) {
        const left = t.clientX < window.innerWidth * 0.5;
        if (left && this._moveId === null) {
          this._moveId = t.identifier;
          this._moveBase = { x: t.clientX, y: t.clientY };
          place(joyL, t); knobL.style.transform = 'translate(0,0)';
        } else if (!left && this._aimId === null) {
          this._aimId = t.identifier;
          this._aimBase = { x: t.clientX, y: t.clientY };
          place(joyR, t); knobR.style.transform = 'translate(0,0)';
          this.aimMode = 'stick'; this.firing = true; this.aim.active = true;
        }
      }
      if (e.cancelable) e.preventDefault();
    };

    const move = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._moveId) {
          const dx = t.clientX - this._moveBase.x, dy = t.clientY - this._moveBase.y;
          const d = Math.min(Math.hypot(dx, dy), R), a = Math.atan2(dy, dx);
          const kx = Math.cos(a) * d, ky = Math.sin(a) * d;
          knobL.style.transform = `translate(${kx}px,${ky}px)`;
          this.move.x = kx / R; this.move.y = ky / R;
        } else if (t.identifier === this._aimId) {
          const dx = t.clientX - this._aimBase.x, dy = t.clientY - this._aimBase.y;
          const d = Math.min(Math.hypot(dx, dy), R), a = Math.atan2(dy, dx);
          const kx = Math.cos(a) * d, ky = Math.sin(a) * d;
          knobR.style.transform = `translate(${kx}px,${ky}px)`;
          if (d > 8) { this.aim.x = Math.cos(a); this.aim.y = Math.sin(a); }
        }
      }
      if (e.cancelable) e.preventDefault();
    };

    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._moveId) {
          this._moveId = null; this.move.x = 0; this.move.y = 0; joyL.style.display = 'none';
        } else if (t.identifier === this._aimId) {
          this._aimId = null; this.firing = false; this.aim.active = false; joyR.style.display = 'none';
        }
      }
    };

    this.el.addEventListener('touchstart', start, { passive: false });
    this.el.addEventListener('touchmove', move, { passive: false });
    this.el.addEventListener('touchend', end, { passive: false });
    this.el.addEventListener('touchcancel', end, { passive: false });
  }
}
