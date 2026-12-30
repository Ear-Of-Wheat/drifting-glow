import type { FacingDirection, ScarfNode, Vec2 } from './types';

const SEGMENT_LENGTH = 15;
const MAX_STEP = 1 / 120;
const MAX_FRAME_TIME = 0.1;
const CONSTRAINT_PASSES = 8;

type ScarfNodeView = { readonly [Key in keyof ScarfNode]: Readonly<ScarfNode[Key]> };

export class ScarfPhysics {
  private readonly chain: ScarfNode[] = [];
  private time = 0;
  private previousStep = 0;

  constructor(private readonly nodeCount: 6 | 7 | 8 = 7) {}

  /** 节点从颈部到围巾末端排列，首次 update 时就位。 */
  get nodes(): readonly ScarfNodeView[] {
    return this.chain;
  }

  /** dt 使用秒，速度使用逻辑像素/秒。 */
  update(dt: number, anchorPos: Readonly<Vec2>, playerVelocityX: number, facing: FacingDirection): void {
    if (!Number.isFinite(anchorPos.x) || !Number.isFinite(anchorPos.y)) return;

    const head = this.chain[0];
    const dx = anchorPos.x - (head?.position.x ?? anchorPos.x);
    const dy = anchorPos.y - (head?.position.y ?? anchorPos.y);
    if (!head || Math.hypot(dx, dy) > SEGMENT_LENGTH * (this.nodeCount - 1) * 2) {
      this.resetChain(anchorPos, facing);
    }

    const duration = Number.isFinite(dt) ? Math.max(0, Math.min(dt, MAX_FRAME_TIME)) : 0;
    const { x: startX, y: startY } = this.chain[0].position;
    if (duration === 0) {
      for (const { position, prevPosition } of this.chain) {
        position.x += anchorPos.x - startX;
        position.y += anchorPos.y - startY;
        prevPosition.x += anchorPos.x - startX;
        prevPosition.y += anchorPos.y - startY;
      }
      this.pinHead(anchorPos.x, anchorPos.y);
      return;
    }

    const velocity = Number.isFinite(playerVelocityX) ? playerVelocityX : 0;
    const steps = Math.ceil(duration / MAX_STEP);
    const step = duration / steps;
    for (let index = 1; index <= steps; index++) {
      const fraction = index / steps;
      this.pinHead(startX + (anchorPos.x - startX) * fraction, startY + (anchorPos.y - startY) * fraction);
      this.integrate(step, velocity, facing);
      this.relaxDistances();
    }
    this.chain[0].position.x = anchorPos.x;
    this.chain[0].position.y = anchorPos.y;
  }

  private resetChain(anchor: Readonly<Vec2>, facing: FacingDirection): void {
    this.chain.length = 0;
    this.previousStep = 0;
    for (let index = 0; index < this.nodeCount; index++) {
      const distance = index * SEGMENT_LENGTH;
      const position = { x: anchor.x - facing * distance * 0.8, y: anchor.y + distance * 0.6 };
      this.chain.push({ position, prevPosition: { ...position }, width: 13 - 9 * index / (this.nodeCount - 1) });
    }
  }

  private pinHead(x: number, y: number): void {
    const { position, prevPosition } = this.chain[0];
    prevPosition.x = position.x;
    prevPosition.y = position.y;
    position.x = x;
    position.y = y;
  }

  private integrate(step: number, velocity: number, facing: FacingDirection): void {
    this.time += step;
    const momentum = this.previousStep > 0 ? step / this.previousStep * Math.exp(-5 * step) : 0;
    this.previousStep = step;
    const airflow = -145 * Math.tanh(velocity / 95) - 48 * facing;
    for (let index = 1; index < this.chain.length; index++) {
      const { position, prevPosition } = this.chain[index];
      const wind = 28 * Math.sin(2.2 * this.time - index * 0.55);
      const nextX = position.x + (position.x - prevPosition.x) * momentum + (airflow + wind) * step ** 2;
      const nextY = position.y + (position.y - prevPosition.y) * momentum + 82 * step ** 2;
      prevPosition.x = position.x;
      prevPosition.y = position.y;
      position.x = nextX;
      position.y = nextY;
    }
  }

  private relaxDistances(): void {
    for (let pass = 0; pass < CONSTRAINT_PASSES; pass++) {
      for (let index = 1; index < this.chain.length; index++) {
        const parent = this.chain[index - 1].position;
        const child = this.chain[index].position;
        const dx = child.x - parent.x;
        const dy = child.y - parent.y;
        const distance = Math.hypot(dx, dy);
        const parentWeight = index === 1 ? 0 : 0.5;
        const stretch = distance - SEGMENT_LENGTH;
        const correctionX = distance > 0 ? dx / distance * stretch : 0;
        const correctionY = distance > 0 ? dy / distance * stretch : -SEGMENT_LENGTH;
        parent.x += correctionX * parentWeight;
        parent.y += correctionY * parentWeight;
        child.x -= correctionX * (1 - parentWeight);
        child.y -= correctionY * (1 - parentWeight);
      }
    }
  }
}
