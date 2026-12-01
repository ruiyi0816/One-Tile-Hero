export type SfxName =
  | 'move'
  | 'slash'
  | 'crit'
  | 'hit'
  | 'shield'
  | 'heal'
  | 'coin'
  | 'bomb'
  | 'boss_spawn'
  | 'relic'
  | 'gameover'
  | 'click';

export class RetroAudio {
  private ctx: AudioContext | null = null;
  private initialized = false;
  public muted = false;

  constructor(private readonly factory: () => AudioContext | null) {}

  public unlock(): void {
    if (!this.initialized) {
      this.initialized = true;
      try {
        this.ctx = this.factory();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        void this.ctx.resume();
      } catch {
        // Ignore resume failure
      }
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public play(name: SfxName): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      switch (name) {
        case 'move':
          this.tone(ctx, 'triangle', 170, 120, now, 0.045, 0.08);
          break;
        case 'click':
          this.tone(ctx, 'square', 520, 680, now, 0.045, 0.07);
          break;
        case 'slash':
          this.tone(ctx, 'square', 460, 150, now, 0.09, 0.11);
          this.noise(ctx, now, 0.06, 0.06);
          break;
        case 'crit':
          this.tone(ctx, 'square', 660, 260, now, 0.1, 0.13);
          this.tone(ctx, 'triangle', 880, 1320, now + 0.04, 0.12, 0.11);
          break;
        case 'hit':
          this.tone(ctx, 'sawtooth', 150, 58, now, 0.12, 0.14);
          this.noise(ctx, now, 0.08, 0.09);
          break;
        case 'shield':
          this.tone(ctx, 'triangle', 420, 740, now, 0.09, 0.11);
          this.tone(ctx, 'square', 630, 500, now + 0.03, 0.06, 0.07);
          break;
        case 'heal':
          this.tone(ctx, 'triangle', 523, 523, now, 0.07, 0.1);
          this.tone(ctx, 'triangle', 659, 659, now + 0.06, 0.07, 0.1);
          this.tone(ctx, 'triangle', 784, 988, now + 0.12, 0.12, 0.1);
          break;
        case 'coin':
          this.tone(ctx, 'square', 988, 988, now, 0.05, 0.08);
          this.tone(ctx, 'square', 1318, 1318, now + 0.05, 0.1, 0.08);
          break;
        case 'bomb':
          this.tone(ctx, 'sawtooth', 120, 35, now, 0.24, 0.16);
          this.noise(ctx, now, 0.25, 0.15);
          break;
        case 'boss_spawn':
          this.tone(ctx, 'sawtooth', 180, 120, now, 0.18, 0.12);
          this.tone(ctx, 'sawtooth', 140, 82, now + 0.16, 0.28, 0.14);
          break;
        case 'relic':
          this.tone(ctx, 'square', 523, 523, now, 0.07, 0.09);
          this.tone(ctx, 'square', 659, 659, now + 0.07, 0.07, 0.09);
          this.tone(ctx, 'square', 784, 784, now + 0.14, 0.07, 0.09);
          this.tone(ctx, 'square', 1046, 1046, now + 0.21, 0.18, 0.1);
          break;
        case 'gameover':
          this.tone(ctx, 'square', 392, 370, now, 0.14, 0.11);
          this.tone(ctx, 'square', 330, 311, now + 0.15, 0.14, 0.11);
          this.tone(ctx, 'sawtooth', 262, 175, now + 0.3, 0.34, 0.12);
          break;
      }
    } catch {
      // Ignore WebAudio runtime differences gracefully
    }
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    volume: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private noise(ctx: AudioContext, startTime: number, duration: number, volume: number): void {
    const sampleRate = ctx.sampleRate || 22050;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }
}
