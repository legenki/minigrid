export class SynthAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private humGain: GainNode | null = null;
  private humFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private buzzerTimer = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.04);
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.7;
      this.masterGain.connect(this.ctx.destination);

      this.initHumNodes();
      this.noiseBuffer = this.createNoiseBuffer(0.25);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private initHumNodes(): void {
    if (!this.ctx || !this.masterGain) return;
    this.humFilter = this.ctx.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humFilter.frequency.value = 120;

    this.humGain = this.ctx.createGain();
    this.humGain.gain.value = 0;

    const osc50 = this.ctx.createOscillator();
    osc50.type = 'sine';
    osc50.frequency.value = 50;

    const osc100 = this.ctx.createOscillator();
    osc100.type = 'triangle';
    osc100.frequency.value = 100;

    const subGain100 = this.ctx.createGain();
    subGain100.gain.value = 0.35;

    osc50.connect(this.humFilter);
    osc100.connect(subGain100);
    subGain100.connect(this.humFilter);
    this.humFilter.connect(this.humGain);
    this.humGain.connect(this.masterGain);

    osc50.start();
    osc100.start();
  }

  private createNoiseBuffer(durationSec: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public updateHum(maxLoadRatio: number, isPaused: boolean, isActive: boolean): void {
    if (!this.ctx || !this.humGain || !this.humFilter) return;
    const now = this.ctx.currentTime;
    if (!isActive || this.muted) {
      this.humGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const clamped = Math.max(0, Math.min(1.4, maxLoadRatio));
    const targetGain = isPaused ? 0.01 : 0.015 + clamped * 0.055;
    const targetCutoff = isPaused ? 100 : 120 + clamped * 280;
    this.humGain.gain.setTargetAtTime(targetGain, now, 0.12);
    this.humFilter.frequency.setTargetAtTime(targetCutoff, now, 0.12);
  }

  public playShortCircuitArc(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 1200;
    bandpass.Q.value = 2.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    src.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.13);
  }

  private scheduleMechanicalClick(delaySec: number, pitchStart = 800, pitchEnd = 150): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime + delaySec;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitchStart, t);
    osc.frequency.exponentialRampToValueAtTime(pitchEnd, t + 0.025);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.035);

    if (this.noiseBuffer) {
      const clickNoise = this.ctx.createBufferSource();
      clickNoise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2400;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.16, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.012);
      clickNoise.connect(hp);
      hp.connect(nGain);
      nGain.connect(this.masterGain);
      clickNoise.start(t);
      clickNoise.stop(t + 0.015);
    }
  }

  public playTripCascade(count: number): void {
    const clicks = Math.max(1, Math.min(6, count));
    for (let i = 0; i < clicks; i++) {
      this.scheduleMechanicalClick(i * 0.06, 820 - i * 40, 150);
    }
  }

  public playBreakerReset(): void {
    this.scheduleMechanicalClick(0, 420, 920);
  }

  public playRatingTick(): void {
    this.scheduleMechanicalClick(0, 620, 480);
  }

  public playCableConnect(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.06);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playCableRemove(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(460, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playShiftComplete(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, i) => {
      const t = this.ctx!.currentTime + i * 0.075;
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const gain = this.ctx!.createGain();
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playGameOver(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.55);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 480;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public updateBuzzer(
    dt: number,
    minDowntimeSec: number,
    blackoutUrgent: boolean,
    isActive: boolean,
  ): void {
    if (!this.ctx || !this.masterGain || this.muted || !isActive) {
      this.buzzerTimer = 0;
      return;
    }
    const urgent = blackoutUrgent || minDowntimeSec < 5.0;
    if (!urgent) {
      this.buzzerTimer = 0;
      return;
    }

    const period = blackoutUrgent ? 0.36 : 0.65;
    this.buzzerTimer -= dt;
    if (this.buzzerTimer <= 0) {
      this.buzzerTimer = period;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(blackoutUrgent ? 520 : 440, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.16);
    }
  }
}
