export type Act4RoomId = 'terrace' | 'study' | 'cloister';
export type Act4ConstellationId = 'wheat' | 'lantern' | 'boat';
export type Act4MoonTokenId = 'new_moon' | 'crescent_moon' | 'full_moon';

export const PRISM_TARGET_ANGLES: readonly [number, number, number] = [45, 135, 135] as const;
export const CONSTELLATION_IDS: readonly Act4ConstellationId[] = ['wheat', 'lantern', 'boat'] as const;
export const CONSTELLATION_STAR_COUNT = 4;
const VALID_TOKENS: readonly Act4MoonTokenId[] = ['new_moon', 'crescent_moon', 'full_moon'] as const;

export interface PrismPoint {
  readonly x: number;
  readonly y: number;
}

export interface PrismBeamTrace {
  readonly points: readonly PrismPoint[];
  readonly hitChart: boolean;
  readonly hitMirrors: readonly number[];
}

export const PRISM_BENCH = {
  width: 460,
  height: 224,
  pad: 14,
  emitter: { x: 92, y: 16 },
  mirrors: [
    { x: 92, y: 162, label: '镜 Ⅰ' },
    { x: 232, y: 162, label: '镜 Ⅱ' },
    { x: 232, y: 68, label: '镜 Ⅲ' },
  ] as const,
  chart: { x: 322, y: 34, width: 108, height: 68 },
} as const;

function normDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * 标准二维屏幕坐标系（X 向右、Y 向下）双面镜实时向量反射光路追踪：
 * r = d - 2 * dot(d, n) * n（上限 8 次反射防死循环）
 */
export function tracePrismBeam(mirrorAngles: readonly [number, number, number]): PrismBeamTrace {
  const points: PrismPoint[] = [{ ...PRISM_BENCH.emitter }];
  const hitMirrors: number[] = [];
  let ox: number = PRISM_BENCH.emitter.x;
  let oy: number = PRISM_BENCH.emitter.y;
  let dx = 0;
  let dy = 1;
  let lastMirror = -1;
  let hitChart = false;

  const { pad, width, height, mirrors, chart } = PRISM_BENCH;
  const maxX = width - pad;
  const maxY = height - pad;

  for (let bounce = 0; bounce < 8; bounce++) {
    // 1. 计算与盘面边界的交点距离
    let bestT = Infinity;
    let hitType: 'wall' | 'mirror' | 'chart' = 'wall';
    let hitMirrorIdx = -1;

    if (dx > 1e-6) bestT = Math.min(bestT, (maxX - ox) / dx);
    else if (dx < -1e-6) bestT = Math.min(bestT, (pad - ox) / dx);
    if (dy > 1e-6) bestT = Math.min(bestT, (maxY - oy) / dy);
    else if (dy < -1e-6) bestT = Math.min(bestT, (pad - oy) / dy);

    // 2. 检测是否先命中右侧星图卷轴（水平或斜向射入左边缘 x = chart.x）
    if (dx > 1e-6) {
      const tChart = (chart.x - ox) / dx;
      if (tChart > 2 && tChart < bestT) {
        const cy = oy + dy * tChart;
        if (cy >= chart.y + 6 && cy <= chart.y + chart.height - 6) {
          bestT = tChart;
          hitType = 'chart';
        }
      }
    }

    // 3. 检测是否先命中三面黄铜小镜子（中心投影距离 <= 14px）
    for (let i = 0; i < mirrors.length; i++) {
      if (i === lastMirror) continue;
      const mx = mirrors[i].x;
      const my = mirrors[i].y;
      const vx = mx - ox;
      const vy = my - oy;
      const proj = vx * dx + vy * dy;
      if (proj <= 4 || proj >= bestT) continue;
      const perpSq = vx * vx + vy * vy - proj * proj;
      if (perpSq <= 14 * 14) {
        bestT = proj;
        hitType = 'mirror';
        hitMirrorIdx = i;
      }
    }

    if (!Number.isFinite(bestT) || bestT <= 0) break;

    if (hitType === 'mirror' && hitMirrorIdx >= 0) {
      const mx = mirrors[hitMirrorIdx].x;
      const my = mirrors[hitMirrorIdx].y;
      points.push({ x: mx, y: my });
      hitMirrors.push(hitMirrorIdx);

      // 双面银化水晶镜法向量 n = (-sin θ, cos θ)，angle % 180° 完全对称
      const rad = (normDeg(mirrorAngles[hitMirrorIdx]) * Math.PI) / 180;
      const nx = -Math.sin(rad);
      const ny = Math.cos(rad);
      const dot = dx * nx + dy * ny;

      // 光线几乎平行于镜面时直接掠过
      if (Math.abs(dot) < 1e-4) {
        ox = mx;
        oy = my;
        lastMirror = hitMirrorIdx;
        continue;
      }

      const rx = dx - 2 * dot * nx;
      const ry = dy - 2 * dot * ny;
      const rLen = Math.hypot(rx, ry) || 1;
      dx = rx / rLen;
      dy = ry / rLen;
      ox = mx;
      oy = my;
      lastMirror = hitMirrorIdx;
      continue;
    }

    const endX = ox + dx * bestT;
    const endY = oy + dy * bestT;
    points.push({ x: endX, y: endY });
    if (hitType === 'chart') {
      hitChart = true;
    }
    break;
  }

  return { points, hitChart, hitMirrors };
}

export interface Act4PuzzleSave {
  mirrorAngles: [number, number, number];
  prismSolved: boolean;
  constellations: Record<Act4ConstellationId, number[]>;
  telescopeSolved: boolean;
  ringAngles: [number, number, number];
  armillarySolved: boolean;
  tokens: Act4MoonTokenId[];
}

export interface Act4Progress {
  room: Act4RoomId;
  puzzle: Act4PuzzleSave;
}

export function isAct4PuzzleSave(value: unknown): value is Act4PuzzleSave {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.mirrorAngles) &&
    v.mirrorAngles.length === 3 &&
    typeof v.prismSolved === 'boolean' &&
    typeof v.constellations === 'object' &&
    v.constellations !== null &&
    typeof v.telescopeSolved === 'boolean' &&
    Array.isArray(v.ringAngles) &&
    v.ringAngles.length === 3 &&
    typeof v.armillarySolved === 'boolean' &&
    Array.isArray(v.tokens)
  );
}

export function isAct4Progress(value: unknown): value is Act4Progress {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const validRoom = v.room === 'terrace' || v.room === 'study' || v.room === 'cloister';
  return validRoom && isAct4PuzzleSave(v.puzzle);
}

/**
 * 第四幕《观星旧台》三段式光学 × 天文解谜引擎（100% 纯 TypeScript）
 * 1. moonlight_prism：穹顶书房旋转三面黄铜反射镜，折射月光显影星图
 * 2. telescope_stars：观星露台望远镜寻星连线（麦穗座 / 风灯座 / 归舟座）
 * 3. armillary_rings：观星露台校准外/中/内三层黄铜星环至顶部 0° 星芒位，点亮星轨
 */
export class Act4PuzzleEngine {
  private mirrorAngles: [number, number, number] = [0, 90, 180];
  private prismSolved = false;
  private constellations: Record<Act4ConstellationId, Set<number>> = {
    wheat: new Set<number>(),
    lantern: new Set<number>(),
    boat: new Set<number>(),
  };
  private telescopeSolved = false;
  private ringAngles: [number, number, number] = [90, 180, 270];
  private armillarySolved = false;
  private readonly tokens = new Set<Act4MoonTokenId>();

  get isPrismSolved(): boolean {
    return this.prismSolved;
  }

  get isTelescopeSolved(): boolean {
    return this.telescopeSolved;
  }

  get isArmillarySolved(): boolean {
    return this.armillarySolved;
  }

  get starsLit(): boolean {
    return this.armillarySolved;
  }

  get currentMirrorAngles(): readonly [number, number, number] {
    return [this.mirrorAngles[0], this.mirrorAngles[1], this.mirrorAngles[2]];
  }

  get currentRingAngles(): readonly [number, number, number] {
    return [this.ringAngles[0], this.ringAngles[1], this.ringAngles[2]];
  }

  get collectedTokens(): readonly Act4MoonTokenId[] {
    return [...this.tokens];
  }

  isMirrorAligned(index: number): boolean {
    if (index < 0 || index > 2) return false;
    return normDeg(this.mirrorAngles[index]) % 180 === PRISM_TARGET_ANGLES[index] % 180;
  }

  getPrismTrace(): PrismBeamTrace {
    return tracePrismBeam(this.mirrorAngles);
  }

  /** 阶段一：45° 步进旋转三面双面黄铜反射镜（真实二维向量反射验证） */
  rotateMirror(index: number): { angle: number; aligned: boolean; solvedNow: boolean } {
    if (this.prismSolved || index < 0 || index > 2) {
      const safeIdx = Math.max(0, Math.min(2, index));
      return {
        angle: this.mirrorAngles[safeIdx],
        aligned: this.isMirrorAligned(safeIdx),
        solvedNow: false,
      };
    }

    this.mirrorAngles[index] = normDeg(this.mirrorAngles[index] + 45);
    const aligned = this.isMirrorAligned(index);
    const trace = this.getPrismTrace();
    let solvedNow = false;
    if (trace.hitChart && !this.prismSolved) {
      this.prismSolved = true;
      solvedNow = true;
    }
    return { angle: this.mirrorAngles[index], aligned, solvedNow };
  }

  getLitStars(id: Act4ConstellationId): readonly number[] {
    return [...this.constellations[id]].sort((a, b) => a - b);
  }

  isConstellationComplete(id: Act4ConstellationId): boolean {
    return this.constellations[id].size >= CONSTELLATION_STAR_COUNT;
  }

  /** 阶段二：在望远镜视野中点亮主星连线（容错不苛求顺序） */
  connectStar(
    id: Act4ConstellationId,
    starIndex: number,
  ): { added: boolean; constellationCompletedNow: boolean; allSolvedNow: boolean } {
    if (this.telescopeSolved || starIndex < 0 || starIndex >= CONSTELLATION_STAR_COUNT) {
      return { added: false, constellationCompletedNow: false, allSolvedNow: false };
    }
    const set = this.constellations[id];
    if (set.has(starIndex)) {
      return { added: false, constellationCompletedNow: false, allSolvedNow: false };
    }

    set.add(starIndex);
    const constellationCompletedNow = set.size === CONSTELLATION_STAR_COUNT;
    let allSolvedNow = false;
    if (CONSTELLATION_IDS.every(cid => this.isConstellationComplete(cid))) {
      this.telescopeSolved = true;
      allSolvedNow = true;
    }
    return { added: true, constellationCompletedNow, allSolvedNow };
  }

  isRingAligned(index: number): boolean {
    if (index < 0 || index > 2) return false;
    return this.ringAngles[index] === 0;
  }

  /** 阶段三：顺时针 (+45°) 或逆时针 (-45°) 旋转外/中/内三层黄铜星环至 0° 顶部星芒指针 */
  rotateRing(
    index: number,
    deltaDeg: 45 | -45,
  ): { angle: number; aligned: boolean; solvedNow: boolean } {
    if (!this.telescopeSolved || this.armillarySolved || index < 0 || index > 2) {
      const safeIdx = Math.max(0, Math.min(2, index));
      return {
        angle: this.ringAngles[safeIdx],
        aligned: this.isRingAligned(safeIdx),
        solvedNow: false,
      };
    }

    this.ringAngles[index] = normDeg(this.ringAngles[index] + deltaDeg);
    const aligned = this.isRingAligned(index);
    const allAligned = [0, 1, 2].every(i => this.isRingAligned(i));
    let solvedNow = false;
    if (allAligned) {
      this.armillarySolved = true;
      solvedNow = true;
    }
    return { angle: this.ringAngles[index], aligned, solvedNow };
  }

  collectMoonToken(id: Act4MoonTokenId): { added: boolean; allCollected: boolean } {
    if (!VALID_TOKENS.includes(id) || this.tokens.has(id)) {
      return { added: false, allCollected: this.tokens.size === VALID_TOKENS.length };
    }
    this.tokens.add(id);
    return { added: true, allCollected: this.tokens.size === VALID_TOKENS.length };
  }

  getCurrentHint(): string {
    if (!this.prismSolved) {
      return '先去左侧的穹顶观测书房看看吧，转动工作台上的三面黄铜镜，把月光折射到空白星图上。';
    }
    if (!this.telescopeSolved) {
      return '回到观星露台，透过黄铜望远镜在银河中依次连出麦穗座、风灯座与归舟座吧。';
    }
    if (!this.armillarySolved) {
      return '三组星座都已点亮！去校准露台上的大型黄铜浑天仪，把三层星环符文都转到顶部星芒处。';
    }
    return '满天星轨已经点亮，云海尽头浮现了星光航道。点击航道，循星光启程吧。';
  }

  serialize(): Act4PuzzleSave {
    return {
      mirrorAngles: [this.mirrorAngles[0], this.mirrorAngles[1], this.mirrorAngles[2]],
      prismSolved: this.prismSolved,
      constellations: {
        wheat: [...this.constellations.wheat],
        lantern: [...this.constellations.lantern],
        boat: [...this.constellations.boat],
      },
      telescopeSolved: this.telescopeSolved,
      ringAngles: [this.ringAngles[0], this.ringAngles[1], this.ringAngles[2]],
      armillarySolved: this.armillarySolved,
      tokens: [...this.tokens],
    };
  }

  restore(saved: Act4PuzzleSave): void {
    this.mirrorAngles = [
      normDeg(saved.mirrorAngles[0] ?? 0),
      normDeg(saved.mirrorAngles[1] ?? 90),
      normDeg(saved.mirrorAngles[2] ?? 180),
    ];
    this.prismSolved = saved.prismSolved;
    for (const cid of CONSTELLATION_IDS) {
      this.constellations[cid] = new Set(
        (saved.constellations[cid] ?? []).filter(
          n => Number.isInteger(n) && n >= 0 && n < CONSTELLATION_STAR_COUNT,
        ),
      );
    }
    this.telescopeSolved = saved.telescopeSolved;
    this.ringAngles = [
      normDeg(saved.ringAngles[0] ?? 90),
      normDeg(saved.ringAngles[1] ?? 180),
      normDeg(saved.ringAngles[2] ?? 270),
    ];
    this.armillarySolved = saved.armillarySolved;
    this.tokens.clear();
    for (const t of saved.tokens) {
      if (VALID_TOKENS.includes(t)) this.tokens.add(t);
    }
  }
}
