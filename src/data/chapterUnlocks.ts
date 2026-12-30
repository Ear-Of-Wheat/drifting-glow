import type { StorageLike } from '../core/types';

export type ChapterProgressId = 'act1' | 'act2' | 'act3' | 'act4' | 'finale';

export const CHAPTER_SEQUENCE: readonly ChapterProgressId[] = [
  'act1',
  'act2',
  'act3',
  'act4',
  'finale',
] as const;

const STORAGE_KEY = 'drifting-glow:completed-chapters';

/**
 * 正式版顺序逐幕解锁状态管理：
 * - 默认仅解锁 act1（序·启程 与 第一幕·青草旧驿）
 * - 通关第 N 幕后自动解锁第 N+1 幕并持久化至 storage（try/catch 兼容隐私模式）
 * - 支持仅限本次会话的 ?unlockAll=1 后门（绝不写入本地存档）
 */
export class ChapterUnlockStore {
  private readonly completed = new Set<ChapterProgressId>();

  constructor(
    private readonly storage: StorageLike,
    private readonly unlockAllSession = false,
  ) {
    this.load();
  }

  get isUnlockAllActive(): boolean {
    return this.unlockAllSession;
  }

  get completedChapters(): readonly ChapterProgressId[] {
    return CHAPTER_SEQUENCE.filter(id => this.completed.has(id));
  }

  isCompleted(id: ChapterProgressId): boolean {
    return this.completed.has(id);
  }

  isUnlocked(id: ChapterProgressId): boolean {
    if (this.unlockAllSession) return true;
    const idx = CHAPTER_SEQUENCE.indexOf(id);
    if (idx <= 0) return true; // act1 默认解锁
    const prev = CHAPTER_SEQUENCE[idx - 1];
    return this.completed.has(prev);
  }

  /** 标记某幕已通关并持久化，返回新解锁的下一幕 ID（如有） */
  markCompleted(id: ChapterProgressId): ChapterProgressId | null {
    if (!CHAPTER_SEQUENCE.includes(id)) return null;
    const idx = CHAPTER_SEQUENCE.indexOf(id);
    const next = idx >= 0 && idx + 1 < CHAPTER_SEQUENCE.length ? CHAPTER_SEQUENCE[idx + 1] : null;
    const wasUnlocked = next ? this.isUnlocked(next) : true;

    this.completed.add(id);
    this.save();

    if (next && !wasUnlocked && this.isUnlocked(next)) {
      return next;
    }
    return null;
  }

  /**
   * 兼容老存档：若已有历史明信片或更高幕次进度，则按顺序合并推导前置幕次已完成状态，避免误锁老玩家。
   */
  syncFromLegacyProgress(
    unlockedPostcards: readonly string[],
    savedChapterIds: readonly ChapterProgressId[],
  ): void {
    let changed = false;
    for (const id of unlockedPostcards) {
      if ((CHAPTER_SEQUENCE as readonly string[]).includes(id)) {
        const cid = id as ChapterProgressId;
        if (!this.completed.has(cid)) {
          this.completed.add(cid);
          changed = true;
        }
      }
    }
    for (const savedId of savedChapterIds) {
      const idx = CHAPTER_SEQUENCE.indexOf(savedId);
      for (let i = 0; i < idx; i++) {
        const prev = CHAPTER_SEQUENCE[i];
        if (!this.completed.has(prev)) {
          this.completed.add(prev);
          changed = true;
        }
      }
    }
    if (changed) {
      this.save();
    }
  }

  private load(): void {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      for (const item of parsed) {
        if (typeof item === 'string' && (CHAPTER_SEQUENCE as readonly string[]).includes(item)) {
          this.completed.add(item as ChapterProgressId);
        }
      }
    } catch {
      // 忽略损坏存档或隐私模式读取异常
    }
  }

  private save(): void {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.completedChapters));
    } catch {
      // 隐私模式或配额不足时不阻断游戏
    }
  }
}

export function hasUnlockAllQueryParam(): boolean {
  try {
    return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('unlockAll') === '1';
  } catch {
    return false;
  }
}
