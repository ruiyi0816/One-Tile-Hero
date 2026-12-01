import type { DungeonBoard } from '../game/board';
import { BOARD_SIZE, KILLS_PER_RELIC, STEPS_PER_BOSS } from '../game/config';
import { getUniqueRelics } from '../game/relics';
import type {
  BoardEvent,
  GameScreen,
  GridPos,
  RelicDefinition,
  SaveData,
  Tile,
} from '../game/types';
import type { ParticleSystem } from '../engine/particles';
import { PALETTE } from './palette';
import type { SpriteProvider } from './sprites';

export const LOGICAL_WIDTH = 360;
export const LOGICAL_HEIGHT = 640;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HitRegion {
  id: string;
  rect: Rect;
}

interface SlideAnim {
  fromRow: number;
  fromCol: number;
  elapsed: number;
  duration: number;
}

interface SpawnAnim {
  elapsed: number;
  duration: number;
}

interface LungeAnim {
  from: GridPos;
  to: GridPos;
  elapsed: number;
  duration: number;
}

interface BoardMetrics {
  frameX: number;
  frameY: number;
  frameW: number;
  frameH: number;
  cellW: number;
  cellH: number;
  gap: number;
  gridX: number;
  gridY: number;
}

const FONT_FAMILY = '"Courier New", Consolas, "PingFang SC", "Microsoft YaHei", monospace';

export class GameRenderer {
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private safeTopLogical = 8;
  private canvasW = LOGICAL_WIDTH;
  private canvasH = LOGICAL_HEIGHT;
  private dpr = 1;

  private clock = 0;
  private slideAnims = new Map<number, SlideAnim>();
  private spawnAnims = new Map<number, SpawnAnim>();
  private flashAnims = new Map<string, number>();
  private lungeAnim: LungeAnim | null = null;
  private bannerText = '';
  private bannerTimer = 0;
  private bannerColor: string = PALETTE.gold;

  public hitRegions: HitRegion[] = [];
  public readonly boardMetrics: BoardMetrics = {
    frameX: 18,
    frameY: 132,
    frameW: 324,
    frameH: 356,
    cellW: 96,
    cellH: 106,
    gap: 10,
    gridX: 26,
    gridY: 141,
  };

  constructor(private readonly sprites: SpriteProvider) {}

  public resize(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    dpr: number,
    safeTopPx: number,
  ): void {
    this.canvasW = Math.max(1, width);
    this.canvasH = Math.max(1, height);
    this.dpr = Math.max(1, Math.min(3, dpr));

    canvas.width = Math.round(this.canvasW * this.dpr);
    canvas.height = Math.round(this.canvasH * this.dpr);

    const scaleX = this.canvasW / LOGICAL_WIDTH;
    const scaleY = this.canvasH / LOGICAL_HEIGHT;
    this.scale = Math.min(scaleX, scaleY);
    this.offsetX = Math.floor((this.canvasW - LOGICAL_WIDTH * this.scale) / 2);
    this.offsetY = Math.floor((this.canvasH - LOGICAL_HEIGHT * this.scale) / 2);

    const topGapCss = Math.max(0, safeTopPx - this.offsetY);
    this.safeTopLogical = Math.min(22, Math.max(8, Math.ceil(topGapCss / this.scale)));
  }

  public toLogical(cssX: number, cssY: number): { x: number; y: number } {
    return {
      x: (cssX - this.offsetX) / this.scale,
      y: (cssY - this.offsetY) / this.scale,
    };
  }

  public getCellCenter(pos: GridPos): { x: number; y: number } {
    const m = this.boardMetrics;
    return {
      x: m.gridX + pos.col * (m.cellW + m.gap) + m.cellW / 2,
      y: m.gridY + pos.row * (m.cellH + m.gap) + m.cellH / 2,
    };
  }

  public hitTestCell(logicalX: number, logicalY: number): GridPos | null {
    const m = this.boardMetrics;
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const x = m.gridX + c * (m.cellW + m.gap);
        const y = m.gridY + r * (m.cellH + m.gap);
        if (logicalX >= x && logicalX <= x + m.cellW && logicalY >= y && logicalY <= y + m.cellH) {
          return { row: r, col: c };
        }
      }
    }
    return null;
  }

  public hitTestUI(logicalX: number, logicalY: number): string | null {
    for (let i = this.hitRegions.length - 1; i >= 0; i--) {
      const { id, rect } = this.hitRegions[i];
      if (
        logicalX >= rect.x &&
        logicalX <= rect.x + rect.w &&
        logicalY >= rect.y &&
        logicalY <= rect.y + rect.h
      ) {
        return id;
      }
    }
    return null;
  }

  public isAnimating(): boolean {
    return this.slideAnims.size > 0 || this.lungeAnim !== null;
  }

  public showBanner(text: string, color: string = PALETTE.gold, duration = 1.6): void {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerTimer = duration;
  }

  public resetAnimations(): void {
    this.slideAnims.clear();
    this.spawnAnims.clear();
    this.flashAnims.clear();
    this.lungeAnim = null;
    this.bannerTimer = 0;
  }

  public ingestEvents(events: BoardEvent[], particles: ParticleSystem): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'slide':
          this.slideAnims.set(ev.tileId, {
            fromRow: ev.from.row,
            fromCol: ev.from.col,
            elapsed: 0,
            duration: 0.135,
          });
          break;
        case 'spawn':
          this.spawnAnims.set(ev.tileId, { elapsed: 0, duration: 0.16 });
          break;
        case 'lunge':
          this.lungeAnim = {
            from: ev.from,
            to: ev.to,
            elapsed: 0,
            duration: 0.15,
          };
          break;
        case 'damage': {
          const c = this.getCellCenter(ev.at);
          this.flashAnims.set(`${ev.at.row},${ev.at.col}`, 0.16);
          const isCrit = ev.source === 'crit';
          const color =
            ev.target === 'hero'
              ? ev.source === 'poison'
                ? PALETTE.poison
                : PALETTE.crimson
              : isCrit
                ? PALETTE.gold
                : PALETTE.ivory;
          const label = isCrit ? `CRIT -${ev.amount}!` : `-${ev.amount}`;
          particles.spawnText(c.x, c.y - 12, label, color, isCrit ? 1.25 : 1);
          particles.spawnBurst(
            c.x,
            c.y,
            ev.target === 'hero'
              ? [PALETTE.crimson, PALETTE.torch]
              : isCrit
                ? [PALETTE.gold, PALETTE.ivory, PALETTE.torch]
                : [PALETTE.ivory, PALETTE.crimson],
            isCrit ? 16 : 9,
            isCrit ? 135 : 95,
          );
          if (ev.target === 'hero' || isCrit) {
            particles.triggerShake(isCrit ? 4.5 : 3.5, 0.15);
          }
          break;
        }
        case 'heal': {
          const c = this.getCellCenter(ev.at);
          const label = ev.cleansed ? `+${ev.amount} 净化` : `+${ev.amount} HP`;
          particles.spawnText(c.x, c.y - 10, label, '#ff6b81', 1);
          particles.spawnBurst(c.x, c.y, ['#ff6b81', '#f4f1de', '#e84545'], 10, 85);
          break;
        }
        case 'shield': {
          const c = this.getCellCenter(ev.at);
          const label = ev.blocked ? `格挡 ${ev.amount}` : `+${ev.amount} 盾`;
          particles.spawnText(c.x, c.y - 16, label, PALETTE.shield, 0.95);
          particles.spawnBurst(c.x, c.y, [PALETTE.shield, PALETTE.ivory], 8, 80);
          break;
        }
        case 'equip': {
          const c = this.getCellCenter(ev.at);
          const label = ev.sharpened ? `磨刀 ⚔${ev.power}` : `装备 ⚔${ev.power}`;
          particles.spawnText(c.x, c.y - 12, label, PALETTE.gold, 1);
          particles.spawnBurst(c.x, c.y, [PALETTE.gold, PALETTE.ivory], 10, 90);
          break;
        }
        case 'weapon_break': {
          const c = this.getCellCenter(ev.at);
          particles.spawnText(c.x, c.y + 12, '武器碎裂!', PALETTE.muted, 0.85);
          particles.spawnBurst(c.x, c.y, [PALETTE.steel, PALETTE.steelDark, PALETTE.ivory], 10, 95);
          break;
        }
        case 'gold': {
          const c = this.getCellCenter(ev.at);
          particles.spawnText(c.x, c.y + 8, `+${ev.amount}G`, PALETTE.gold, 0.92);
          particles.spawnBurst(c.x, c.y, [PALETTE.gold, PALETTE.goldDark, PALETTE.ivory], 8, 85);
          break;
        }
        case 'kill': {
          const c = this.getCellCenter(ev.at);
          particles.spawnBurst(
            c.x,
            c.y,
            ev.isBoss
              ? [PALETTE.purple, PALETTE.gold, PALETTE.crimson, PALETTE.ivory]
              : [PALETTE.crimson, PALETTE.torch, PALETTE.gold],
            ev.isBoss ? 26 : 14,
            ev.isBoss ? 155 : 110,
          );
          if (ev.isBoss) {
            particles.triggerShake(7, 0.3);
            particles.triggerHitstop(0.055);
          }
          break;
        }
        case 'explosion': {
          const c = this.getCellCenter(ev.at);
          particles.spawnExplosion(c.x, c.y, ev.fullBoard);
          break;
        }
        case 'poison_apply': {
          const c = this.getCellCenter(ev.at);
          particles.spawnText(c.x, c.y - 20, `中毒 ${ev.turns}回合`, PALETTE.poison, 0.9);
          break;
        }
        case 'chest_open': {
          const c = this.getCellCenter(ev.at);
          particles.spawnText(c.x, c.y - 18, ev.rewardText, PALETTE.gold, 1.05, 0.95);
          particles.spawnBurst(c.x, c.y, [PALETTE.gold, PALETTE.ivory, PALETTE.torch], 16, 120);
          break;
        }
        case 'boss_spawn':
          this.showBanner(`⚠ Boss 降临: ${ev.name}`, PALETTE.purple, 2.2);
          particles.triggerShake(5, 0.25);
          break;
        case 'boss_skill': {
          const c = this.getCellCenter(ev.at);
          particles.spawnText(c.x, c.y - 24, ev.label, PALETTE.purple, 0.95, 0.95);
          break;
        }
        case 'floor_clear':
          this.showBanner(`进入第 ${ev.newFloor} 层地牢!`, PALETTE.gold, 2.0);
          break;
        case 'hero_dead':
          particles.triggerShake(8, 0.32);
          break;
        default:
          break;
      }
    }
  }

  public update(dt: number): void {
    this.clock += dt;

    for (const [id, anim] of this.slideAnims.entries()) {
      anim.elapsed += dt;
      if (anim.elapsed >= anim.duration) {
        this.slideAnims.delete(id);
      }
    }

    for (const [id, anim] of this.spawnAnims.entries()) {
      anim.elapsed += dt;
      if (anim.elapsed >= anim.duration) {
        this.spawnAnims.delete(id);
      }
    }

    for (const [key, t] of this.flashAnims.entries()) {
      const next = t - dt;
      if (next <= 0) this.flashAnims.delete(key);
      else this.flashAnims.set(key, next);
    }

    if (this.lungeAnim) {
      this.lungeAnim.elapsed += dt;
      if (this.lungeAnim.elapsed >= this.lungeAnim.duration) {
        this.lungeAnim = null;
      }
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    screen: GameScreen,
    board: DungeonBoard,
    save: SaveData,
    particles: ParticleSystem,
    isNewRecord: boolean,
  ): void {
    this.hitRegions = [];

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // Fill full device viewport with dark dungeon stone bricks (zero black letterbox bars)
    this.drawDungeonBackdrop(ctx, this.canvasW, this.canvasH);

    // Apply logical portrait transform + screen shake
    const shake = particles.getShakeOffset();
    ctx.translate(this.offsetX + shake.x * this.scale, this.offsetY + shake.y * this.scale);
    ctx.scale(this.scale, this.scale);

    // Warm flickering torchlight vignette
    this.drawTorchGlow(ctx);

    if (screen === 'TITLE') {
      this.renderTitleScreen(ctx, save);
    } else {
      this.renderTopHud(ctx, board, save);
      this.renderBoard(ctx, board);
      this.renderBottomPanel(ctx, board);
      particles.render(ctx);

      if (this.bannerTimer > 0) {
        this.renderBanner(ctx);
      }
      if (screen === 'RELIC_DRAFT') {
        this.renderRelicModal(ctx, board.relicChoices, board.hero.floor);
      } else if (screen === 'GAME_OVER') {
        this.renderGameOverModal(ctx, board, save, isNewRecord);
      }
    }

    ctx.restore();
  }

  private drawDungeonBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = PALETTE.bgDeep;
    ctx.fillRect(0, 0, w, h);

    const brickW = 36;
    const brickH = 18;
    ctx.fillStyle = PALETTE.bgWall;
    for (let row = 0; row * brickH < h + brickH; row++) {
      const xOff = (row % 2) * (brickW / 2);
      for (let col = -1; col * brickW < w + brickW; col++) {
        const bx = col * brickW + xOff;
        const by = row * brickH;
        ctx.fillRect(bx + 1, by + 1, brickW - 2, brickH - 2);
        if ((row * 7 + col * 13) % 5 === 0) {
          ctx.fillStyle = PALETTE.bgWallBrick;
          ctx.fillRect(bx + 2, by + 2, brickW - 4, 3);
          ctx.fillStyle = PALETTE.bgWall;
        }
      }
    }
  }

  private drawTorchGlow(ctx: CanvasRenderingContext2D): void {
    const pulse = 0.065 + Math.sin(this.clock * 6.5) * 0.015 + Math.sin(this.clock * 13) * 0.008;
    const grad = ctx.createRadialGradient(
      LOGICAL_WIDTH / 2,
      300,
      30,
      LOGICAL_WIDTH / 2,
      300,
      270,
    );
    grad.addColorStop(0, `rgba(255, 140, 66, ${pulse.toFixed(3)})`);
    grad.addColorStop(0.6, 'rgba(185, 103, 255, 0.025)');
    grad.addColorStop(1, 'rgba(9, 7, 15, 0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  private renderTitleScreen(ctx: CanvasRenderingContext2D, save: SaveData): void {
    const topY = this.safeTopLogical;

    // Sound toggle button top-left (keeps top-right clear for WeChat capsule!)
    const muteRect: Rect = { x: 16, y: topY + 6, w: 34, h: 34 };
    this.drawPixelButton(ctx, muteRect, '', PALETTE.cardBg, PALETTE.borderStone);
    this.drawSprite(
      ctx,
      save.muted ? 'icon_sound_off' : 'icon_sound_on',
      muteRect.x + 5,
      muteRect.y + 5,
      24,
    );
    this.hitRegions.push({ id: 'toggle_mute', rect: muteRect });

    // Emblem showcase frame
    const heroFrameY = 128;
    this.drawPixelPanel(ctx, 118, heroFrameY, 124, 124, PALETTE.cardBgHero, PALETTE.gold);
    const bob = Math.sin(this.clock * 4) * 3;
    const heroKey = Math.floor(this.clock * 2.5) % 2 === 0 ? 'hero_0' : 'hero_1';
    this.drawSprite(ctx, heroKey, 140, Math.round(heroFrameY + 20 + bob), 80);

    // Decorative flanking sprites
    this.drawSprite(ctx, 'slime', 42, heroFrameY + 56, 44);
    this.drawSprite(ctx, 'flame_blade', 274, heroFrameY + 52, 44);

    // Title
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.drawOutlinedText(ctx, '一格勇者', LOGICAL_WIDTH / 2, 294, 38, PALETTE.gold, 5);
    this.drawOutlinedText(ctx, 'ONE-TILE HERO', LOGICAL_WIDTH / 2, 326, 13, PALETTE.muted, 3);

    // Compact tagline
    this.drawPixelPanel(ctx, 32, 354, 296, 86, 'rgba(20,16,32,0.88)', PALETTE.borderStone);
    ctx.font = `12px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.ivory;
    ctx.fillText('单手 3×3 棋盘 · 零暗箱策略肉鸽', LOGICAL_WIDTH / 2, 378);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('持剑无伤砍怪 · 空手盾血硬拼 · 遗物三选一', LOGICAL_WIDTH / 2, 401);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(
      `历史最佳: ${save.bestScore} 分   最高: 第 ${save.bestFloor} 层`,
      LOGICAL_WIDTH / 2,
      424,
    );

    // Start Button with gentle pulse
    const pulseY = Math.round(Math.sin(this.clock * 5) * 1.5);
    const startRect: Rect = { x: 66, y: 472 + pulseY, w: 228, h: 56 };
    this.drawPixelButton(ctx, startRect, '进入地牢', '#b83232', PALETTE.gold, 20);
    this.hitRegions.push({ id: 'start_game', rect: startRect });

    // Footer tip
    ctx.font = `11px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.dimText;
    ctx.fillText('滑动屏幕 或 点击勇者相邻格即可移动', LOGICAL_WIDTH / 2, 558);
    ctx.fillText('v0.1.0 · Pixel Roguelike', LOGICAL_WIDTH / 2, 582);
  }

  private renderTopHud(ctx: CanvasRenderingContext2D, board: DungeonBoard, save: SaveData): void {
    const y0 = this.safeTopLogical;
    const h = board.hero;

    // Keep top-right (x > 255) empty so WeChat capsule button never overlaps controls
    const muteRect: Rect = { x: 14, y: y0 + 2, w: 28, h: 28 };
    this.drawPixelButton(ctx, muteRect, '', PALETTE.cardBg, PALETTE.borderStone);
    this.drawSprite(
      ctx,
      save.muted ? 'icon_sound_off' : 'icon_sound_on',
      muteRect.x + 4,
      muteRect.y + 4,
      20,
    );
    this.hitRegions.push({ id: 'toggle_mute', rect: muteRect });

    // Floor & Score badges
    this.drawPixelPanel(ctx, 48, y0 + 2, 100, 28, PALETTE.cardBg, PALETTE.borderStone);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    this.drawSprite(ctx, 'icon_crown', 54, y0 + 7, 18);
    ctx.font = `bold 13px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`第 ${h.floor} 层`, 76, y0 + 17);

    this.drawPixelPanel(ctx, 154, y0 + 2, 98, 28, PALETTE.cardBg, PALETTE.borderStone);
    ctx.font = `bold 12px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.ivory;
    ctx.fillText(`分 ${h.score}`, 162, y0 + 17);

    // Second HUD row: Gold + Boss Countdown Bar + Relic Charge Bar
    const row2Y = y0 + 34;
    this.drawPixelPanel(ctx, 14, row2Y, 332, 36, 'rgba(20,16,32,0.9)', PALETTE.borderStone);

    // Gold
    this.drawSprite(ctx, 'icon_coin', 22, row2Y + 8, 20);
    ctx.font = `bold 13px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`${h.gold}`, 46, row2Y + 19);

    // Boss progress bar
    const bossBarX = 96;
    const bossBarW = 114;
    ctx.font = `10px ${FONT_FAMILY}`;
    ctx.fillStyle = h.bossActive ? PALETTE.purple : PALETTE.muted;
    ctx.fillText(h.bossActive ? 'BOSS 战斗中!' : `距BOSS ${h.stepsUntilBoss}步`, bossBarX, row2Y + 10);
    const bossPct = h.bossActive
      ? 1
      : Math.max(0, Math.min(1, (STEPS_PER_BOSS - h.stepsUntilBoss) / STEPS_PER_BOSS));
    this.drawMiniBar(
      ctx,
      bossBarX,
      row2Y + 19,
      bossBarW,
      10,
      bossPct,
      h.bossActive ? PALETTE.purple : PALETTE.torch,
    );

    // Relic charge bar
    const relBarX = 224;
    const relBarW = 112;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`遗物充能 ${h.relicCharge}/${KILLS_PER_RELIC}`, relBarX, row2Y + 10);
    this.drawMiniBar(
      ctx,
      relBarX,
      row2Y + 19,
      relBarW,
      10,
      Math.min(1, h.relicCharge / KILLS_PER_RELIC),
      PALETTE.gold,
    );

    // Collected relics micro strip
    const uniqueRelics = getUniqueRelics(h);
    const stripY = row2Y + 40;
    if (uniqueRelics.length > 0) {
      let rx = 18;
      for (const item of uniqueRelics.slice(0, 8)) {
        this.drawPixelPanel(ctx, rx, stripY, 36, 20, PALETTE.cardBg, item.def.accentColor);
        this.drawSprite(ctx, item.def.sprite, rx + 3, stripY + 2, 16);
        ctx.font = `bold 10px ${FONT_FAMILY}`;
        ctx.fillStyle = PALETTE.ivory;
        ctx.textAlign = 'left';
        ctx.fillText(item.stacks > 1 ? `x${item.stacks}` : item.def.shortTag[0], rx + 21, stripY + 11);
        rx += 40;
      }
    } else {
      ctx.font = `11px ${FONT_FAMILY}`;
      ctx.fillStyle = PALETTE.dimText;
      ctx.textAlign = 'center';
      ctx.fillText('滑动或点击勇者相邻格探索地牢 · 满10杀解锁遗物', LOGICAL_WIDTH / 2, stripY + 11);
    }
  }

  private renderBoard(ctx: CanvasRenderingContext2D, board: DungeonBoard): void {
    const m = this.boardMetrics;

    // Outer dungeon board frame
    this.drawPixelPanel(
      ctx,
      m.frameX,
      m.frameY,
      m.frameW,
      m.frameH,
      PALETTE.bgBoardFrame,
      PALETTE.borderHighlight,
    );

    // Empty stone recesses
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cx = m.gridX + c * (m.cellW + m.gap);
        const cy = m.gridY + r * (m.cellH + m.gap);
        ctx.fillStyle = '#100c19';
        ctx.fillRect(cx, cy, m.cellW, m.cellH);
      }
    }

    // Draw non-hero tiles first, then hero on top so lunge/slide always overlays cleanly
    const drawList: Array<{ tile: Tile; row: number; col: number }> = [];
    let heroEntry: { tile: Tile; row: number; col: number } | null = null;
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const tile = board.grid[r][c];
        if (tile.kind === 'hero') {
          heroEntry = { tile, row: r, col: c };
        } else {
          drawList.push({ tile, row: r, col: c });
        }
      }
    }
    if (heroEntry) drawList.push(heroEntry);

    for (const entry of drawList) {
      this.renderTileCard(ctx, entry.tile, entry.row, entry.col, board);
    }
  }

  private renderTileCard(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    row: number,
    col: number,
    board: DungeonBoard,
  ): void {
    const m = this.boardMetrics;
    let drawX = m.gridX + col * (m.cellW + m.gap);
    let drawY = m.gridY + row * (m.cellH + m.gap);
    let cardScale = 1;

    // Slide tween
    const slide = this.slideAnims.get(tile.id);
    if (slide) {
      const t = Math.min(1, slide.elapsed / slide.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const fromX = m.gridX + slide.fromCol * (m.cellW + m.gap);
      const fromY = m.gridY + slide.fromRow * (m.cellH + m.gap);
      drawX = fromX + (drawX - fromX) * ease;
      drawY = fromY + (drawY - fromY) * ease;
    }

    // Spawn pop-in
    const spawn = this.spawnAnims.get(tile.id);
    if (spawn) {
      const t = Math.min(1, spawn.elapsed / spawn.duration);
      cardScale = 0.55 + 0.45 * (1 - Math.pow(1 - t, 3));
    }

    // Hero bounce lunge on surviving enemy
    if (tile.kind === 'hero' && this.lungeAnim) {
      const t = Math.min(1, this.lungeAnim.elapsed / this.lungeAnim.duration);
      const bump = Math.sin(t * Math.PI) * 0.42;
      const toX = m.gridX + this.lungeAnim.to.col * (m.cellW + m.gap);
      const toY = m.gridY + this.lungeAnim.to.row * (m.cellH + m.gap);
      drawX += (toX - drawX) * bump;
      drawY += (toY - drawY) * bump;
    }

    const isAdjacentToHero =
      tile.kind !== 'hero' &&
      Math.abs(row - board.heroPos.row) + Math.abs(col - board.heroPos.col) === 1;

    const style = this.getCardTheme(tile);

    ctx.save();
    if (cardScale !== 1) {
      const cx = drawX + m.cellW / 2;
      const cy = drawY + m.cellH / 2;
      ctx.translate(cx, cy);
      ctx.scale(cardScale, cardScale);
      ctx.translate(-cx, -cy);
    }

    const x = Math.round(drawX);
    const y = Math.round(drawY);

    // Card frame & background
    this.drawPixelPanel(ctx, x, y, m.cellW, m.cellH, style.bg, style.border);

    // Inner subtle highlight line
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(x + 3, y + 3, m.cellW - 6, 4);

    // Movable adjacent corner indicators
    if (isAdjacentToHero) {
      const alpha = 0.35 + Math.sin(this.clock * 5) * 0.2;
      ctx.fillStyle = `rgba(247, 201, 72, ${alpha.toFixed(2)})`;
      ctx.fillRect(x + 2, y + 2, 6, 2);
      ctx.fillRect(x + 2, y + 2, 2, 6);
      ctx.fillRect(x + m.cellW - 8, y + m.cellH - 4, 6, 2);
      ctx.fillRect(x + m.cellW - 4, y + m.cellH - 8, 2, 6);
    }

    // Center 48x48 pixel sprite (3x integer scale of 16x16)
    let spriteKey = tile.sprite;
    let bobY = 0;
    if (tile.kind === 'hero') {
      spriteKey = Math.floor(this.clock * 2.8) % 2 === 0 ? 'hero_0' : 'hero_1';
      bobY = Math.round(Math.sin(this.clock * 4) * 1.5);
    } else if (tile.kind === 'boss') {
      bobY = Math.round(Math.sin(this.clock * 3.5) * 2);
    }
    this.drawSprite(ctx, spriteKey, x + 24, y + 26 + bobY, 48);

    // Hit flash overlay
    const flash = this.flashAnims.get(`${row},${col}`);
    if (flash && flash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.6, flash * 3.5).toFixed(2)})`;
      ctx.fillRect(x + 2, y + 2, m.cellW - 4, m.cellH - 4);
    }

    // Tile footer name
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 11px ${FONT_FAMILY}`;
    ctx.fillStyle = tile.kind === 'boss' ? PALETTE.purple : PALETTE.ivory;
    ctx.fillText(tile.name, x + m.cellW / 2, y + m.cellH - 12);

    // Corner Badges per tile type
    if (tile.kind === 'hero') {
      const h = board.hero;
      this.drawCornerBadge(ctx, x + 4, y + 4, `♥${h.hp}`, PALETTE.crimsonDark, PALETTE.ivory);
      if (h.shield > 0) {
        this.drawCornerBadge(
          ctx,
          x + m.cellW - 4,
          y + 4,
          `🛡${h.shield}`,
          PALETTE.shieldDark,
          PALETTE.ivory,
          true,
        );
      }
      if (h.weaponPower > 0) {
        this.drawCornerBadge(
          ctx,
          x + m.cellW - 4,
          y + m.cellH - 36,
          `⚔${h.weaponPower}`,
          PALETTE.goldDark,
          PALETTE.ivory,
          true,
        );
      }
      if (h.poisonTurns > 0) {
        this.drawCornerBadge(
          ctx,
          x + 4,
          y + m.cellH - 36,
          `毒${h.poisonTurns}`,
          PALETTE.poisonDark,
          PALETTE.ivory,
        );
      }
    } else if (tile.kind === 'monster') {
      this.drawCornerBadge(
        ctx,
        x + m.cellW - 4,
        y + 4,
        `♥${tile.hp}`,
        PALETTE.crimsonDark,
        PALETTE.ivory,
        true,
      );
      if (tile.tag) {
        this.drawCornerBadge(ctx, x + 4, y + 4, tile.tag, '#3a2248', PALETTE.gold);
      }
    } else if (tile.kind === 'boss') {
      this.drawCornerBadge(ctx, x + 4, y + 4, `攻${tile.atk}`, PALETTE.purpleDark, PALETTE.gold);
      this.drawCornerBadge(
        ctx,
        x + m.cellW - 4,
        y + 4,
        `♥${tile.hp}`,
        PALETTE.crimsonDark,
        PALETTE.ivory,
        true,
      );
      // Boss HP bar
      this.drawMiniBar(ctx, x + 8, y + m.cellH - 25, m.cellW - 16, 5, tile.hp / tile.maxHp, PALETTE.purple);
    } else if (tile.kind === 'weapon') {
      this.drawCornerBadge(
        ctx,
        x + m.cellW - 4,
        y + 4,
        `⚔${tile.value}`,
        PALETTE.goldDark,
        PALETTE.ivory,
        true,
      );
    } else if (tile.kind === 'shield') {
      this.drawCornerBadge(
        ctx,
        x + m.cellW - 4,
        y + 4,
        `+${tile.value}`,
        PALETTE.shieldDark,
        PALETTE.ivory,
        true,
      );
    } else if (tile.kind === 'potion') {
      this.drawCornerBadge(
        ctx,
        x + m.cellW - 4,
        y + 4,
        `+${tile.value}`,
        '#9c2443',
        PALETTE.ivory,
        true,
      );
    } else if (tile.kind === 'poison') {
      this.drawCornerBadge(
        ctx,
        x + m.cellW - 4,
        y + 4,
        `-${tile.value}`,
        PALETTE.poisonDark,
        PALETTE.ivory,
        true,
      );
    } else if (tile.kind === 'coin') {
      this.drawCornerBadge(
        ctx,
        x + m.cellW - 4,
        y + 4,
        `+${tile.value}G`,
        PALETTE.goldDark,
        PALETTE.ivory,
        true,
      );
    } else if (tile.kind === 'chest') {
      this.drawCornerBadge(ctx, x + m.cellW - 4, y + 4, '秘宝', PALETTE.goldDark, PALETTE.gold, true);
    } else if (tile.kind === 'bomb') {
      this.drawCornerBadge(
        ctx,
        x + m.cellW - 4,
        y + 4,
        `爆${tile.value}`,
        '#9c4110',
        PALETTE.gold,
        true,
      );
    }

    ctx.restore();
  }

  private renderBottomPanel(ctx: CanvasRenderingContext2D, board: DungeonBoard): void {
    const h = board.hero;
    const y = 502;
    this.drawPixelPanel(ctx, 18, y, 324, 118, 'rgba(20, 16, 32, 0.94)', PALETTE.borderStone);

    // Row 1: HP bar + Shield bar
    this.drawSprite(ctx, 'icon_heart', 28, y + 12, 20);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 12px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.ivory;
    ctx.fillText(`生命 ${h.hp}/${h.maxHp}`, 52, y + 17);
    this.drawMiniBar(ctx, 52, y + 26, 118, 10, h.hp / Math.max(1, h.maxHp), PALETTE.crimson);

    this.drawSprite(ctx, 'icon_shield', 186, y + 12, 20);
    ctx.fillStyle = PALETTE.ivory;
    ctx.fillText(`护盾 ${h.shield}/${h.maxShield}`, 210, y + 17);
    this.drawMiniBar(
      ctx,
      210,
      y + 26,
      118,
      10,
      h.shield / Math.max(1, h.maxShield),
      PALETTE.shield,
    );

    // Row 2: Equipped Weapon & Tactical Status
    this.drawPixelPanel(ctx, 28, y + 48, 178, 56, PALETTE.cardBg, PALETTE.borderStone);
    if (h.weaponPower > 0 && h.weaponTier) {
      this.drawSprite(ctx, h.weaponTier, 36, y + 60, 32);
      ctx.font = `bold 13px ${FONT_FAMILY}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.fillText(`${h.weaponName}  ⚔${h.weaponPower}`, 74, y + 69);
      ctx.font = `11px ${FONT_FAMILY}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText('持剑砍怪无伤耗耐久', 74, y + 88);
    } else {
      this.drawSprite(ctx, 'icon_sword', 36, y + 60, 32);
      ctx.font = `bold 13px ${FONT_FAMILY}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText('空手状态', 74, y + 69);
      ctx.font = `11px ${FONT_FAMILY}`;
      ctx.fillStyle = PALETTE.dimText;
      ctx.fillText('肉身撞怪先扣盾再扣血', 74, y + 88);
    }

    // Right status + quick restart
    this.drawPixelPanel(ctx, 214, y + 48, 116, 56, PALETTE.cardBg, PALETTE.borderStone);
    ctx.font = `bold 12px ${FONT_FAMILY}`;
    ctx.fillStyle = h.poisonTurns > 0 ? PALETTE.poison : PALETTE.ivory;
    ctx.fillText(h.poisonTurns > 0 ? `剧毒: 剩${h.poisonTurns}回` : `击杀: ${h.kills}`, 224, y + 67);
    ctx.font = `11px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`回合: ${h.turnCount}`, 224, y + 87);

    // Subtle restart button in corner of right box
    const restartRect: Rect = { x: 292, y: y + 72, w: 32, h: 26 };
    this.drawPixelButton(ctx, restartRect, '重来', '#34294c', PALETTE.borderHighlight, 10);
    this.hitRegions.push({ id: 'restart_run', rect: restartRect });
  }

  private renderBanner(ctx: CanvasRenderingContext2D): void {
    const alpha = Math.min(1, this.bannerTimer * 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    this.drawPixelPanel(ctx, 42, 144, 276, 36, 'rgba(15, 12, 23, 0.94)', this.bannerColor);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.drawOutlinedText(ctx, this.bannerText, LOGICAL_WIDTH / 2, 162, 14, this.bannerColor, 3);
    ctx.restore();
  }

  private renderRelicModal(
    ctx: CanvasRenderingContext2D,
    choices: RelicDefinition[],
    floor: number,
  ): void {
    ctx.fillStyle = 'rgba(7, 5, 12, 0.84)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.drawOutlinedText(ctx, '选择一件地牢遗物', LOGICAL_WIDTH / 2, 106, 22, PALETTE.gold, 4);
    ctx.font = `12px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`第 ${floor} 层赐福 · 点击卡片立即生效`, LOGICAL_WIDTH / 2, 134);

    const startY = 166;
    const cardH = 112;
    const gap = 16;

    choices.forEach((relic, index) => {
      const rect: Rect = { x: 28, y: startY + index * (cardH + gap), w: 304, h: cardH };
      this.drawPixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, PALETTE.cardBgHero, relic.accentColor);

      // Left icon box
      this.drawPixelPanel(ctx, rect.x + 14, rect.y + 20, 68, 68, '#141020', PALETTE.borderStone);
      this.drawSprite(ctx, relic.sprite, rect.x + 24, rect.y + 30, 48);

      // Text info
      ctx.textAlign = 'left';
      ctx.font = `bold 16px ${FONT_FAMILY}`;
      ctx.fillStyle = relic.accentColor;
      ctx.fillText(relic.name, rect.x + 96, rect.y + 36);

      ctx.font = `12px ${FONT_FAMILY}`;
      ctx.fillStyle = PALETTE.ivory;
      this.drawWrappedText(ctx, relic.description, rect.x + 96, rect.y + 62, 194, 18);

      // Choose pill
      this.drawCornerBadge(
        ctx,
        rect.x + rect.w - 10,
        rect.y + 10,
        '点击选择',
        '#2d2444',
        PALETTE.gold,
        true,
      );

      this.hitRegions.push({ id: `pick_relic:${relic.id}`, rect });
    });
  }

  private renderGameOverModal(
    ctx: CanvasRenderingContext2D,
    board: DungeonBoard,
    save: SaveData,
    isNewRecord: boolean,
  ): void {
    const h = board.hero;
    ctx.fillStyle = 'rgba(7, 5, 12, 0.86)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    this.drawPixelPanel(ctx, 28, 122, 304, 396, '#171224', PALETTE.crimson);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.drawSprite(ctx, 'icon_skull', LOGICAL_WIDTH / 2 - 20, 138, 40);
    this.drawOutlinedText(ctx, '勇者倒下了', LOGICAL_WIDTH / 2, 198, 26, PALETTE.crimson, 4);

    if (isNewRecord) {
      this.drawOutlinedText(ctx, '★ 新纪录达成! ★', LOGICAL_WIDTH / 2, 226, 13, PALETTE.gold, 3);
    }

    // Score stats grid
    const statsY = 250;
    this.drawPixelPanel(ctx, 44, statsY, 272, 114, PALETTE.cardBg, PALETTE.borderStone);
    ctx.font = `bold 15px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`本局得分: ${h.score}`, LOGICAL_WIDTH / 2, statsY + 26);

    ctx.font = `13px ${FONT_FAMILY}`;
    ctx.fillStyle = PALETTE.ivory;
    ctx.fillText(`抵达楼层: 第 ${h.floor} 层   ·   击杀: ${h.kills}`, LOGICAL_WIDTH / 2, statsY + 56);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`搜集金币: ${h.gold}G   ·   历史最高: ${save.bestScore}`, LOGICAL_WIDTH / 2, statsY + 84);

    // Buttons
    const retryRect: Rect = { x: 56, y: 384, w: 248, h: 48 };
    this.drawPixelButton(ctx, retryRect, '再来一局', '#b83232', PALETTE.gold, 17);
    this.hitRegions.push({ id: 'restart_run', rect: retryRect });

    const shareRect: Rect = { x: 56, y: 444, w: 118, h: 38 };
    this.drawPixelButton(ctx, shareRect, '炫耀战绩', '#265c42', PALETTE.poison, 13);
    this.hitRegions.push({ id: 'share_score', rect: shareRect });

    const homeRect: Rect = { x: 186, y: 444, w: 118, h: 38 };
    this.drawPixelButton(ctx, homeRect, '主界面', '#2b2442', PALETTE.borderHighlight, 13);
    this.hitRegions.push({ id: 'go_title', rect: homeRect });
  }

  private getCardTheme(tile: Tile): { bg: string; border: string } {
    switch (tile.kind) {
      case 'hero':
        return { bg: PALETTE.cardBgHero, border: PALETTE.gold };
      case 'monster':
        return { bg: '#261829', border: PALETTE.crimson };
      case 'boss':
        return { bg: PALETTE.cardBgBoss, border: PALETTE.purple };
      case 'weapon':
        return { bg: '#262133', border: PALETTE.gold };
      case 'shield':
        return { bg: '#1b2438', border: PALETTE.shield };
      case 'potion':
        return { bg: '#2b1a29', border: '#ff5d73' };
      case 'poison':
        return { bg: '#172926', border: PALETTE.poison };
      case 'coin':
      case 'chest':
        return { bg: '#29221d', border: PALETTE.gold };
      case 'bomb':
        return { bg: '#2c1c1a', border: PALETTE.torch };
    }
  }

  private drawSprite(
    ctx: CanvasRenderingContext2D,
    key: Parameters<SpriteProvider['getSprite']>[0],
    x: number,
    y: number,
    size: number,
  ): void {
    const img = this.sprites.getSprite(key);
    ctx.drawImage(img, Math.round(x), Math.round(y), Math.round(size), Math.round(size));
  }

  private drawPixelPanel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    fill: string,
    border: string,
  ): void {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const rw = Math.round(w);
    const rh = Math.round(h);

    // Outer pixel shadow border
    ctx.fillStyle = PALETTE.borderDark;
    ctx.fillRect(rx - 1, ry - 1, rw + 2, rh + 2);
    // Colored pixel border
    ctx.fillStyle = border;
    ctx.fillRect(rx, ry, rw, rh);
    // Inner fill
    ctx.fillStyle = fill;
    ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
  }

  private drawPixelButton(
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    label: string,
    fill: string,
    border: string,
    fontSize = 15,
  ): void {
    this.drawPixelPanel(ctx, rect.x, rect.y, rect.w, rect.h, fill, border);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(rect.x + 3, rect.y + 3, rect.w - 6, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(rect.x + 3, rect.y + rect.h - 6, rect.w - 6, 4);

    if (label) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      this.drawOutlinedText(
        ctx,
        label,
        rect.x + rect.w / 2,
        rect.y + rect.h / 2 + 1,
        fontSize,
        PALETTE.ivory,
        3,
      );
    }
  }

  private drawCornerBadge(
    ctx: CanvasRenderingContext2D,
    anchorX: number,
    y: number,
    text: string,
    bg: string,
    fg: string,
    alignRight = false,
  ): void {
    ctx.font = `bold 11px ${FONT_FAMILY}`;
    const textW = Math.ceil(ctx.measureText(text).width);
    const badgeW = textW + 8;
    const badgeH = 16;
    const bx = Math.round(alignRight ? anchorX - badgeW : anchorX);
    const by = Math.round(y);

    ctx.fillStyle = PALETTE.borderDark;
    ctx.fillRect(bx - 1, by - 1, badgeW + 2, badgeH + 2);
    ctx.fillStyle = bg;
    ctx.fillRect(bx, by, badgeW, badgeH);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    ctx.fillText(text, bx + badgeW / 2, by + badgeH / 2 + 0.5);
  }

  private drawMiniBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number,
    fill: string,
  ): void {
    const pct = Math.max(0, Math.min(1, ratio));
    ctx.fillStyle = PALETTE.borderDark;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#241e36';
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    const innerW = Math.round((w - 2) * pct);
    if (innerW > 0) {
      ctx.fillStyle = fill;
      ctx.fillRect(x + 1, y + 1, innerW, h - 2);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x + 1, y + 1, innerW, Math.max(1, Math.floor((h - 2) / 3)));
    }
  }

  private drawOutlinedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    strokeW: number,
  ): void {
    ctx.font = `bold ${size}px ${FONT_FAMILY}`;
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = PALETTE.borderDark;
    ctx.strokeText(text, Math.round(x), Math.round(y));
    ctx.fillStyle = color;
    ctx.fillText(text, Math.round(x), Math.round(y));
  }

  private drawWrappedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number,
  ): void {
    let line = '';
    let cy = y;
    for (const ch of text) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        ctx.fillText(line, x, cy);
        line = ch;
        cy += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, cy);
    }
  }
}
