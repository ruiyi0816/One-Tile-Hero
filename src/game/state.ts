import { PALETTE } from '../art/palette';
import { GameRenderer } from '../art/renderer';
import { ProceduralSpriteAtlas } from '../art/sprites';
import { RetroAudio } from '../engine/audio';
import { GestureRecognizer } from '../engine/input';
import { ParticleSystem } from '../engine/particles';
import type { KeyAction, PlatformAdapter } from '../platform/types';
import { DungeonBoard } from './board';
import { loadSaveData, persistSaveData } from './storage';
import type { BoardEvent, Direction, GameScreen, RelicId, SaveData } from './types';

export class GameController {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly board: DungeonBoard;
  private readonly renderer: GameRenderer;
  private readonly particles: ParticleSystem;
  private readonly audio: RetroAudio;
  private readonly gestures: GestureRecognizer;

  private screen: GameScreen = 'TITLE';
  private save: SaveData;
  private isNewRecord = false;
  private paused = false;
  private lastTimestamp = 0;
  private queuedDir: Direction | null = null;
  private pendingGameOver = false;
  private pendingRelicDraft = false;

  constructor(private readonly platform: PlatformAdapter) {
    this.canvas = platform.getCanvas();
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D Canvas rendering context');
    }
    this.ctx = ctx;

    this.save = loadSaveData(platform);
    this.board = new DungeonBoard();
    const atlas = new ProceduralSpriteAtlas((w, h) => platform.createOffscreenCanvas(w, h));
    this.renderer = new GameRenderer(atlas);
    this.particles = new ParticleSystem();
    this.audio = new RetroAudio(() => platform.createAudioContext());
    this.audio.setMuted(this.save.muted);

    this.gestures = new GestureRecognizer({
      onSwipe: (dir) => this.handleSwipe(dir),
      onTap: (x, y) => this.handleTap(x, y),
    });

    this.bindPlatform();
    this.handleResize();
  }

  public start(): void {
    this.lastTimestamp = Date.now();
    const tick = (now?: number) => {
      const current = typeof now === 'number' ? now : Date.now();
      const rawDt = (current - this.lastTimestamp) / 1000;
      this.lastTimestamp = current;
      const dt = Math.max(0, Math.min(0.05, rawDt));

      if (!this.paused) {
        this.update(dt);
        this.render();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private bindPlatform(): void {
    this.platform.onResize(() => this.handleResize());

    this.platform.onPointerStart((x, y) => {
      this.audio.unlock();
      const p = this.renderer.toLogical(x, y);
      this.gestures.handleStart(p.x, p.y);
    });

    this.platform.onPointerMove((x, y) => {
      const p = this.renderer.toLogical(x, y);
      this.gestures.handleMove(p.x, p.y);
    });

    this.platform.onPointerEnd((x, y) => {
      const p = this.renderer.toLogical(x, y);
      this.gestures.handleEnd(p.x, p.y);
    });

    this.platform.onKeyAction?.((action) => this.handleKeyAction(action));

    this.platform.onLifecycle(
      () => {
        this.paused = true;
      },
      () => {
        this.paused = false;
        this.lastTimestamp = Date.now();
      },
    );

    this.platform.setupShare(() => ({
      title: this.buildShareTitle(),
    }));
  }

  private handleResize(): void {
    const vp = this.platform.getViewport();
    this.renderer.resize(this.canvas, vp.width, vp.height, vp.dpr, vp.safeInsets.top);
  }

  private handleKeyAction(action: KeyAction): void {
    this.audio.unlock();
    switch (action.type) {
      case 'dir':
        this.handleSwipe(action.dir);
        break;
      case 'confirm':
        if (this.screen === 'TITLE' || this.screen === 'GAME_OVER') {
          this.startNewRun();
        }
        break;
      case 'mute':
        this.toggleMute();
        break;
      case 'restart':
        if (this.screen === 'PLAYING' || this.screen === 'GAME_OVER') {
          this.startNewRun();
        }
        break;
      case 'relic_slot':
        if (this.screen === 'RELIC_DRAFT') {
          const picked = this.board.relicChoices[action.index];
          if (picked) {
            this.selectRelic(picked.id);
          }
        }
        break;
    }
  }

  private handleSwipe(dir: Direction): void {
    if (this.screen !== 'PLAYING') return;
    if (this.pendingGameOver || this.pendingRelicDraft) return;

    if (this.renderer.isAnimating()) {
      this.queuedDir = dir;
      return;
    }
    this.executeMove(dir);
  }

  private handleTap(logicalX: number, logicalY: number): void {
    const hitId = this.renderer.hitTestUI(logicalX, logicalY);
    if (hitId) {
      this.handleUIAction(hitId);
      return;
    }

    if (this.screen === 'PLAYING' && !this.pendingGameOver && !this.pendingRelicDraft) {
      const cell = this.renderer.hitTestCell(logicalX, logicalY);
      if (cell) {
        const dir = this.board.getDirectionTo(cell);
        if (dir) {
          this.handleSwipe(dir);
        }
      }
    }
  }

  private handleUIAction(id: string): void {
    if (id === 'toggle_mute') {
      this.toggleMute();
      return;
    }
    if (id === 'start_game' || id === 'restart_run') {
      this.audio.play('click');
      this.startNewRun();
      return;
    }
    if (id === 'go_title') {
      this.audio.play('click');
      this.screen = 'TITLE';
      this.renderer.resetAnimations();
      this.particles.clear();
      return;
    }
    if (id === 'share_score') {
      this.audio.play('click');
      void this.platform.triggerShare({ title: this.buildShareTitle() }).then((msg) => {
        if (msg) {
          this.renderer.showBanner(msg, PALETTE.poison, 1.8);
        }
      });
      return;
    }
    if (id.startsWith('pick_relic:')) {
      const relicId = id.slice('pick_relic:'.length) as RelicId;
      this.selectRelic(relicId);
    }
  }

  private toggleMute(): void {
    this.save.muted = !this.save.muted;
    this.audio.setMuted(this.save.muted);
    persistSaveData(this.platform, this.save);
    if (!this.save.muted) {
      this.audio.play('click');
    }
  }

  private startNewRun(): void {
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    this.board.reset(seed);
    this.renderer.resetAnimations();
    this.particles.clear();
    this.queuedDir = null;
    this.pendingGameOver = false;
    this.pendingRelicDraft = false;
    this.isNewRecord = false;
    this.screen = 'PLAYING';
    this.renderer.showBanner('第 1 层 · 踏入暗黑地牢', PALETTE.gold, 1.5);
  }

  private executeMove(dir: Direction): void {
    const outcome = this.board.step(dir);
    if (!outcome.moved) return;

    this.renderer.ingestEvents(outcome.events, this.particles);
    this.playFeedbackForEvents(outcome.events);

    if (outcome.gameOver) {
      this.pendingGameOver = true;
      this.queuedDir = null;
      this.finalizeRunRecord();
    } else if (outcome.triggerRelicDraft) {
      this.pendingRelicDraft = true;
      this.queuedDir = null;
    }
  }

  private selectRelic(id: RelicId): void {
    if (this.screen !== 'RELIC_DRAFT') return;
    const events = this.board.chooseRelic(id);
    this.renderer.ingestEvents(events, this.particles);
    this.audio.play('relic');
    this.platform.vibrateShort('light');
    this.screen = 'PLAYING';
  }

  private finalizeRunRecord(): void {
    const h = this.board.hero;
    this.save.totalRuns += 1;
    this.save.totalKills += h.kills;
    if (h.score > this.save.bestScore) {
      this.save.bestScore = h.score;
      this.isNewRecord = true;
    }
    if (h.floor > this.save.bestFloor) {
      this.save.bestFloor = h.floor;
    }
    persistSaveData(this.platform, this.save);
  }

  private playFeedbackForEvents(events: BoardEvent[]): void {
    let playedMain = false;

    for (const ev of events) {
      if (ev.type === 'hero_dead') {
        this.audio.play('gameover');
        this.platform.vibrateShort('heavy');
        return;
      }
      if (ev.type === 'explosion') {
        this.audio.play('bomb');
        this.platform.vibrateShort('heavy');
        playedMain = true;
      } else if (ev.type === 'boss_spawn') {
        this.audio.play('boss_spawn');
        this.platform.vibrateShort('medium');
        playedMain = true;
      } else if (ev.type === 'damage' && ev.source === 'crit') {
        this.audio.play('crit');
        this.platform.vibrateShort('medium');
        playedMain = true;
      } else if (ev.type === 'damage' && ev.target === 'hero') {
        this.audio.play('hit');
        this.platform.vibrateShort('medium');
        playedMain = true;
      } else if (ev.type === 'damage' && ev.target === 'enemy') {
        if (!playedMain) {
          this.audio.play('slash');
          this.platform.vibrateShort('light');
          playedMain = true;
        }
      } else if (ev.type === 'heal') {
        this.audio.play('heal');
        playedMain = true;
      } else if (ev.type === 'shield') {
        if (!playedMain) {
          this.audio.play('shield');
          playedMain = true;
        }
      } else if (ev.type === 'equip') {
        this.audio.play('shield');
        this.platform.vibrateShort('light');
        playedMain = true;
      } else if (ev.type === 'gold' || ev.type === 'chest_open') {
        if (!playedMain) {
          this.audio.play('coin');
          playedMain = true;
        }
      }
    }

    if (!playedMain) {
      this.audio.play('move');
    }
  }

  private buildShareTitle(): string {
    const h = this.board.hero;
    if (h.score > 0) {
      return `我在《一格勇者》闯到第 ${h.floor} 层，砍翻 ${h.kills} 只怪拿下 ${h.score} 分！敢来破纪录吗？`;
    }
    return `像素 3×3 棋盘肉鸽《一格勇者》，单手刷怪超上头，来比比谁能下得更深！`;
  }

  private update(dt: number): void {
    this.particles.update(dt);
    if (this.particles.hitstopTime > 0) return;

    this.renderer.update(dt);

    if (!this.renderer.isAnimating()) {
      if (this.pendingGameOver) {
        this.pendingGameOver = false;
        this.screen = 'GAME_OVER';
        return;
      }
      if (this.pendingRelicDraft) {
        this.pendingRelicDraft = false;
        this.screen = 'RELIC_DRAFT';
        this.audio.play('relic');
        return;
      }
      if (this.queuedDir && this.screen === 'PLAYING') {
        const nextDir = this.queuedDir;
        this.queuedDir = null;
        this.executeMove(nextDir);
      }
    }
  }

  private render(): void {
    this.renderer.render(
      this.ctx,
      this.screen,
      this.board,
      this.save,
      this.particles,
      this.isNewRecord,
    );
  }
}
