export type Act5RoomId = 'dock' | 'meadow' | 'greenhouse' | 'pavilion';
export type Act5PetalId = 'gold_petal' | 'rose_petal' | 'mist_petal';
export type Act5TimeSlotId = 'morning' | 'rain' | 'dusk' | 'night';
export type Act5EmblemId = 'act1' | 'act2' | 'act3' | 'act4';

/** 五音风铃目标档位（0=低, 1=中, 2=高） */
export const CHIME_TARGET_LEVELS: readonly [number, number, number, number, number] = [0, 2, 1, 2, 1] as const;

/** 时光日晷四个时间槽位顺序与正确对应徽章 */
export const SUNDIAL_SLOTS: readonly Act5TimeSlotId[] = ['morning', 'rain', 'dusk', 'night'] as const;
export const SUNDIAL_EXPECTED: Readonly<Record<Act5TimeSlotId, Act5EmblemId>> = {
  morning: 'act1',
  rain: 'act2',
  dusk: 'act3',
  night: 'act4',
} as const;

const VALID_PETALS: readonly Act5PetalId[] = ['gold_petal', 'rose_petal', 'mist_petal'] as const;

function normDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export interface Act5PuzzleSave {
  chimeLevels: [number, number, number, number, number];
  chimesSolved: boolean;
  glassAngles: [number, number, number];
  glassSolved: boolean;
  sundialSlots: Record<Act5TimeSlotId, Act5EmblemId | null>;
  sundialPointerAngle: number;
  sundialSolved: boolean;
  petals: Act5PetalId[];
  flowerBloomed: boolean;
  guiButterflyAwakened?: boolean;
  ribbonTied: boolean;
}

export interface Act5Progress {
  room: Act5RoomId;
  puzzle: Act5PuzzleSave;
}

export function isAct5PuzzleSave(value: unknown): value is Act5PuzzleSave {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.chimeLevels) &&
    v.chimeLevels.length === 5 &&
    typeof v.chimesSolved === 'boolean' &&
    Array.isArray(v.glassAngles) &&
    v.glassAngles.length === 3 &&
    typeof v.glassSolved === 'boolean' &&
    typeof v.sundialSlots === 'object' &&
    v.sundialSlots !== null &&
    typeof v.sundialPointerAngle === 'number' &&
    typeof v.sundialSolved === 'boolean' &&
    Array.isArray(v.petals)
  );
}

export function isAct5Progress(value: unknown): value is Act5Progress {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const validRoom = v.room === 'dock' || v.room === 'meadow' || v.room === 'greenhouse' || v.room === 'pavilion';
  return validRoom && isAct5PuzzleSave(v.puzzle);
}

/**
 * 终幕《微光归屿》三段式解谜状态机（100% 纯 TypeScript）
 * 1. wind_chimes：镜一渡口五音风铃调音共鸣 → 获得「琉璃花瓣匙」，解锁镜二破晓花海小径
 * 2. stained_glass：镜三温室花房三层同心圆彩窗拼合 → 获得「破晓棱镜芯」，解锁镜二通往山顶钟亭小路
 * 3. sundial_echo：镜四归屿钟亭嵌入四幕徽章并拨动指针至「破晓」 → 点亮灯塔切入镜五重逢之晨
 */
export class Act5PuzzleEngine {
  private chimeLevels: [number, number, number, number, number] = [1, 0, 2, 0, 2];
  private chimesSolved = false;
  private glassAngles: [number, number, number] = [90, 180, 270];
  private glassSolved = false;
  private sundialSlots: Record<Act5TimeSlotId, Act5EmblemId | null> = {
    morning: null,
    rain: null,
    dusk: null,
    night: null,
  };
  private sundialPointerAngle = 180;
  private sundialSolved = false;
  private readonly petals = new Set<Act5PetalId>();
  private flowerBloomed = false;
  private guiButterflyAwakened = false;
  private ribbonTied = false;

  get isChimesSolved(): boolean {
    return this.chimesSolved;
  }

  get hasPetalKey(): boolean {
    return this.chimesSolved;
  }

  get isGlassSolved(): boolean {
    return this.glassSolved;
  }

  get hasDawnPrismCore(): boolean {
    return this.glassSolved;
  }

  get isSundialSolved(): boolean {
    return this.sundialSolved;
  }

  get dawnLit(): boolean {
    return this.sundialSolved;
  }

  get isFlowerBloomed(): boolean {
    return this.flowerBloomed;
  }

  get isGuiButterflyAwakened(): boolean {
    return this.guiButterflyAwakened;
  }

  get isRibbonTied(): boolean {
    return this.ribbonTied;
  }

  get currentChimeLevels(): readonly [number, number, number, number, number] {
    return [...this.chimeLevels] as [number, number, number, number, number];
  }

  get currentGlassAngles(): readonly [number, number, number] {
    return [...this.glassAngles] as [number, number, number];
  }

  get currentSundialSlots(): Readonly<Record<Act5TimeSlotId, Act5EmblemId | null>> {
    return { ...this.sundialSlots };
  }

  get currentSundialPointer(): number {
    return this.sundialPointerAngle;
  }

  get collectedPetals(): readonly Act5PetalId[] {
    return [...this.petals];
  }

  isChimeAligned(index: number): boolean {
    if (index < 0 || index >= 5) return false;
    return this.chimeLevels[index] === CHIME_TARGET_LEVELS[index];
  }

  cycleChime(index: number): { level: number; aligned: boolean; justSolved: boolean } {
    if (index < 0 || index >= 5) {
      return { level: 0, aligned: false, justSolved: false };
    }
    if (this.chimesSolved) {
      return { level: this.chimeLevels[index], aligned: true, justSolved: false };
    }
    const next = (this.chimeLevels[index] + 1) % 3;
    this.chimeLevels[index] = next;
    const aligned = next === CHIME_TARGET_LEVELS[index];
    const allAligned = this.chimeLevels.every((lv, i) => lv === CHIME_TARGET_LEVELS[i]);
    const justSolved = allAligned && !this.chimesSolved;
    if (justSolved) this.chimesSolved = true;
    return { level: next, aligned, justSolved };
  }

  isGlassRingAligned(index: number): boolean {
    if (index < 0 || index >= 3) return false;
    return normDeg(this.glassAngles[index]) === 0;
  }

  rotateGlassRing(index: number, deltaDeg = 45): { angle: number; aligned: boolean; justSolved: boolean } {
    if (index < 0 || index >= 3) {
      return { angle: 0, aligned: false, justSolved: false };
    }
    if (this.glassSolved) {
      return { angle: 0, aligned: true, justSolved: false };
    }
    const next = normDeg(this.glassAngles[index] + deltaDeg);
    this.glassAngles[index] = next;
    const aligned = next === 0;
    const allAligned = this.glassAngles.every(a => normDeg(a) === 0);
    const justSolved = allAligned && !this.glassSolved;
    if (justSolved) this.glassSolved = true;
    return { angle: next, aligned, justSolved };
  }

  areAllEmblemsPlaced(): boolean {
    return SUNDIAL_SLOTS.every(slot => this.sundialSlots[slot] === SUNDIAL_EXPECTED[slot]);
  }

  placeEmblem(slot: Act5TimeSlotId, emblem: Act5EmblemId): { correct: boolean; allPlaced: boolean } {
    if (this.sundialSolved) {
      return { correct: true, allPlaced: true };
    }
    const correct = SUNDIAL_EXPECTED[slot] === emblem;
    if (correct) {
      this.sundialSlots[slot] = emblem;
    }
    return { correct, allPlaced: this.areAllEmblemsPlaced() };
  }

  rotateSundialPointer(deltaDeg = 45): { angle: number; atDawn: boolean; justSolved: boolean } {
    if (this.sundialSolved) {
      return { angle: 0, atDawn: true, justSolved: false };
    }
    const next = normDeg(this.sundialPointerAngle + deltaDeg);
    this.sundialPointerAngle = next;
    const atDawn = next === 0;
    const justSolved = atDawn && this.areAllEmblemsPlaced();
    if (justSolved) this.sundialSolved = true;
    return { angle: next, atDawn, justSolved };
  }

  bloomFlower(): boolean {
    if (this.flowerBloomed) return false;
    this.flowerBloomed = true;
    return true;
  }

  awakenGuiButterfly(): boolean {
    if (this.guiButterflyAwakened) return false;
    this.guiButterflyAwakened = true;
    this.flowerBloomed = true;
    return true;
  }

  tieRibbon(): boolean {
    if (this.ribbonTied) return false;
    this.ribbonTied = true;
    return true;
  }

  collectPetal(id: Act5PetalId): { added: boolean; allCollected: boolean } {
    if (!VALID_PETALS.includes(id)) {
      return { added: false, allCollected: this.petals.size === VALID_PETALS.length };
    }
    const before = this.petals.size;
    this.petals.add(id);
    return {
      added: this.petals.size > before,
      allCollected: this.petals.size === VALID_PETALS.length,
    };
  }

  getCurrentHint(): string {
    if (!this.chimesSolved) {
      return '浅滩渡口的五串琉璃风铃在晨雾里轻轻摇晃，试着轻触拱门调准五声音阶吧。';
    }
    if (!this.glassSolved) {
      return '沿着破晓花海小径向右走入记忆温室花房，旋转三层四季彩窗拼合前四幕的风景吧。';
    }
    if (!this.sundialSolved) {
      return '回到破晓花海小径，顺着中景亮起微光的小路登上归屿钟亭，用时光日晷唤醒晨光灯塔吧。';
    }
    return '重逢之晨已经降临，可以自由漫步回望花海与灯塔，或轻触中央晨光开启尾声与明信片。';
  }

  serialize(): Act5PuzzleSave {
    return {
      chimeLevels: [...this.chimeLevels] as [number, number, number, number, number],
      chimesSolved: this.chimesSolved,
      glassAngles: [...this.glassAngles] as [number, number, number],
      glassSolved: this.glassSolved,
      sundialSlots: { ...this.sundialSlots },
      sundialPointerAngle: this.sundialPointerAngle,
      sundialSolved: this.sundialSolved,
      petals: [...this.petals],
      flowerBloomed: this.flowerBloomed,
      guiButterflyAwakened: this.guiButterflyAwakened,
      ribbonTied: this.ribbonTied,
    };
  }

  restore(save: Act5PuzzleSave): void {
    this.chimeLevels = [
      Math.max(0, Math.min(2, Number(save.chimeLevels[0]) || 0)),
      Math.max(0, Math.min(2, Number(save.chimeLevels[1]) || 0)),
      Math.max(0, Math.min(2, Number(save.chimeLevels[2]) || 0)),
      Math.max(0, Math.min(2, Number(save.chimeLevels[3]) || 0)),
      Math.max(0, Math.min(2, Number(save.chimeLevels[4]) || 0)),
    ];
    this.chimesSolved = Boolean(save.chimesSolved);
    this.glassAngles = [
      normDeg(Number(save.glassAngles[0]) || 0),
      normDeg(Number(save.glassAngles[1]) || 0),
      normDeg(Number(save.glassAngles[2]) || 0),
    ];
    this.glassSolved = Boolean(save.glassSolved);
    for (const slot of SUNDIAL_SLOTS) {
      const val = save.sundialSlots[slot];
      this.sundialSlots[slot] = val === SUNDIAL_EXPECTED[slot] ? val : null;
    }
    this.sundialPointerAngle = normDeg(Number(save.sundialPointerAngle) || 0);
    this.sundialSolved = Boolean(save.sundialSolved);
    this.petals.clear();
    for (const p of save.petals) {
      if (VALID_PETALS.includes(p)) this.petals.add(p);
    }
    this.flowerBloomed = Boolean(save.flowerBloomed);
    this.guiButterflyAwakened = Boolean(save.guiButterflyAwakened ?? save.flowerBloomed);
    this.ribbonTied = Boolean(save.ribbonTied);
  }
}
