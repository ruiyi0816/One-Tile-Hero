import type { KeyAction, PlatformAdapter, SharePayload, ViewportInfo } from './types';

export class WebPlatformAdapter implements PlatformAdapter {
  public readonly name = 'web' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private activePointerId: number | null = null;

  constructor(canvasId = 'game-canvas', containerId = 'game-container') {
    const canvas = document.getElementById(canvasId);
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error(`Canvas element #${canvasId} not found`);
    }
    this.canvas = canvas;
    this.container = document.getElementById(containerId) ?? document.body;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  public createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    return off;
  }

  public getViewport(): ViewportInfo {
    const rect = this.container.getBoundingClientRect();
    return {
      width: Math.max(1, Math.round(rect.width || window.innerWidth)),
      height: Math.max(1, Math.round(rect.height || window.innerHeight)),
      dpr: window.devicePixelRatio || 1,
      safeInsets: { top: 0, bottom: 0 },
    };
  }

  public onResize(cb: () => void): void {
    window.addEventListener('resize', cb);
  }

  private getLocalPoint(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  public onPointerStart(cb: (x: number, y: number) => void): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
      const p = this.getLocalPoint(e);
      cb(p.x, p.y);
    });
  }

  public onPointerMove(cb: (x: number, y: number) => void): void {
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.activePointerId !== e.pointerId) return;
      const p = this.getLocalPoint(e);
      cb(p.x, p.y);
    });
  }

  public onPointerEnd(cb: (x: number, y: number) => void): void {
    const endHandler = (e: PointerEvent) => {
      if (this.activePointerId !== e.pointerId) return;
      this.activePointerId = null;
      const p = this.getLocalPoint(e);
      cb(p.x, p.y);
    };
    this.canvas.addEventListener('pointerup', endHandler);
    this.canvas.addEventListener('pointercancel', endHandler);
  }

  public onKeyAction(cb: (action: KeyAction) => void): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          e.preventDefault();
          cb({ type: 'dir', dir: 'up' });
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          e.preventDefault();
          cb({ type: 'dir', dir: 'down' });
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          e.preventDefault();
          cb({ type: 'dir', dir: 'left' });
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          e.preventDefault();
          cb({ type: 'dir', dir: 'right' });
          break;
        case 'Enter':
        case ' ':
          e.preventDefault();
          cb({ type: 'confirm' });
          break;
        case 'm':
        case 'M':
          cb({ type: 'mute' });
          break;
        case 'r':
        case 'R':
          cb({ type: 'restart' });
          break;
        case '1':
          cb({ type: 'relic_slot', index: 0 });
          break;
        case '2':
          cb({ type: 'relic_slot', index: 1 });
          break;
        case '3':
          cb({ type: 'relic_slot', index: 2 });
          break;
      }
    });
  }

  public onLifecycle(onHide: () => void, onShow: () => void): void {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) onHide();
      else onShow();
    });
  }

  public createAudioContext(): AudioContext | null {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    return new AudioCtx();
  }

  public getStorage(key: string): string | null {
    return window.localStorage.getItem(key);
  }

  public setStorage(key: string, value: string): void {
    window.localStorage.setItem(key, value);
  }

  public setupShare(_getPayload: () => SharePayload): void {
    // No-op in desktop browser
  }

  public async triggerShare(payload: SharePayload): Promise<string | null> {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(payload.title);
        return '战绩已复制到剪贴板!';
      }
    } catch {
      // Fallback handled below
    }
    return '截图发给好友来破纪录吧!';
  }

  public vibrateShort(_style: 'light' | 'medium' | 'heavy'): void {
    // Desktop browsers don't require haptics
  }
}
