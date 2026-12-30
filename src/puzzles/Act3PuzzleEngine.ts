export type Act3RoomId = 'hall' | 'platform' | 'tower' | 'carriage';
export type Act3LeverColor = 'blue' | 'gold' | 'green';
export type Act3TicketId = 'dusk_ticket' | 'breeze_ticket' | 'starlight_ticket';

export const BOARD_SLOT_OPTIONS: readonly (readonly string[])[] = [
  ['0', '1', '2'],
  ['6', '7', '8', '9'],
  ['0', '1', '3', '4'],
  ['0', '5'],
  ['晨雾线', '雨檐线', '晚霞线', '星轨线'],
] as const;

export const BOARD_TARGET = ['1', '8', '4', '5', '晚霞线'] as const;
export const CLOCK_TARGET = { hour: 18, minute: 45 } as const;
export const LEVER_TARGET_ORDER: readonly Act3LeverColor[] = ['blue', 'gold', 'green'] as const;
const VALID_TICKETS: readonly Act3TicketId[] = ['dusk_ticket', 'breeze_ticket', 'starlight_ticket'] as const;

export interface Act3PuzzleSave {
  lostFoundRead: boolean;
  trackMapRead: boolean;
  boardIndices: [number, number, number, number, number];
  boardSolved: boolean;
  clockHour: number;
  clockMinute: number;
  clockSolved: boolean;
  pulledLevers: Act3LeverColor[];
  leversSolved: boolean;
  trainArrived: boolean;
  tickets: Act3TicketId[];
}

export interface Act3Progress {
  room: Act3RoomId;
  puzzle: Act3PuzzleSave;
}

export function isAct3PuzzleSave(value: unknown): value is Act3PuzzleSave {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.lostFoundRead === 'boolean' &&
    typeof v.trackMapRead === 'boolean' &&
    Array.isArray(v.boardIndices) &&
    v.boardIndices.length === 5 &&
    v.boardIndices.every((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0) &&
    typeof v.boardSolved === 'boolean' &&
    typeof v.clockHour === 'number' &&
    typeof v.clockMinute === 'number' &&
    typeof v.clockSolved === 'boolean' &&
    Array.isArray(v.pulledLevers) &&
    typeof v.leversSolved === 'boolean' &&
    typeof v.trainArrived === 'boolean' &&
    Array.isArray(v.tickets)
  );
}

export function isAct3Progress(value: unknown): value is Act3Progress {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const validRoom = v.room === 'hall' || v.room === 'platform' || v.room === 'tower' || v.room === 'carriage';
  return validRoom && isAct3PuzzleSave(v.puzzle);
}

/**
 * 第三幕《暮云车站》三段式机械解谜纯逻辑引擎（零 DOM / Pixi 依赖）
 * 1. departure_board：拼合 18:45 · 晚霞线
 * 2. brass_clock：校准双面黄铜钟至 18:45，解锁信号塔
 * 3. track_levers：按 蓝 -> 金 -> 绿 顺序扳动三根道岔拉杆，触发列车进站
 */
export class Act3PuzzleEngine {
  private lostFoundRead = false;
  private trackMapRead = false;
  private boardIndices: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  private boardSolved = false;
  private clockHour = 16;
  private clockMinute = 15;
  private clockSolved = false;
  private pulledLevers: Act3LeverColor[] = [];
  private leversSolved = false;
  private readonly tickets = new Set<Act3TicketId>();

  get isBoardSolved(): boolean {
    return this.boardSolved;
  }

  get isClockSolved(): boolean {
    return this.clockSolved;
  }

  get isTowerUnlocked(): boolean {
    return this.clockSolved;
  }

  get isLeversSolved(): boolean {
    return this.leversSolved;
  }

  get trainArrived(): boolean {
    return this.leversSolved;
  }

  get currentBoardValues(): [string, string, string, string, string] {
    return [
      BOARD_SLOT_OPTIONS[0][this.boardIndices[0]],
      BOARD_SLOT_OPTIONS[1][this.boardIndices[1]],
      BOARD_SLOT_OPTIONS[2][this.boardIndices[2]],
      BOARD_SLOT_OPTIONS[3][this.boardIndices[3]],
      BOARD_SLOT_OPTIONS[4][this.boardIndices[4]],
    ];
  }

  get currentClock(): { hour: number; minute: number } {
    return { hour: this.clockHour, minute: this.clockMinute };
  }

  get currentPulledLevers(): readonly Act3LeverColor[] {
    return [...this.pulledLevers];
  }

  get collectedTickets(): readonly Act3TicketId[] {
    return [...this.tickets];
  }

  readLostFound(): boolean {
    if (this.lostFoundRead) return false;
    this.lostFoundRead = true;
    return true;
  }

  readTrackMap(): boolean {
    if (this.trackMapRead) return false;
    this.trackMapRead = true;
    return true;
  }

  isBoardSlotAligned(index: number): boolean {
    if (index < 0 || index >= BOARD_TARGET.length) return false;
    return BOARD_SLOT_OPTIONS[index][this.boardIndices[index]] === BOARD_TARGET[index];
  }

  /** 点击翻动时刻表的某一格，全部对齐 18:45 · 晚霞线 时自动锁定通关 */
  cycleBoardSlot(index: number): { value: string; slotAligned: boolean; solvedNow: boolean } {
    if (this.boardSolved || index < 0 || index >= BOARD_SLOT_OPTIONS.length) {
      return {
        value: BOARD_SLOT_OPTIONS[Math.max(0, Math.min(4, index))][this.boardIndices[Math.max(0, Math.min(4, index))]],
        slotAligned: this.isBoardSlotAligned(index),
        solvedNow: false,
      };
    }

    const options = BOARD_SLOT_OPTIONS[index];
    this.boardIndices[index] = (this.boardIndices[index] + 1) % options.length;
    const value = options[this.boardIndices[index]];
    const slotAligned = value === BOARD_TARGET[index];

    const allAligned = BOARD_TARGET.every((_, i) => this.isBoardSlotAligned(i));
    let solvedNow = false;
    if (allAligned) {
      this.boardSolved = true;
      solvedNow = true;
    }
    return { value, slotAligned, solvedNow };
  }

  /** 拨动黄铜钟时针（+1 小时，在 12~23 之间循环展示晚间时刻） */
  advanceClockHour(): { hour: number; minute: number; solvedNow: boolean } {
    if (this.clockSolved) return { ...this.currentClock, solvedNow: false };
    this.clockHour = this.clockHour >= 23 ? 12 : this.clockHour + 1;
    return this.checkClockSolved();
  }

  /** 拨动黄铜钟分针（+15 分钟） */
  advanceClockMinute(): { hour: number; minute: number; solvedNow: boolean } {
    if (this.clockSolved) return { ...this.currentClock, solvedNow: false };
    this.clockMinute = (this.clockMinute + 15) % 60;
    return this.checkClockSolved();
  }

  private checkClockSolved(): { hour: number; minute: number; solvedNow: boolean } {
    const solvedNow = this.clockHour === CLOCK_TARGET.hour && this.clockMinute === CLOCK_TARGET.minute;
    if (solvedNow) {
      this.clockSolved = true;
    }
    return { hour: this.clockHour, minute: this.clockMinute, solvedNow };
  }

  /** 扳动信号塔三根道岔拉杆，按 蓝 -> 金 -> 绿 顺序落位；顺序错误时温和弹回 */
  pullLever(color: Act3LeverColor): { accepted: boolean; reset: boolean; solvedNow: boolean } {
    if (this.leversSolved) return { accepted: false, reset: false, solvedNow: false };
    if (this.pulledLevers.includes(color)) return { accepted: false, reset: false, solvedNow: false };

    const expected = LEVER_TARGET_ORDER[this.pulledLevers.length];
    if (color !== expected) {
      this.pulledLevers = [];
      return { accepted: false, reset: true, solvedNow: false };
    }

    this.pulledLevers.push(color);
    const solvedNow = this.pulledLevers.length === LEVER_TARGET_ORDER.length;
    if (solvedNow) {
      this.leversSolved = true;
    }
    return { accepted: true, reset: false, solvedNow };
  }

  collectTicket(id: Act3TicketId): { added: boolean; allCollected: boolean } {
    if (!VALID_TICKETS.includes(id) || this.tickets.has(id)) {
      return { added: false, allCollected: this.tickets.size === VALID_TICKETS.length };
    }
    this.tickets.add(id);
    return { added: true, allCollected: this.tickets.size === VALID_TICKETS.length };
  }

  getCurrentHint(): string {
    if (!this.lostFoundRead && !this.boardSolved) {
      return '可以先看看售票厅里的失物招领木柜，或许藏着晚班车的时刻与线路。';
    }
    if (!this.boardSolved) {
      return '把售票厅墙上的机械翻牌时刻表拼成 18:45 · 晚霞线 吧。';
    }
    if (!this.clockSolved) {
      return '到晚霞月台看看那座双面黄铜挂钟，把指针拨到 18:45 试试。';
    }
    if (!this.trackMapRead && !this.leversSolved) {
      return '信号塔的灯已经亮了，进去看看墙上的云轨线路图，记住三颗星标的颜色顺序。';
    }
    if (!this.leversSolved) {
      return '照着云轨线路图的星标顺序（蓝 → 金 → 绿），依次拉下三根黄铜道岔拉杆吧。';
    }
    return '晚班云轨已经停靠在月台边了。登上车厢，准备随晚霞启程吧。';
  }

  serialize(): Act3PuzzleSave {
    return {
      lostFoundRead: this.lostFoundRead,
      trackMapRead: this.trackMapRead,
      boardIndices: [...this.boardIndices] as [number, number, number, number, number],
      boardSolved: this.boardSolved,
      clockHour: this.clockHour,
      clockMinute: this.clockMinute,
      clockSolved: this.clockSolved,
      pulledLevers: [...this.pulledLevers],
      leversSolved: this.leversSolved,
      trainArrived: this.leversSolved,
      tickets: [...this.tickets],
    };
  }

  restore(saved: Act3PuzzleSave): void {
    this.lostFoundRead = saved.lostFoundRead;
    this.trackMapRead = saved.trackMapRead;
    this.boardIndices = saved.boardIndices.map(
      (val, idx) => Math.max(0, Math.min(BOARD_SLOT_OPTIONS[idx].length - 1, val)),
    ) as [number, number, number, number, number];
    this.boardSolved = saved.boardSolved;
    this.clockHour = saved.clockHour;
    this.clockMinute = saved.clockMinute;
    this.clockSolved = saved.clockSolved;
    this.pulledLevers = saved.pulledLevers.filter(
      (c): c is Act3LeverColor => c === 'blue' || c === 'gold' || c === 'green',
    );
    this.leversSolved = saved.leversSolved;
    this.tickets.clear();
    for (const t of saved.tickets) {
      if (VALID_TICKETS.includes(t)) this.tickets.add(t);
    }
  }
}
