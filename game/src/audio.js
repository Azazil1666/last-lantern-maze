// audio.js — every sound in LAST LANTERN, synthesised live.
//
// No audio assets: footsteps, sparks, keys, doors, bells, flares, the cut
// thread, the King's heartbeat — all WebAudio oscillators and filtered
// noise, so the game ships as pure code. The AudioContext is created lazily
// on the first user gesture (unlock()), as browsers require; until then,
// and in any environment without WebAudio (headless screenshots included),
// every method is a safe no-op.

const MASTER_GAIN = 0.5;

export class LanternAudio {
  constructor() {
    this.ctx = null; // AudioContext, created in unlock()
    this.master = null; // master GainNode everything routes through
    this.muted = false;
    this._noiseBuffer = null; // shared 1s white-noise buffer
    this._lastStepAt = 0; // step() throttle
    this._stepFlip = false; // alternate footstep pitch left/right
    this._nextHeartbeatAt = 0; // kingNear() pulse scheduling
  }

  // Create/resume the AudioContext. Call from a user-gesture handler
  // (keydown, pointerdown, button click). Safe to call repeatedly, and
  // safe where AudioContext does not exist.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC =
      typeof window !== 'undefined' &&
      (window.AudioContext || window.webkitAudioContext);
    if (!AC) return false;
    try {
      this.ctx = new AC();
    } catch {
      this.ctx = null;
      return false;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_GAIN;
    this.master.connect(this.ctx.destination);
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      // Short ramp instead of a hard cut, to avoid a click.
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_GAIN, t, 0.02);
    }
  }

  // --- building blocks ------------------------------------------------------

  _ready() {
    return !!(this.ctx && this.master && !this.muted);
  }

  // One oscillator voice with an exponential decay envelope.
  // opts: { freq, freqEnd, type, dur, gain, delay, attack }
  _tone({ freq, freqEnd = null, type = 'sine', dur = 0.2, gain = 0.2, delay = 0, attack = 0.005 }) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
    }
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  _noise() {
    if (!this._noiseBuffer) {
      const ctx = this.ctx;
      const len = ctx.sampleRate; // 1 second
      this._noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this._noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    return src;
  }

  // Filtered noise burst. opts: { dur, gain, filterType, freq, freqEnd, q, delay }
  _noiseBurst({ dur = 0.15, gain = 0.15, filterType = 'lowpass', freq = 800, freqEnd = null, q = 0.8, delay = 0 }) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = this._noise();
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    }
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // --- game sounds ------------------------------------------------------------

  // Soft footstep tap. Throttled internally; call it every frame while the
  // player moves and it will pace itself. Alternates pitch per foot.
  step() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this._lastStepAt < 0.21) return;
    this._lastStepAt = now;
    this._stepFlip = !this._stepFlip;
    this._noiseBurst({
      dur: 0.07,
      gain: 0.05,
      filterType: 'lowpass',
      freq: this._stepFlip ? 420 : 340,
    });
  }

  // Spark pickup: a bright two-note chime, light coming back.
  spark() {
    this._tone({ freq: 1318, type: 'sine', dur: 0.16, gain: 0.16 });
    this._tone({ freq: 1975, type: 'sine', dur: 0.24, gain: 0.14, delay: 0.06 });
  }

  // Key pickup: small metallic clink.
  key() {
    this._tone({ freq: 880, type: 'triangle', dur: 0.1, gain: 0.16 });
    this._tone({ freq: 1318, type: 'square', dur: 0.14, gain: 0.05, delay: 0.07 });
    this._noiseBurst({ dur: 0.05, gain: 0.04, filterType: 'highpass', freq: 4000 });
  }

  // Key-door opening: low creak and rumble. The bell() that follows it is
  // a separate call, so the player hears cause and consequence apart.
  door() {
    this._tone({ freq: 96, freqEnd: 58, type: 'sawtooth', dur: 0.7, gain: 0.1, attack: 0.06 });
    this._noiseBurst({ dur: 0.7, gain: 0.07, filterType: 'lowpass', freq: 300, freqEnd: 120 });
  }

  // The key-door bell: inharmonic partials with a long decay, the sound
  // that pulls the Bellwraith (and tells the player exactly what they did).
  bell() {
    const base = 659; // E5-ish, cuts through the dark
    const partials = [
      [1.0, 0.22, 2.6],
      [2.02, 0.12, 1.9],
      [2.74, 0.08, 1.3],
      [3.76, 0.05, 0.9],
      [5.4, 0.025, 0.5],
    ];
    for (const [ratio, gain, dur] of partials) {
      this._tone({ freq: base * ratio, type: 'sine', dur, gain, attack: 0.002 });
    }
    this._noiseBurst({ dur: 0.04, gain: 0.06, filterType: 'highpass', freq: 3000 });
  }

  // Flare: a swell of breath and light, bandpass sweeping up.
  flare() {
    this._noiseBurst({
      dur: 0.9,
      gain: 0.14,
      filterType: 'bandpass',
      freq: 400,
      freqEnd: 2400,
      q: 1.4,
    });
    this._tone({ freq: 523, freqEnd: 784, type: 'sine', dur: 0.8, gain: 0.07, attack: 0.12 });
  }

  // Cutting the thread: a snip, then the golden line falling away.
  cut() {
    this._noiseBurst({ dur: 0.06, gain: 0.16, filterType: 'highpass', freq: 2500 });
    this._tone({ freq: 1568, freqEnd: 294, type: 'sine', dur: 0.45, gain: 0.12, delay: 0.03 });
  }

  // Caught: a dissonant low cluster swells and the light goes out.
  caught() {
    this._tone({ freq: 110, type: 'sawtooth', dur: 1.1, gain: 0.16, attack: 0.04 });
    this._tone({ freq: 116.5, type: 'sawtooth', dur: 1.1, gain: 0.16, attack: 0.04 });
    this._tone({ freq: 55, freqEnd: 38, type: 'sine', dur: 1.3, gain: 0.3, attack: 0.02 });
    this._noiseBurst({ dur: 0.5, gain: 0.1, filterType: 'lowpass', freq: 900, freqEnd: 100 });
  }

  // Level clear: a warm rising arpeggio, the finish that lands.
  clear() {
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    notes.forEach((freq, i) => {
      this._tone({ freq, type: 'triangle', dur: 0.55, gain: 0.16, delay: i * 0.11, attack: 0.01 });
    });
    this._tone({ freq: 261.6, type: 'sine', dur: 1.0, gain: 0.1, delay: 0.33, attack: 0.03 });
  }

  // The King's heartbeat. Call every frame with intensity 0..1 (see
  // kingDanger in thread.js); pulses pace themselves — slow and faint when
  // he is far, fast and loud when he is on the thread behind you.
  // Intensity 0 (or muted / no context) is silence.
  kingNear(intensity) {
    if (!this._ready() || !(intensity > 0)) return;
    const now = this.ctx.currentTime;
    if (now < this._nextHeartbeatAt) return;
    const clamped = Math.min(1, intensity);
    const interval = 1.15 - 0.7 * clamped; // 1.15s far -> 0.45s close
    this._nextHeartbeatAt = now + interval;
    const gain = 0.06 + 0.3 * clamped;
    // Lub-dub: two low thumps, the second softer and slightly higher.
    this._tone({ freq: 58, freqEnd: 42, type: 'sine', dur: 0.16, gain, attack: 0.008 });
    this._tone({
      freq: 52,
      freqEnd: 40,
      type: 'sine',
      dur: 0.13,
      gain: gain * 0.65,
      delay: 0.16,
      attack: 0.008,
    });
  }
}
