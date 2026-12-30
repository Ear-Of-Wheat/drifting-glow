import type { Act1PuzzleSave, Act1PuzzleState, SignpostId, SignpostState } from './types';

const SIGNPOST_IDS = ['signpost_1', 'signpost_2', 'signpost_3'] as const satisfies readonly SignpostId[];
const DEFAULT_SIGNPOSTS: Readonly<Record<SignpostId, Readonly<SignpostState>>> = {
  signpost_1: { angle: 90, targetAngle: 0 },
  signpost_2: { angle: 180, targetAngle: 90 },
  signpost_3: { angle: 270, targetAngle: 180 },
};
const ANGLE_TOLERANCE = 0.5;
const FEATHER_TOTAL = 3;

export function isAct1PuzzleSave(value: unknown): value is Act1PuzzleSave {
  if (typeof value !== 'object' || value === null
    || !('windLogRead' in value) || typeof value.windLogRead !== 'boolean'
    || !('steleRevealed' in value) || typeof value.steleRevealed !== 'boolean'
    || (value.steleRevealed && !value.windLogRead)
    || !('featherIds' in value) || !Array.isArray(value.featherIds) || value.featherIds.length > FEATHER_TOTAL
    || !value.featherIds.every(id => typeof id === 'string' && id.length > 0)
    || new Set(value.featherIds).size !== value.featherIds.length
    || !('signpostAngles' in value) || typeof value.signpostAngles !== 'object' || value.signpostAngles === null) return false;
  const angles = value.signpostAngles as Partial<Record<SignpostId, unknown>>;
  return SIGNPOST_IDS.every(id => Number.isFinite(angles[id]));
}

function normalizeAngle(angle: number): number {
  return ((angle % 360) + 360) % 360;
}

function copySignposts(source: Readonly<Record<SignpostId, Readonly<SignpostState>>>): Record<SignpostId, SignpostState> {
  const copy = (id: SignpostId): SignpostState => {
    const { angle, targetAngle } = source[id];
    if (!Number.isFinite(angle) || !Number.isFinite(targetAngle)) {
      throw new RangeError(`${id} requires finite angles in degrees`);
    }
    return { angle: normalizeAngle(angle), targetAngle: normalizeAngle(targetAngle) };
  };
  return { signpost_1: copy('signpost_1'), signpost_2: copy('signpost_2'), signpost_3: copy('signpost_3') };
}

export class PuzzleEngine {
  private windLogRead = false;
  private steleRevealed = false;
  private completed = false;
  private readonly signposts: Record<SignpostId, SignpostState>;
  private readonly feathers = new Set<string>();

  constructor(signposts: Readonly<Record<SignpostId, Readonly<SignpostState>>> = DEFAULT_SIGNPOSTS) {
    this.signposts = copySignposts(signposts);
  }

  get state(): Act1PuzzleState {
    return {
      windLogRead: this.windLogRead,
      steleRevealed: this.steleRevealed,
      signposts: {
        signpost_1: { ...this.signposts.signpost_1 },
        signpost_2: { ...this.signposts.signpost_2 },
        signpost_3: { ...this.signposts.signpost_3 },
      },
      cloudBridgeAppeared: this.completed,
      act1_completed: this.completed,
      collectedFeatherIds: [...this.feathers],
    };
  }

  serialize(): Act1PuzzleSave {
    return {
      windLogRead: this.windLogRead,
      steleRevealed: this.steleRevealed,
      signpostAngles: {
        signpost_1: this.signposts.signpost_1.angle,
        signpost_2: this.signposts.signpost_2.angle,
        signpost_3: this.signposts.signpost_3.angle,
      },
      featherIds: [...this.feathers],
    };
  }

  restore(value: unknown): boolean {
    if (!isAct1PuzzleSave(value)) return false;
    this.windLogRead = value.windLogRead;
    this.steleRevealed = value.steleRevealed;
    for (const id of SIGNPOST_IDS) this.signposts[id].angle = normalizeAngle(value.signpostAngles[id]);
    this.feathers.clear();
    for (const id of value.featherIds) this.feathers.add(id);
    this.completed = this.steleRevealed && SIGNPOST_IDS.every(id => this.isSignpostAligned(id));
    return true;
  }

  readWindLog(): boolean {
    if (this.windLogRead) return false;

    this.windLogRead = true;
    return true;
  }

  /** 在石碑处交互时传入当前风灯是否举起。 */
  revealStele(isLanternRaised: boolean): boolean {
    if (!this.windLogRead || !isLanternRaised || this.steleRevealed) return false;

    this.steleRevealed = true;
    this.checkCompletion();
    return true;
  }

  setSignpostAngle(id: SignpostId, angle: number): boolean {
    if (!this.steleRevealed || this.completed || !SIGNPOST_IDS.includes(id) || !Number.isFinite(angle)) return false;

    this.signposts[id].angle = normalizeAngle(angle);
    this.checkCompletion();
    return true;
  }

  isSignpostAligned(id: SignpostId): boolean {
    const { angle, targetAngle } = this.signposts[id];
    const difference = Math.abs(angle - targetAngle);
    return Math.min(difference, 360 - difference) <= ANGLE_TOLERANCE;
  }

  /** 羽毛 ID 由场景提供，应在第一幕内唯一。 */
  collectFeather(id: string): boolean {
    if (!id || this.feathers.has(id) || this.feathers.size >= FEATHER_TOTAL) return false;

    this.feathers.add(id);
    return true;
  }

  getCurrentHint(): string {
    if (!this.windLogRead) return '可以先去邮亭看看，桌上的《旧驿风向日志》也许留着一点线索。';
    if (!this.steleRevealed) return '到断桥边举起风灯照一照石碑吧，暖光里也许藏着旧记号。';
    if (!this.completed) return '沿着石碑上的风向记号，慢慢转动三座歪斜的路牌吧。';

    const remaining = FEATHER_TOTAL - this.feathers.size;
    if (remaining > 0) return `云桥已经浮现。若想再走走，还有 ${remaining} 片小云雀的羽毛等着你。`;
    return '小云雀的三片羽毛都找到了。等你准备好，就沿着云桥继续走吧。';
  }

  private checkCompletion(): void {
    this.completed = SIGNPOST_IDS.every(id => this.isSignpostAligned(id));
  }
}
