/**
 * Playful procedural Web Audio API synthesizer for Frostbell Plow.
 * Zero external audio assets; unlocks cleanly on first user gesture.
 */

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous loop nodes (muted smoothly when paused / idle)
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private snowFilter: BiquadFilterNode | null = null;
  private snowGain: GainNode | null = null;

  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  private muted = false;
  private paused = false;
  private unlocked = false;
  private lastCrunchTime = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    this.syncMasterGain();
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.silenceLoops();
    }
  }

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // 2-second soft pink-ish noise buffer shared by snow scrape & drift whoosh
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.22) * 1.15;
      }
      this.noiseBuffer = buffer;

      this.initContinuousLoops(ctx, master, buffer);
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    } catch {
      // Ignore Web Audio failures in restricted environments
    }
  }

  private initContinuousLoops(ctx: AudioContext, master: GainNode, buffer: AudioBuffer): void {
    // 1. Cozy low-rumble truck purr
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 170;
    engineFilter.Q.value = 1.4;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;

    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    oscA.frequency.value = 54;

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.value = 27;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.28;

    oscA.connect(engineFilter);
    oscB.connect(subGain);
    subGain.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    oscA.start();
    oscB.start();

    this.engineOscA = oscA;
    this.engineOscB = oscB;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;

    // 2. Crisp snow plow scrape
    const snowSrc = ctx.createBufferSource();
    snowSrc.buffer = buffer;
    snowSrc.loop = true;

    const snowFilter = ctx.createBiquadFilter();
    snowFilter.type = 'bandpass';
    snowFilter.frequency.value = 1150;
    snowFilter.Q.value = 0.9;

    const snowGain = ctx.createGain();
    snowGain.gain.value = 0;

    snowSrc.connect(snowFilter);
    snowFilter.connect(snowGain);
    snowGain.connect(master);
    snowSrc.start();

    this.snowFilter = snowFilter;
    this.snowGain = snowGain;

    // 3. Playful tire slide / drift whoosh
    const driftSrc = ctx.createBufferSource();
    driftSrc.buffer = buffer;
    driftSrc.loop = true;

    const driftFilter = ctx.createBiquadFilter();
    driftFilter.type = 'bandpass';
    driftFilter.frequency.value = 620;
    driftFilter.Q.value = 2.6;

    const driftGain = ctx.createGain();
    driftGain.gain.value = 0;

    driftSrc.connect(driftFilter);
    driftFilter.connect(driftGain);
    driftGain.connect(master);
    driftSrc.start();

    this.driftFilter = driftFilter;
    this.driftGain = driftGain;
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, now, 0.03);
  }

  silenceLoops(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.04);
    this.snowGain?.gain.setTargetAtTime(0, now, 0.04);
    this.driftGain?.gain.setTargetAtTime(0, now, 0.04);
  }

  updateContinuous(
    speedRatio: number,
    isPlowing: boolean,
    isDrifting: boolean,
    isBoosting: boolean,
    engineLevel: number,
  ): void {
    if (!this.ctx || this.muted || this.paused) {
      this.silenceLoops();
      return;
    }
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.6, speedRatio));
    const baseHz = 50 + (engineLevel - 1) * 3.5;
    const pitch = baseHz + clamped * 68 + (isBoosting ? 24 : 0);

    this.engineOscA?.frequency.setTargetAtTime(pitch, now, 0.06);
    this.engineOscB?.frequency.setTargetAtTime(pitch * 0.5, now, 0.06);
    this.engineFilter?.frequency.setTargetAtTime(150 + clamped * 230 + (isBoosting ? 180 : 0), now, 0.06);
    this.engineGain?.gain.setTargetAtTime(0.06 + Math.min(1, clamped) * 0.075, now, 0.06);

    const targetSnow = isPlowing ? Math.min(0.24, 0.07 + clamped * 0.14) : 0;
    this.snowGain?.gain.setTargetAtTime(targetSnow, now, 0.04);
    this.snowFilter?.frequency.setTargetAtTime(950 + clamped * 780, now, 0.05);

    const targetDrift = isDrifting ? Math.min(0.16, 0.06 + clamped * 0.09) : 0;
    this.driftGain?.gain.setTargetAtTime(targetDrift, now, 0.05);
    this.driftFilter?.frequency.setTargetAtTime(520 + clamped * 520, now, 0.06);
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.16,
    delay = 0,
    slideTo?: number,
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(duration: number, filterFreq: number, q: number, volume: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.8, duration + 0.02);
  }

  playSnowPop(wasDeep: boolean): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCrunchTime < (wasDeep ? 0.045 : 0.09)) return;
    this.lastCrunchTime = now;
    const jitter = 0.92 + Math.random() * 0.16;
    if (wasDeep) {
      this.playNoiseBurst(0.11, 1450 * jitter, 1.1, 0.2);
      this.playTone(320 * jitter, 0.09, 'triangle', 0.09, 0, 520 * jitter);
    } else {
      this.playTone(620 * jitter, 0.045, 'sine', 0.03, 0, 780 * jitter);
    }
  }

  playComboUp(multiplier: number): void {
    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, multiplier - 2));
    const freq = PENTATONIC_HZ[idx];
    this.playTone(freq, 0.22, 'triangle', 0.18, 0);
    this.playTone(freq * 1.5, 0.18, 'sine', 0.1, 0.045);
  }

  playComboBank(): void {
    this.playTone(987.77, 0.12, 'triangle', 0.18, 0);
    this.playTone(1318.51, 0.28, 'sine', 0.2, 0.075);
    this.playTone(1975.53, 0.24, 'sine', 0.09, 0.11);
  }

  playGoldenDrift(): void {
    const notes = [783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((n, i) => {
      this.playTone(n, 0.26, 'triangle', 0.17, i * 0.055);
      this.playTone(n * 2, 0.18, 'sine', 0.06, i * 0.055 + 0.02);
    });
    this.playNoiseBurst(0.18, 2200, 1.6, 0.18);
  }

  playBoostStart(): void {
    this.playTone(180, 0.22, 'triangle', 0.14, 0, 420);
    this.playNoiseBurst(0.24, 900, 0.8, 0.14);
  }

  playMiniTurbo(): void {
    this.playTone(440, 0.18, 'triangle', 0.15, 0, 880);
    this.playTone(659.25, 0.2, 'sine', 0.1, 0.05, 1174.66);
  }

  playBump(intensity: number): void {
    const vol = 0.08 + intensity * 0.16;
    this.playTone(145, 0.14, 'triangle', vol, 0, 58);
    this.playNoiseBurst(0.08, 320, 1.2, vol * 0.6);
  }

  playHorn(): void {
    // Cheerful vintage two-tone alpine truck toot-toot
    const blast = (delay: number, dur: number) => {
      this.playTone(349.23, dur, 'sawtooth', 0.08, delay);
      this.playTone(440.0, dur, 'triangle', 0.12, delay);
    };
    blast(0, 0.13);
    blast(0.17, 0.2);
  }

  playPurchase(): void {
    this.playTone(523.25, 0.08, 'square', 0.06, 0, 680);
    this.playTone(659.25, 0.14, 'triangle', 0.18, 0.07);
    this.playTone(1046.5, 0.26, 'triangle', 0.18, 0.14);
  }

  playClick(): void {
    this.playTone(640, 0.05, 'triangle', 0.09, 0, 480);
  }

  playVictory(): void {
    const melody = [
      { f: 523.25, t: 0, d: 0.16 },
      { f: 659.25, t: 0.13, d: 0.16 },
      { f: 783.99, t: 0.26, d: 0.16 },
      { f: 1046.5, t: 0.4, d: 0.36 },
      { f: 1318.51, t: 0.52, d: 0.42 },
    ];
    for (const m of melody) {
      this.playTone(m.f, m.d, 'triangle', 0.19, m.t);
      this.playTone(m.f * 0.5, m.d, 'sine', 0.08, m.t);
    }
  }

  playDefeat(): void {
    const notes = [440, 392, 349.23, 293.66];
    notes.forEach((f, i) => {
      this.playTone(f, 0.26, 'triangle', 0.16, i * 0.14);
    });
  }

  dispose(): void {
    try {
      this.engineOscA?.stop();
      this.engineOscB?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
