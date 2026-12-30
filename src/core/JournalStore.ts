import type { JournalEntry, JournalEntryType, JournalProgress, PostcardState, StorageLike } from './types';

export type { StorageLike } from './types';

interface SavedPostcard {
  actId: string;
  message: string;
  unlockedAt?: number;
}

function isPostcardDate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 8.64e15;
}

function isSavedPostcard(value: unknown): value is SavedPostcard {
  return typeof value === 'object' && value !== null
    && 'actId' in value && typeof value.actId === 'string' && value.actId.length > 0
    && 'message' in value && typeof value.message === 'string'
    && (!('unlockedAt' in value) || isPostcardDate(value.unlockedAt));
}

export class MemoryStorage implements StorageLike {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

export class JournalStore {
  private readonly entries = new Map<string, JournalEntry>();
  private readonly initiallyUnlocked: string[];
  private unlockedEntries: Set<string>;
  private postcards = new Map<string, SavedPostcard>();

  constructor(
    entries: readonly JournalEntry[] = [],
    private readonly storage: StorageLike = new MemoryStorage(),
    private readonly storageKey = 'drifting-glow:journal',
  ) {
    for (const entry of entries) this.entries.set(entry.id, { ...entry });
    this.initiallyUnlocked = [...this.entries.values()].filter(entry => entry.unlocked).map(entry => entry.id);
    this.unlockedEntries = new Set(this.initiallyUnlocked);
    this.load();
  }

  unlockEntry(id: string): boolean {
    if (!this.entries.has(id) || this.unlockedEntries.has(id)) return false;

    const unlockedEntries = new Set(this.unlockedEntries).add(id);
    this.writeSave(unlockedEntries, this.postcards);
    this.unlockedEntries = unlockedEntries;
    return true;
  }

  getEntry(id: string): JournalEntry | undefined {
    const entry = this.entries.get(id);
    return entry && { ...entry, unlocked: this.unlockedEntries.has(id) };
  }

  getEntries(type?: JournalEntryType): JournalEntry[] {
    return [...this.entries.values()]
      .filter(entry => type === undefined || entry.type === type)
      .map(entry => ({ ...entry, unlocked: this.unlockedEntries.has(entry.id) }));
  }

  getProgress(type?: JournalEntryType): JournalProgress {
    const entries = this.getEntries(type);
    return { unlocked: entries.filter(entry => entry.unlocked).length, total: entries.length };
  }

  unlockPostcard(actId: string, unlockedAt?: number): boolean {
    if (!actId || this.postcards.has(actId)) return false;

    const postcard: SavedPostcard = { actId, message: '' };
    if (isPostcardDate(unlockedAt)) postcard.unlockedAt = unlockedAt;
    this.writePostcard(postcard);
    return true;
  }

  getPostcard(actId: string): PostcardState {
    return { unlocked: this.postcards.has(actId), message: this.postcards.get(actId)?.message ?? '' };
  }

  getUnlockedPostcardIds(): readonly string[] {
    return [...this.postcards.keys()];
  }

  getPostcardUnlockedAt(actId: string): number | undefined {
    return this.postcards.get(actId)?.unlockedAt;
  }

  setPostcardMessage(actId: string, message: string): boolean {
    const postcard = this.postcards.get(actId);
    if (!postcard) return false;

    if (message !== postcard.message) this.writePostcard({ ...postcard, message });
    return true;
  }

  save(): void {
    this.writeSave(this.unlockedEntries, this.postcards);
  }

  /** 只有完整且版本匹配的存档才会替换当前进度。 */
  load(): boolean {
    const raw = this.storage.getItem(this.storageKey);
    if (raw === null) return false;

    let saved: unknown;
    try {
      saved = JSON.parse(raw);
    } catch {
      return false;
    }
    if (typeof saved !== 'object' || saved === null
      || !('version' in saved) || saved.version !== 1
      || !('unlockedEntries' in saved) || !Array.isArray(saved.unlockedEntries)
      || !saved.unlockedEntries.every((id: unknown): id is string => typeof id === 'string')
      || !('postcards' in saved) || !Array.isArray(saved.postcards)
      || !saved.postcards.every(isSavedPostcard)) return false;

    this.unlockedEntries = new Set([...this.initiallyUnlocked, ...saved.unlockedEntries]);
    this.postcards = new Map(saved.postcards.map(postcard => [postcard.actId, postcard]));
    return true;
  }

  private writePostcard(postcard: SavedPostcard): void {
    const postcards = new Map(this.postcards).set(postcard.actId, postcard);
    this.writeSave(this.unlockedEntries, postcards);
    this.postcards = postcards;
  }

  private writeSave(unlockedEntries: ReadonlySet<string>, postcards: ReadonlyMap<string, SavedPostcard>): void {
    this.storage.setItem(this.storageKey, JSON.stringify({
      version: 1,
      unlockedEntries: [...unlockedEntries],
      postcards: [...postcards.values()],
    }));
  }
}
