interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export class ParticleSystem {
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  public shakeTime = 0;
  public shakeIntensity = 0;
  public hitstopTime = 0;

  public clear(): void {
    this.particles = [];
    this.texts = [];
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.hitstopTime = 0;
  }

  public triggerShake(intensity: number, duration = 0.18): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public triggerHitstop(duration = 0.035): void {
    this.hitstopTime = Math.max(this.hitstopTime, duration);
  }

  public spawnBurst(
    x: number,
    y: number,
    colors: readonly string[],
    count = 12,
    speed = 115,
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.45 + Math.random() * 0.75);
      const maxLife = 0.28 + Math.random() * 0.25;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 24,
        size: Math.random() > 0.45 ? 4 : 3,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: maxLife,
        maxLife,
        gravity: 260,
      });
    }
  }

  public spawnExplosion(x: number, y: number, big: boolean): void {
    const colors = ['#f4f1de', '#f7c948', '#ff8c42', '#e84545', '#4a4e69'];
    this.spawnBurst(x, y, colors, big ? 28 : 18, big ? 170 : 130);
    this.triggerShake(big ? 7 : 4.5, big ? 0.26 : 0.18);
    this.triggerHitstop(0.04);
  }

  public spawnText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1,
    duration = 0.72,
  ): void {
    let adjustedY = y;
    for (let attempt = 0; attempt < 4; attempt++) {
      const collides = this.texts.some(
        (existing) => Math.abs(existing.x - x) < 42 && Math.abs(existing.y - adjustedY) < 18,
      );
      if (!collides) break;
      adjustedY -= 18;
    }

    this.texts.push({
      x: x + (Math.random() - 0.5) * 6,
      y: adjustedY,
      vy: -42,
      text,
      color,
      scale,
      life: duration,
      maxLife: duration,
    });
  }

  public update(dt: number): void {
    if (this.hitstopTime > 0) {
      this.hitstopTime = Math.max(0, this.hitstopTime - dt);
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime <= 0) {
        this.shakeIntensity = 0;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= 0.96;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.94;
    }
  }

  public getShakeOffset(): { x: number; y: number } {
    if (this.shakeTime <= 0 || this.shakeIntensity <= 0) return { x: 0, y: 0 };
    const mag = this.shakeIntensity * (this.shakeTime / 0.2);
    return {
      x: Math.round((Math.random() * 2 - 1) * mag),
      y: Math.round((Math.random() * 2 - 1) * mag),
    };
  }

  public render(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const progress = 1 - t.life / t.maxLife;
      const alpha = progress > 0.7 ? Math.max(0, 1 - (progress - 0.7) / 0.3) : 1;
      const pop = progress < 0.15 ? 0.8 + (progress / 0.15) * 0.35 : 1;
      const fontSize = Math.round(15 * t.scale * pop);
      ctx.globalAlpha = alpha;
      ctx.font = `bold ${fontSize}px "Courier New", "PingFang SC", "Microsoft YaHei", monospace`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#09070f';
      ctx.strokeText(t.text, Math.round(t.x), Math.round(t.y));
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, Math.round(t.x), Math.round(t.y));
    }
    ctx.globalAlpha = 1;
  }
}
