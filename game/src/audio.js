// Synthesized WebAudio: radial engine, slipstream, gate chimes, cargo thump, stall horn.
// Everything is generated; the game ships no audio files and makes no network requests.
export class SoundBank {
  constructor() { this.ctx = null; this.muted = false; }
  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(ctx.destination);
      // Engine: two detuned saws through a lowpass, pitch follows RPM.
      this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 420;
      this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
      this.engFilter.connect(this.engGain); this.engGain.connect(this.master);
      this.osc = [0, 7].map((detune) => {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 55; o.detune.value = detune;
        o.connect(this.engFilter); o.start(); return o;
      });
      // Wind: filtered noise, gain follows airspeed.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.windSrc = ctx.createBufferSource(); this.windSrc.buffer = buf; this.windSrc.loop = true;
      this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 700;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      this.windSrc.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);
      this.windSrc.start();
    } catch { this.ctx = null; }
  }
  update(throttle, speed, stalled) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 52 + throttle * 128 + speed * 0.35;
    for (const o of this.osc) o.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engFilter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
    this.engGain.gain.setTargetAtTime(this.muted ? 0 : 0.035 + throttle * 0.075, t, 0.1);
    this.windGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.11, speed * 0.0016), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(480 + speed * 14, t, 0.2);
    if (stalled && !this.muted && (!this.lastHorn || t - this.lastHorn > 0.55)) {
      this.lastHorn = t; this.tone(880, 0.16, 'square', 0.045);
    }
  }
  tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  gate(combo) { this.tone(660 + combo * 60, 0.22, 'sine', 0.14); this.tone(990 + combo * 60, 0.3, 'sine', 0.11, null, 0.07); }
  drop() { this.tone(300, 0.35, 'sine', 0.1, 90); }
  thump(good) { this.tone(good ? 180 : 90, 0.3, 'triangle', 0.16, 50); if (good) this.tone(784, 0.25, 'sine', 0.1, null, 0.08); }
  fanfare() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.13, null, i * 0.13)); }
  click() { this.tone(1200, 0.05, 'sine', 0.05); }
}
