/** Tiny procedural sound engine (WebAudio) — gunfire, explosions, beeps, siren, horde. */
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.lastShot = 0; }
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.7;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // recorded samples supplied by the user (served from /public/audio)
    this.samples = {};
    this.active = 0;
    const load = (name, url) => fetch(url).then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b)).then((buf) => { this.samples[name] = buf; if (name === 'siren' && this.wantSiren) this.siren(true); }).catch(() => {});
    load('explosion', '/audio/explosion.mp3');
    load('siren', '/audio/siren.mp3');
  }
  /** play a recorded sample with gain / pitch / delay; capped concurrency so big battles don't clip */
  _sample(name, { gain = 1, rate = 1, when = 0, loop = false } = {}) {
    const buf = this.samples[name];
    if (!buf || this.muted) return null;
    if (!loop && this.active > 10) return null;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf; src.playbackRate.value = rate; src.loop = loop;
    g.gain.value = gain; src.connect(g); g.connect(this.master);
    src.start(c.currentTime + when);
    if (!loop) { this.active++; src.onended = () => { this.active--; }; }
    return { src, g };
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.7; }
  _noise(dur, freq, q, gain, decay, type = 'lowpass', when = 0) {
    const c = this.ctx, t = c.currentTime + when;
    const src = c.createBufferSource(); src.buffer = this.noise; src.playbackRate.value = 0.6 + Math.random() * 0.8;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur);
    return f;
  }
  shot(dist = 50) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShot < 0.035) return; // cap the rate: the wall becomes a continuous crackle
    this.lastShot = now;
    const g = Math.min(0.5, 12 / (dist + 10)) * (0.5 + Math.random() * 0.5);
    this._noise(0.25, 2500 + Math.random() * 2000, 0.7, g, 0.12, 'bandpass');
    this._noise(0.3, 400, 1, g * 0.8, 0.18);
  }
  boom(scale = 1, dist = 200) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime;
    const delay = Math.min(1.5, dist / 343); // sound arrives after the flash
    const g = Math.min(1.4, (scale * 80) / (dist + 40));
    if (this.samples.explosion) {
      const rate = Math.max(0.55, 1.15 - scale * 0.07) * (0.92 + Math.random() * 0.16);
      this._sample('explosion', { gain: Math.min(1.6, g * 1.3), rate, when: delay });
    } else {
      const f = this._noise(4, 900, 0.8, g, 1.5 + scale * 0.5, 'lowpass', delay);
      f.frequency.setValueAtTime(1800, t + delay); f.frequency.exponentialRampToValueAtTime(80, t + delay + 2.5);
    }
    // sub-bass thump
    const o = c.createOscillator(); o.type = 'sine';
    const og = c.createGain();
    o.frequency.setValueAtTime(70, t + delay); o.frequency.exponentialRampToValueAtTime(25, t + delay + 1.2);
    og.gain.setValueAtTime(g * 1.2, t + delay); og.gain.exponentialRampToValueAtTime(0.0001, t + delay + 1.6);
    o.connect(og); og.connect(this.master); o.start(t + delay); o.stop(t + delay + 1.7);
    // debris rattle
    for (let k = 0; k < 6 * scale; k++) this._noise(0.2, 3000, 2, g * 0.08, 0.1, 'bandpass', delay + 0.4 + Math.random() * 2);
  }
  beep() {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.value = 1450; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.13);
  }
  siren(on) {
    if (!this.ctx) return;
    this.wantSiren = on;
    if (on && !this.sir && this.samples.siren) {
      const s = this._sample('siren', { gain: 0, loop: true });
      if (s) { s.g.gain.setTargetAtTime(0.55, this.ctx.currentTime, 1.2); this.sir = { o: s.src, lfo: null, g: s.g }; }
      return;
    }
    if (on && !this.sir) {
      const c = this.ctx, o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = 520; lfo.frequency.value = 0.35; lg.gain.value = 230;
      lfo.connect(lg); lg.connect(o.frequency);
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
      g.gain.value = 0.05; o.connect(f); f.connect(g); g.connect(this.master); o.start(); lfo.start();
      this.sir = { o, lfo, g };
    } else if (!on && this.sir) { this.sir.o.stop(); if (this.sir.lfo) this.sir.lfo.stop(); this.sir = null; }
  }
  horde(level) {
    if (!this.ctx) return;
    if (!this.hd) {
      const c = this.ctx, src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 260; f.Q.value = 3;
      const g = c.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      this.hd = { g, f };
    }
    this.hd.g.gain.setTargetAtTime(Math.min(0.25, level), this.ctx.currentTime, 0.5);
    this.hd.f.frequency.setTargetAtTime(220 + Math.sin(this.ctx.currentTime * 0.7) * 40, this.ctx.currentTime, 0.3);
  }
  stopAll() { this.siren(false); if (this.hd) this.hd.g.gain.value = 0; }
}
