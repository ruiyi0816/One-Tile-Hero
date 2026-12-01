import type { Direction } from '../game/types';

export interface GestureCallbacks {
  onSwipe: (dir: Direction) => void;
  onTap: (logicalX: number, logicalY: number) => void;
}

const SWIPE_THRESHOLD = 22;
const LIVE_SWIPE_THRESHOLD = 30;
const TAP_MAX_DRAG = 16;

export class GestureRecognizer {
  private active = false;
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private swipedDuringDrag = false;

  constructor(private readonly callbacks: GestureCallbacks) {}

  public handleStart(x: number, y: number): void {
    this.active = true;
    this.startX = x;
    this.startY = y;
    this.lastX = x;
    this.lastY = y;
    this.swipedDuringDrag = false;
  }

  public handleMove(x: number, y: number): void {
    if (!this.active || this.swipedDuringDrag) return;
    this.lastX = x;
    this.lastY = y;

    const dx = x - this.startX;
    const dy = y - this.startY;
    if (Math.hypot(dx, dy) >= LIVE_SWIPE_THRESHOLD) {
      this.swipedDuringDrag = true;
      this.callbacks.onSwipe(this.resolveDirection(dx, dy));
    }
  }

  public handleEnd(x: number, y: number): void {
    if (!this.active) return;
    this.active = false;

    if (this.swipedDuringDrag) return;

    const endX = Number.isFinite(x) ? x : this.lastX;
    const endY = Number.isFinite(y) ? y : this.lastY;
    const dx = endX - this.startX;
    const dy = endY - this.startY;
    const dist = Math.hypot(dx, dy);

    if (dist >= SWIPE_THRESHOLD) {
      this.callbacks.onSwipe(this.resolveDirection(dx, dy));
    } else if (dist <= TAP_MAX_DRAG) {
      this.callbacks.onTap(endX, endY);
    }
  }

  private resolveDirection(dx: number, dy: number): Direction {
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx > 0 ? 'right' : 'left';
    }
    return dy > 0 ? 'down' : 'up';
  }
}
