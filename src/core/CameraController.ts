import type { CameraState, FacingDirection } from './types';

const FOLLOW_RATE = 5;
const LOOK_AHEAD_FRACTION = 0.1;
const DEFAULT_DEADZONE = 12;

export class CameraController {
  private readonly camera: CameraState;
  private viewportWidth = 0;
  private dragging = false;
  private lastPlayerX: number | undefined;

  constructor(worldWidth: number, viewportWidth: number, initialX = 0) {
    this.camera = {
      mode: 'follow',
      x: Number.isFinite(initialX) ? initialX : 0,
      targetX: Number.isFinite(initialX) ? initialX : 0,
      worldWidth: Number.isFinite(worldWidth) ? Math.max(0, worldWidth) : 0,
      deadzone: DEFAULT_DEADZONE,
      lookAheadOffset: 0,
    };
    this.setViewportWidth(viewportWidth);
  }

  get state(): Readonly<CameraState> {
    return { ...this.camera };
  }

  /** 宽度和坐标均使用定高视口下的逻辑像素。 */
  setViewportWidth(viewportWidth: number): void {
    if (Number.isNaN(viewportWidth)) return;

    this.viewportWidth = Math.max(0, viewportWidth);
    this.camera.lookAheadOffset = Math.min(this.viewportWidth, this.camera.worldWidth) * LOOK_AHEAD_FRACTION;
    this.camera.x = this.clamp(this.camera.x);
    this.camera.targetX = this.clamp(this.camera.targetX);
  }

  /** dt 以秒为单位。自由预览期间检测到主角移动时恢复跟随。 */
  update(dt: number, playerX: number, facing: FacingDirection): Readonly<CameraState> {
    if (!Number.isFinite(playerX)) return this.state;

    if (this.camera.mode === 'free_drag' && this.lastPlayerX !== undefined && playerX !== this.lastPlayerX) {
      this.returnToFollow();
    }
    this.lastPlayerX = playerX;
    if (this.camera.mode === 'free_drag') return this.state;

    const desiredX = playerX - this.viewportWidth / 2 + facing * this.camera.lookAheadOffset;
    const { targetX, deadzone } = this.camera;
    // 在目标坐标上应用死区，持续缓动时不会反复移动追踪目标。
    const deadzoneTarget = Math.max(desiredX - deadzone, Math.min(desiredX + deadzone, targetX));
    this.camera.targetX = this.clamp(deadzoneTarget);
    if (Number.isFinite(dt) && dt > 0) {
      const blend = -Math.expm1(-FOLLOW_RATE * dt);
      this.camera.x = this.clamp(this.camera.x + (this.camera.targetX - this.camera.x) * blend);
    }
    return this.state;
  }

  startDrag(): void {
    this.camera.mode = 'free_drag';
    this.camera.targetX = this.camera.x;
    this.dragging = true;
  }

  /** deltaX 为指针的逻辑像素位移，画面随指针移动。 */
  dragBy(deltaX: number): void {
    if (!this.dragging || !Number.isFinite(deltaX)) return;

    this.camera.x = this.clamp(this.camera.x - deltaX);
    this.camera.targetX = this.camera.x;
  }

  endDrag(): void {
    this.dragging = false;
  }

  returnToFollow(): void {
    this.endDrag();
    this.camera.mode = 'follow';
  }

  snapToPlayer(playerX: number, facing: FacingDirection): void {
    this.returnToFollow();
    this.update(0, playerX, facing);
    this.camera.x = this.camera.targetX;
  }

  private clamp(x: number): number {
    return Math.max(0, Math.min(x, Math.max(0, this.camera.worldWidth - this.viewportWidth)));
  }
}
