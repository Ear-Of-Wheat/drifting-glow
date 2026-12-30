import type { FacingDirection, LanternState, Vec2 } from './types';

const HORIZONTAL_OFFSET = 72;
const HOVER_HEIGHT = 94;
const RAISED_HEIGHT = 42;
const MAX_STEP = 1 / 120;

export class LanternFollow {
  private readonly lantern: LanternState = {
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    glowRadius: 96,
    isRaised: false,
  };
  private lastPlayerPosition: Vec2 | undefined;
  private horizontalOffset = 0;
  private time = 0;

  get state(): LanternState {
    return {
      ...this.lantern,
      position: { ...this.lantern.position },
      velocity: { ...this.lantern.velocity },
    };
  }

  setRaised(isRaised: boolean): void {
    this.lantern.isRaised = isRaised;
  }

  /** dt 以秒为单位。首次更新将风灯放到主角身前。 */
  update(dt: number, playerPosition: Readonly<Vec2>, facing: FacingDirection): LanternState {
    if (!Number.isFinite(playerPosition.x) || !Number.isFinite(playerPosition.y)) return this.state;

    const targetOffset = HORIZONTAL_OFFSET * facing;
    const hoverHeight = HOVER_HEIGHT + (this.lantern.isRaised ? RAISED_HEIGHT : 0);
    const previousPosition = this.lastPlayerPosition ?? playerPosition;
    const { position, velocity } = this.lantern;
    if (!this.lastPlayerPosition) {
      this.horizontalOffset = targetOffset;
      position.x = playerPosition.x + targetOffset;
      position.y = playerPosition.y - hoverHeight;
    }
    this.lastPlayerPosition = { ...playerPosition };

    if (!Number.isFinite(dt) || dt <= 0) return this.state;

    const duration = Math.min(dt, 0.25);
    const steps = Math.ceil(duration / MAX_STEP);
    const step = duration / steps;
    const turnBlend = -Math.expm1(-9 * step);
    const damping = Math.exp(-9 * step);
    const glowTarget = this.lantern.isRaised ? 125 : 96;
    const glowBlend = -Math.expm1(-5 * step);

    for (let index = 1; index <= steps; index++) {
      this.time += step;
      this.horizontalOffset += (targetOffset - this.horizontalOffset) * turnBlend;
      const fraction = index / steps;
      const playerX = previousPosition.x + (playerPosition.x - previousPosition.x) * fraction;
      const playerY = previousPosition.y + (playerPosition.y - previousPosition.y) * fraction;
      const targetX = playerX + this.horizontalOffset;
      const targetY = playerY - hoverHeight + 5 * Math.sin(2.5 * this.time);
      velocity.x = (velocity.x + (targetX - position.x) * 36 * step) * damping;
      velocity.y = (velocity.y + (targetY - position.y) * 36 * step) * damping;
      position.x += velocity.x * step;
      position.y += velocity.y * step;
      const glow = glowTarget + 4 * Math.sin(1.8 * this.time);
      this.lantern.glowRadius += (glow - this.lantern.glowRadius) * glowBlend;
    }
    return this.state;
  }
}
