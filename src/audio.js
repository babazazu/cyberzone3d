// ============================================================
//  CYBER ZONE 3D — Procedural Audio Engine
//  Fully synthesized music + SFX via the Web Audio API.
//  No external files: every sound is generated at runtime.
// ============================================================

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.enabled = true;
    this.musicEnabled = true;
    this.started = false;
    this.intensity = 0;          // 0..1 — drives music energy (boss = 1)
    this._intensityTarget = 0;
    this._captureProgress = 0;   // 0..1 — active zone-capture progress → bell layer
    this._step = 0;
    this._nextNoteTime = 0;
    this._tempo = 124;           // BPM
    this._schedulerTimer = null;
    this._reverb = null;
    this._musicMuteUntil = 0;
  }

  // Must be called from a user gesture.
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(ctx.destination);

    // gentle limiter to keep things from clipping during chaos
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 24;
    comp.ratio.value = 12;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    comp.connect(this.master);
    this._comp = comp;

    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.55;
    this.musicGain.connect(comp);

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0.85;
    this.sfxGain.connect(comp);

    // simple algorithmic reverb (impulse response) for sfx depth
    this._reverb = ctx.createConvolver();
    this._reverb.buffer = this._makeImpulse(1.6, 2.2);
    const revGain = ctx.createGain();
    revGain.gain.value = 0.25;
    this._reverb.connect(revGain);
    revGain.connect(comp);
    this._revSend = revGain;

    // shared white-noise buffer — reused by every noise SFX (no per-call allocation)
    const nlen = ctx.sampleRate * 2;
    this._noise = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const nd = this._noise.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;

    // tempo-synced stereo delay for the lead (adds space/groove)
    const spb = 60 / this._tempo;            // seconds per beat
    this._delay = ctx.createDelay(1.0);
    this._delay.delayTime.value = spb * 0.75; // dotted-eighth feel
    const fb = ctx.createGain(); fb.gain.value = 0.34;
    const wet = ctx.createGain(); wet.gain.value = 0.3;
    this._delay.connect(fb); fb.connect(this._delay);
    this._delay.connect(wet); wet.connect(this.musicGain);
    this._delaySend = this._delay;

    // gentle master EQ for a warmer, fuller mix
    const lowShelf = ctx.createBiquadFilter(); lowShelf.type = 'lowshelf'; lowShelf.frequency.value = 180; lowShelf.gain.value = 3;
    const highShelf = ctx.createBiquadFilter(); highShelf.type = 'highshelf'; highShelf.frequency.value = 6000; highShelf.gain.value = 2.5;
    this.musicGain.disconnect();
    this.musicGain.connect(lowShelf); lowShelf.connect(highShelf); highShelf.connect(comp);
    this.musicGain.gain.value = 0.6;
  }

  _noiseSrc() {
    const s = this.ctx.createBufferSource();
    s.buffer = this._noise;
    s.loop = true;
    return s;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  _makeImpulse(duration, decay) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = rate * duration;
    const buf = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const data = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  setIntensity(v) { this._intensityTarget = Math.max(0, Math.min(1, v)); }
  // Call every frame with highest active-capture zone progress (0 = no capture happening)
  setCaptureProgress(p) { this._captureProgress = Math.max(0, Math.min(1, p)); }
  setMusicEnabled(on) {
    this.musicEnabled = on;
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(on ? 0.55 : 0.0001, this.ctx.currentTime, 0.2);
  }
  setSfxEnabled(on) {
    this.enabled = on;
    if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(on ? 0.85 : 0.0001, this.ctx.currentTime, 0.1);
  }

  // ---------- MUSIC : a generative synthwave sequencer ----------
  startMusic() {
    if (!this.ctx || this.started) return;
    this.started = true;
    this._nextNoteTime = this.ctx.currentTime + 0.1;
    this._step = 0;
    this._schedule();
  }

  stopMusic() {
    this.started = false;
    if (this._schedulerTimer) { clearTimeout(this._schedulerTimer); this._schedulerTimer = null; }
  }

  _schedule() {
    if (!this.started) return;
    const ctx = this.ctx;
    // ease intensity
    this.intensity += (this._intensityTarget - this.intensity) * 0.05;
    const secPerStep = (60 / this._tempo) / 4; // 16th notes
    while (this._nextNoteTime < ctx.currentTime + 0.2) {
      this._playStep(this._step, this._nextNoteTime);
      this._nextNoteTime += secPerStep;
      this._step = (this._step + 1) % 64;
    }
    this._schedulerTimer = setTimeout(() => this._schedule(), 40);
  }

  // Minor-key synthwave: A minor pentatonic-ish progression
  _playStep(step, t) {
    if (!this.musicEnabled) return;
    const I = this.intensity;
    const s16 = step % 16;
    const bar = Math.floor(step / 16);

    // chord roots cycling Am - F - C - G  (semitones from A2)
    const roots = [57, 53, 60, 55]; // MIDI: A3 F3 C4 G3
    const root = roots[bar % 4];

    // --- Kick (four-on-the-floor) ---
    if (s16 % 4 === 0) this._kick(t, 0.9);
    // extra kick when intense
    if (I > 0.5 && (s16 === 10 || s16 === 14)) this._kick(t, 0.5);

    // --- Snare / clap on 2 & 4 ---
    if (s16 === 4 || s16 === 12) this._snare(t, 0.6 + I * 0.3);

    // --- Hi-hats ---
    if (s16 % 2 === 0) this._hat(t, 0.18 + I * 0.12, false);
    if (I > 0.35 && s16 % 2 === 1) this._hat(t, 0.1, false);
    if (s16 % 8 === 6) this._hat(t, 0.3, true);

    // --- Bass line (driving offbeat) ---
    if (s16 % 2 === 0) {
      const bassNote = root - 12 + ([0, 0, 7, 0, 0, 12, 7, 0][(s16 / 2) | 0] || 0);
      this._bass(this._mtof(bassNote), t, secPerStepDur(this._tempo) * 1.6, 0.5 + I * 0.2);
    }

    // --- Arp / lead (only when intensity rises) ---
    if (I > 0.18) {
      const scale = [0, 3, 5, 7, 10, 12]; // minor pentatonic + octave
      const idx = (step * 3 + bar) % scale.length;
      const lead = root + 12 + scale[idx];
      if (s16 % 2 === 0 || I > 0.6) {
        this._lead(this._mtof(lead), t, secPerStepDur(this._tempo) * (I > 0.6 ? 0.9 : 1.4), 0.12 + I * 0.18);
      }
    }

    // --- Pad swell every bar ---
    if (s16 === 0) {
      this._pad(this._mtof(root), t, secPerStepDur(this._tempo) * 14, 0.06 + I * 0.05);
      this._pad(this._mtof(root + 7), t, secPerStepDur(this._tempo) * 14, 0.05 + I * 0.04);
    }

    // --- Capture layer: bell arpeggio rises as zone capture builds ---
    if (this._captureProgress > 0.05) {
      const capScale = [0, 4, 7, 11, 12];   // major-7th arpeggio — bright & hopeful
      const capFreq = this._mtof(root + 24 + capScale[Math.floor(step / 2) % capScale.length]);
      const capGain = this._captureProgress * 0.11;
      // denser bell ticking as capture nears completion
      if (s16 % 4 === 0 || (this._captureProgress > 0.5 && s16 % 2 === 0)) {
        this._bell(capFreq, t, capGain);
      }
    }

    // --- Combat stabs: rhythmic brass-like accents kick in at high intensity ---
    if (I > 0.62 && (s16 === 2 || s16 === 10)) {
      this._stab(this._mtof(root + (bar % 2 === 0 ? 0 : 3)), t, 0.03 + (I - 0.62) * 0.07);
    }
  }

  _mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  _kick(t, g) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const ga = ctx.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    ga.gain.setValueAtTime(g, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(ga); ga.connect(this.musicGain);
    o.start(t); o.stop(t + 0.24);
  }

  _snare(t, g) {
    const ctx = this.ctx;
    const noise = this._noiseSrc();
    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass'; bp.frequency.value = 1200;
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(g * 0.5, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    noise.connect(bp); bp.connect(ga); ga.connect(this.musicGain);
    noise.start(t); noise.stop(t + 0.18);
  }

  _hat(t, g, open) {
    const ctx = this.ctx;
    const dur = open ? 0.18 : 0.05;
    const noise = this._noiseSrc();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 7000;
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(g, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + dur);
    noise.connect(hp); hp.connect(ga); ga.connect(this.musicGain);
    noise.start(t); noise.stop(t + dur + 0.02);
  }

  _bass(freq, t, dur, g) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    // sub-oscillator one octave down for weight
    const sub = ctx.createOscillator();
    sub.type = 'sine'; sub.frequency.value = freq * 0.5;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(380 + this.intensity * 1000, t);
    lp.Q.value = 7;
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.0001, t);
    ga.gain.linearRampToValueAtTime(g, t + 0.012);
    ga.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(lp);
    const subGa = ctx.createGain(); subGa.gain.value = 0.5; sub.connect(subGa); subGa.connect(ga);
    lp.connect(ga); ga.connect(this.musicGain);
    o.start(t); sub.start(t); o.stop(t + dur + 0.02); sub.stop(t + dur + 0.02);
  }

  _lead(freq, t, dur, g) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = freq * 1.006;
    // vibrato for a more expressive lead
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.5;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = freq * 0.01;
    lfo.connect(lfoGain); lfoGain.connect(o.frequency); lfoGain.connect(o2.frequency);
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.0001, t);
    ga.gain.linearRampToValueAtTime(g, t + 0.01);
    ga.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2800; lp.Q.value = 2;
    o.connect(lp); o2.connect(lp); lp.connect(ga);
    ga.connect(this.musicGain);
    const revS = ctx.createGain(); revS.gain.value = 0.35; ga.connect(revS); revS.connect(this._reverb);
    const dlyS = ctx.createGain(); dlyS.gain.value = 0.5; ga.connect(dlyS); if (this._delaySend) dlyS.connect(this._delaySend);
    lfo.start(t); o.start(t); o2.start(t);
    lfo.stop(t + dur + 0.02); o.stop(t + dur + 0.02); o2.stop(t + dur + 0.02);
  }

  _pad(freq, t, dur, g) {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 0.8;
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.0001, t);
    ga.gain.linearRampToValueAtTime(g, t + 1.8);
    ga.gain.linearRampToValueAtTime(0.0001, t + dur);
    // three detuned voices for a lush analog pad
    const detunes = [0.99, 1.0, 1.011];
    const oscs = detunes.map(d => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq * d; o.connect(lp); o.start(t); o.stop(t + dur); return o; });
    lp.connect(ga); ga.connect(this.musicGain);
    const revS = ctx.createGain(); revS.gain.value = 0.3; ga.connect(revS); revS.connect(this._reverb);
  }

  // ---------- Dynamic layers ----------

  // Soft metallic bell — used for capture arpeggios (2 oscillators + reverb send)
  _bell(freq, t, g) {
    if (!this.musicEnabled) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq * 2.01;
    const ga = ctx.createGain(); const dur = 0.2;
    ga.gain.setValueAtTime(0.0001, t);
    ga.gain.linearRampToValueAtTime(g, t + 0.007);
    ga.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(ga); o2.connect(ga); ga.connect(this.musicGain);
    const rev = ctx.createGain(); rev.gain.value = 0.5; ga.connect(rev); rev.connect(this._reverb);
    o.start(t); o2.start(t); o.stop(t + dur + 0.01); o2.stop(t + dur + 0.01);
  }

  // Short chord stab — sawtooth triad, used for high-intensity combat accents
  _stab(freq, t, g) {
    if (!this.musicEnabled) return;
    const ctx = this.ctx;
    [1, 1.26, 1.5].forEach(r => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq * r;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      const ga = ctx.createGain();
      ga.gain.setValueAtTime(g, t); ga.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      o.connect(lp); lp.connect(ga); ga.connect(this.musicGain);
      o.start(t); o.stop(t + 0.09);
    });
  }

  // ---------- SFX ----------
  _now() { return this.ctx ? this.ctx.currentTime : 0; }

  shoot(pitch = 1) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(900 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(180 * pitch, t + 0.09);
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.22, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300;
    o.connect(hp); hp.connect(ga); ga.connect(this.sfxGain);
    o.start(t); o.stop(t + 0.11);
  }

  enemyShoot() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.16);
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.14, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(ga); ga.connect(this.sfxGain);
    o.start(t); o.stop(t + 0.2);
  }

  explosion(big = false) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const dur = big ? 0.7 : 0.35;
    const noise = this._noiseSrc();   // fade handled by the gain envelope below
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(big ? 1800 : 1200, t);
    lp.frequency.exponentialRampToValueAtTime(80, t + dur);
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(big ? 0.9 : 0.5, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + dur);
    noise.connect(lp); lp.connect(ga); ga.connect(this.sfxGain);
    const send = ctx.createGain(); send.gain.value = 0.5; ga.connect(send); send.connect(this._reverb);
    // sub thump
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(big ? 120 : 90, t);
    o.frequency.exponentialRampToValueAtTime(30, t + dur * 0.8);
    const og = ctx.createGain();
    og.gain.setValueAtTime(big ? 0.8 : 0.4, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.8);
    o.connect(og); og.connect(this.sfxGain);
    noise.start(t); noise.stop(t + dur);
    o.start(t); o.stop(t + dur);
  }

  hit() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(400, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.18, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(ga); ga.connect(this.sfxGain);
    o.start(t); o.stop(t + 0.11);
  }

  playerHurt() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(300, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.3);
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.4, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    o.connect(lp); lp.connect(ga); ga.connect(this.sfxGain);
    o.start(t); o.stop(t + 0.34);
  }

  pickup() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [0, 0.07, 0.14].forEach((dt, i) => {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = 520 * Math.pow(1.26, i);
      const ga = ctx.createGain();
      ga.gain.setValueAtTime(0.0001, t + dt);
      ga.gain.linearRampToValueAtTime(0.2, t + dt + 0.01);
      ga.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.12);
      o.connect(ga); ga.connect(this.sfxGain);
      o.start(t + dt); o.stop(t + dt + 0.14);
    });
  }

  capture() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [0, 0.1, 0.2, 0.32].forEach((dt, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 440 * Math.pow(1.335, i);
      const ga = ctx.createGain();
      ga.gain.setValueAtTime(0.0001, t + dt);
      ga.gain.linearRampToValueAtTime(0.22, t + dt + 0.02);
      ga.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.25);
      const send = ctx.createGain(); send.gain.value = 0.5;
      o.connect(ga); ga.connect(this.sfxGain); ga.connect(send); send.connect(this._reverb);
      o.start(t + dt); o.stop(t + dt + 0.28);
    });
  }

  captureTick(progress) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 600 + progress * 600;
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.12, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(ga); ga.connect(this.sfxGain);
    o.start(t); o.stop(t + 0.09);
  }

  bossWarn() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(110, t + i * 0.35);
      o.frequency.linearRampToValueAtTime(180, t + i * 0.35 + 0.3);
      const ga = ctx.createGain();
      ga.gain.setValueAtTime(0.0001, t + i * 0.35);
      ga.gain.linearRampToValueAtTime(0.4, t + i * 0.35 + 0.05);
      ga.gain.exponentialRampToValueAtTime(0.001, t + i * 0.35 + 0.32);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
      o.connect(lp); lp.connect(ga); ga.connect(this.sfxGain);
      const send = ctx.createGain(); send.gain.value = 0.6; ga.connect(send); send.connect(this._reverb);
      o.start(t + i * 0.35); o.stop(t + i * 0.35 + 0.34);
    }
  }

  thunder() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const dur = 1.4;
    const noise = this._noiseSrc();   // fade handled by the gain envelope below
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(400, t);
    lp.frequency.exponentialRampToValueAtTime(60, t + dur);
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.001, t);
    ga.gain.linearRampToValueAtTime(0.7, t + 0.05);   // initial crack
    ga.gain.exponentialRampToValueAtTime(0.25, t + 0.3);
    ga.gain.exponentialRampToValueAtTime(0.001, t + dur); // rumble tail
    noise.connect(lp); lp.connect(ga); ga.connect(this.sfxGain);
    const send = ctx.createGain(); send.gain.value = 0.6; ga.connect(send); send.connect(this._reverb);
    noise.start(t); noise.stop(t + dur);
  }

  uiClick() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square'; o.frequency.value = 660;
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(0.12, t);
    ga.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(ga); ga.connect(this.sfxGain);
    o.start(t); o.stop(t + 0.07);
  }

  levelUp() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [0, 0.12, 0.24, 0.36, 0.5].forEach((dt, i) => {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = 392 * Math.pow(1.26, i);
      const ga = ctx.createGain();
      ga.gain.setValueAtTime(0.0001, t + dt);
      ga.gain.linearRampToValueAtTime(0.2, t + dt + 0.02);
      ga.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.3);
      o.connect(ga); ga.connect(this.sfxGain);
      o.start(t + dt); o.stop(t + dt + 0.32);
    });
  }

  gameOver() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [0, 0.2, 0.4].forEach((dt, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(330 / (i + 1), t + dt);
      o.frequency.exponentialRampToValueAtTime(80 / (i + 1), t + dt + 0.5);
      const ga = ctx.createGain();
      ga.gain.setValueAtTime(0.3, t + dt);
      ga.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.6);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 800;
      o.connect(lp); lp.connect(ga); ga.connect(this.sfxGain);
      o.start(t + dt); o.stop(t + dt + 0.62);
    });
  }
}

function secPerStepDur(tempo) { return (60 / tempo) / 4; }
