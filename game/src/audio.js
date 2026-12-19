// audio.js — every sound in Skyhaven is synthesised live with
// WebAudio: no files, no network. A puttering engine whose pitch
// follows the throttle, wind that rises with airspeed, a bright
// two-note chime for each ring (rising with your streak), a soft
// thump for a greased landing, and a sad crunch when it goes wrong.
// The context is only created after a user gesture (browser rule),
// and M mutes the master gain.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineNodes = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC();
    } catch {
      return false;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    // a touch of space so chimes feel outdoors
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    this.startEngine();
    this.startWind();
    return true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
    }
  }

  // --- continuous voices ----------------------------------------------------
  startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 55;
    const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = 28;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 2.2;
    const gain = ctx.createGain(); gain.gain.value = 0;
    // putter: amplitude wobble at firing rate
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 27;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.35;
    const putter = ctx.createGain(); putter.gain.value = 0.75;
    lfo.connect(lfoGain).connect(putter.gain);
    osc.connect(filter); sub.connect(filter);
    filter.connect(putter).connect(gain).connect(this.master);
    osc.start(); sub.start(); lfo.start();
    this.engineNodes = { osc, sub, filter, gain, lfo };
  }

  startWind() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {           // pinkish noise
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 700; filter.Q.value = 0.55;
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    this.windNodes = { filter, gain };
  }

  // Called every frame while flying.
  update(throttle, speed, airborne, running) {
    if (!this.ctx || !this.engineNodes) return;
    const t = this.ctx.currentTime;
    const e = this.engineNodes;
    const rpm = running ? 52 + throttle * 96 : 0;
    e.osc.frequency.setTargetAtTime(Math.max(30, rpm), t, 0.08);
    e.sub.frequency.setTargetAtTime(Math.max(15, rpm * 0.5), t, 0.08);
    e.lfo.frequency.setTargetAtTime(18 + throttle * 34, t, 0.1);
    e.filter.frequency.setTargetAtTime(320 + throttle * 1150, t, 0.1);
    e.gain.gain.setTargetAtTime(running ? 0.028 + throttle * 0.075 : 0, t, 0.12);
    const w = this.windNodes;
    const windAmt = airborne ? Math.min(0.16, Math.max(0, (speed - 24)) * 0.0032) : 0;
    w.gain.gain.setTargetAtTime(windAmt, t, 0.25);
    w.filter.frequency.setTargetAtTime(480 + speed * 13, t, 0.25);
  }

  stopEngine() {
    if (!this.ctx || !this.engineNodes) return;
    const t = this.ctx.currentTime;
    this.engineNodes.gain.gain.setTargetAtTime(0, t, 0.3);
    this.windNodes.gain.gain.setTargetAtTime(0, t, 0.3);
  }

  // --- one-shots --------------------------------------------------------------
  tone(freq, dur, { type = 'sine', gain = 0.16, at = 0, slideTo = null } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noiseBurst(dur, { gain = 0.3, freq = 900, q = 0.7, at = 0, type = 'lowpass' } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + at;
    const len = Math.ceil(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  click() { this.tone(880, 0.07, { type: 'triangle', gain: 0.08 }); }
  ring(streak = 0, centred = false) {
    const base = 659.25 * Math.pow(2, Math.min(streak, 9) / 12); // E5 climbing
    this.tone(base, 0.34, { type: 'sine', gain: 0.20 });
    this.tone(base * 1.5, 0.42, { type: 'sine', gain: 0.16, at: 0.07 });
    if (centred) this.tone(base * 2, 0.55, { type: 'triangle', gain: 0.14, at: 0.15 });
    this.noiseBurst(0.18, { gain: 0.05, freq: 5200, type: 'highpass' });
  }
  miss() { this.tone(233, 0.3, { type: 'triangle', gain: 0.12, slideTo: 174 }); }
  stallHorn(on) {
    if (on && !this._hornAt) {
      this._hornAt = true;
      this.tone(392, 0.16, { type: 'square', gain: 0.045 });
      setTimeout(() => { this._hornAt = false; }, 420);
    }
  }
  touchdown(gentle) {
    this.noiseBurst(gentle ? 0.16 : 0.34, { gain: gentle ? 0.14 : 0.3, freq: 380 });
    if (gentle) { this.tone(523.25, 0.3, { gain: 0.12, at: 0.05 }); this.tone(783.99, 0.45, { gain: 0.12, at: 0.16 }); }
  }
  crash() {
    this.noiseBurst(0.8, { gain: 0.5, freq: 520 });
    this.noiseBurst(0.5, { gain: 0.3, freq: 180, at: 0.06 });
    this.tone(96, 0.9, { type: 'sine', gain: 0.34, slideTo: 38 });
    this.stopEngine();
  }
  fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.tone(f, 0.5, { type: 'triangle', gain: 0.16, at: i * 0.15 });
      this.tone(f / 2, 0.5, { type: 'sine', gain: 0.08, at: i * 0.15 });
    });
  }
  timeout() {
    this.tone(440, 0.35, { type: 'triangle', gain: 0.14 });
    this.tone(349.23, 0.35, { type: 'triangle', gain: 0.14, at: 0.3 });
    this.tone(261.63, 0.7, { type: 'triangle', gain: 0.14, at: 0.6 });
  }
}
