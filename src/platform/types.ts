import type { KeyValueStorage } from '../game/storage';
import type { Direction } from '../game/types';

export interface SafeInsets {
  top: number;
  bottom: number;
}

export interface ViewportInfo {
  width: number;
  height: number;
  dpr: number;
  safeInsets: SafeInsets;
}

export type KeyAction =
  | { type: 'dir'; dir: Direction }
  | { type: 'confirm' }
  | { type: 'mute' }
  | { type: 'restart' }
  | { type: 'relic_slot'; index: number };

export interface SharePayload {
  title: string;
}

export interface PlatformAdapter extends KeyValueStorage {
  readonly name: 'web' | 'wx';
  getCanvas(): HTMLCanvasElement;
  createOffscreenCanvas(width: number, height: number): HTMLCanvasElement;
  getViewport(): ViewportInfo;
  onResize(cb: () => void): void;
  onPointerStart(cb: (x: number, y: number) => void): void;
  onPointerMove(cb: (x: number, y: number) => void): void;
  onPointerEnd(cb: (x: number, y: number) => void): void;
  onKeyAction?(cb: (action: KeyAction) => void): void;
  onLifecycle(onHide: () => void, onShow: () => void): void;
  createAudioContext(): AudioContext | null;
  setupShare(getPayload: () => SharePayload): void;
  triggerShare(payload: SharePayload): Promise<string | null>;
  vibrateShort(style: 'light' | 'medium' | 'heavy'): void;
}
