import type { PlatformAdapter, SharePayload, ViewportInfo } from './types';

interface WxTouch {
  clientX: number;
  clientY: number;
}

interface WxTouchEvent {
  touches: WxTouch[];
  changedTouches: WxTouch[];
}

interface WxWindowInfo {
  windowWidth: number;
  windowHeight: number;
  pixelRatio: number;
  safeArea?: {
    top: number;
    bottom: number;
  };
}

interface WxApi {
  createCanvas(): HTMLCanvasElement;
  getWindowInfo?(): WxWindowInfo;
  getSystemInfoSync(): WxWindowInfo;
  onWindowResize?(cb: () => void): void;
  onTouchStart(cb: (e: WxTouchEvent) => void): void;
  onTouchMove(cb: (e: WxTouchEvent) => void): void;
  onTouchEnd(cb: (e: WxTouchEvent) => void): void;
  onTouchCancel?(cb: (e: WxTouchEvent) => void): void;
  onHide(cb: () => void): void;
  onShow(cb: () => void): void;
  createWebAudioContext?(): AudioContext;
  getStorageSync(key: string): string;
  setStorageSync(key: string, data: string): void;
  showShareMenu?(opts: { withShareTicket?: boolean; menus?: string[] }): void;
  onShareAppMessage?(cb: () => { title: string }): void;
  shareAppMessage?(opts: { title: string }): void;
  vibrateShort?(opts: { type?: 'light' | 'medium' | 'heavy' }): void;
}

declare const wx: WxApi;

export class WxPlatformAdapter implements PlatformAdapter {
  public readonly name = 'wx' as const;
  private readonly mainCanvas: HTMLCanvasElement;
  private lastTouchX = 0;
  private lastTouchY = 0;

  constructor() {
    // First wx.createCanvas() creates the on-screen primary canvas
    this.mainCanvas = wx.createCanvas();
  }

  public getCanvas(): HTMLCanvasElement {
    return this.mainCanvas;
  }

  public createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
    // Subsequent wx.createCanvas() calls return offscreen canvases in WeChat Mini Game
    const off = wx.createCanvas();
    off.width = width;
    off.height = height;
    return off;
  }

  public getViewport(): ViewportInfo {
    const info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const safeTop = info.safeArea ? Math.max(0, info.safeArea.top) : 0;
    const safeBottom = info.safeArea ? Math.max(0, info.windowHeight - info.safeArea.bottom) : 0;
    return {
      width: info.windowWidth,
      height: info.windowHeight,
      dpr: info.pixelRatio || 1,
      safeInsets: {
        top: safeTop,
        bottom: safeBottom,
      },
    };
  }

  public onResize(cb: () => void): void {
    if (typeof wx.onWindowResize === 'function') {
      wx.onWindowResize(cb);
    }
  }

  public onPointerStart(cb: (x: number, y: number) => void): void {
    wx.onTouchStart((e) => {
      const t = e.changedTouches[0] ?? e.touches[0];
      if (!t) return;
      this.lastTouchX = t.clientX;
      this.lastTouchY = t.clientY;
      cb(t.clientX, t.clientY);
    });
  }

  public onPointerMove(cb: (x: number, y: number) => void): void {
    wx.onTouchMove((e) => {
      const t = e.touches[0] ?? e.changedTouches[0];
      if (!t) return;
      this.lastTouchX = t.clientX;
      this.lastTouchY = t.clientY;
      cb(t.clientX, t.clientY);
    });
  }

  public onPointerEnd(cb: (x: number, y: number) => void): void {
    const finish = (e: WxTouchEvent) => {
      const t = e.changedTouches[0] ?? e.touches[0];
      const x = t ? t.clientX : this.lastTouchX;
      const y = t ? t.clientY : this.lastTouchY;
      cb(x, y);
    };
    wx.onTouchEnd(finish);
    if (typeof wx.onTouchCancel === 'function') {
      wx.onTouchCancel(finish);
    }
  }

  public onLifecycle(onHide: () => void, onShow: () => void): void {
    wx.onHide(onHide);
    wx.onShow(onShow);
  }

  public createAudioContext(): AudioContext | null {
    try {
      if (typeof wx.createWebAudioContext === 'function') {
        return wx.createWebAudioContext();
      }
    } catch {
      // Fallback to silent mode on older WeChat base libraries
    }
    return null;
  }

  public getStorage(key: string): string | null {
    try {
      const val = wx.getStorageSync(key);
      return typeof val === 'string' && val.length > 0 ? val : null;
    } catch {
      return null;
    }
  }

  public setStorage(key: string, value: string): void {
    try {
      wx.setStorageSync(key, value);
    } catch {
      // Ignore storage failure
    }
  }

  public setupShare(getPayload: () => SharePayload): void {
    try {
      wx.showShareMenu?.({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline'],
      });
      wx.onShareAppMessage?.(() => ({
        title: getPayload().title,
      }));
    } catch {
      // Ignore outside WeChat runtime
    }
  }

  public async triggerShare(payload: SharePayload): Promise<string | null> {
    try {
      wx.shareAppMessage?.({ title: payload.title });
      return null;
    } catch {
      return '点击右上角“···”转发给好友!';
    }
  }

  public vibrateShort(style: 'light' | 'medium' | 'heavy'): void {
    try {
      wx.vibrateShort?.({ type: style });
    } catch {
      // Ignore if unsupported
    }
  }
}
