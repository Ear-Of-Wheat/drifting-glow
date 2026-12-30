import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../src/core/JournalStore';
import { ChapterUnlockStore } from '../src/data/chapterUnlocks';

describe('ChapterUnlockStore', () => {
  it('locks acts 2-5 by default on fresh storage and unlocks sequentially upon completion', () => {
    const storage = new MemoryStorage();
    const store = new ChapterUnlockStore(storage, false);

    expect(store.isUnlocked('act1')).toBe(true);
    expect(store.isUnlocked('act2')).toBe(false);
    expect(store.isUnlocked('act3')).toBe(false);
    expect(store.isUnlocked('act4')).toBe(false);
    expect(store.isUnlocked('finale')).toBe(false);

    expect(store.markCompleted('act1')).toBe('act2');
    expect(store.isUnlocked('act2')).toBe(true);
    expect(store.isUnlocked('act3')).toBe(false);

    // Persisted across reload
    const reloaded = new ChapterUnlockStore(storage, false);
    expect(reloaded.isUnlocked('act2')).toBe(true);
    expect(reloaded.isUnlocked('act3')).toBe(false);
  });

  it('supports ?unlockAll=1 for current session without polluting storage', () => {
    const storage = new MemoryStorage();
    const unlockedSession = new ChapterUnlockStore(storage, true);

    expect(unlockedSession.isUnlocked('act2')).toBe(true);
    expect(unlockedSession.isUnlocked('finale')).toBe(true);

    // Storage remains clean for normal visits
    const normalSession = new ChapterUnlockStore(storage, false);
    expect(normalSession.isUnlocked('act2')).toBe(false);
    expect(normalSession.isUnlocked('finale')).toBe(false);
  });

  it('merges legacy postcard and chapter saves without falsely locking returning players', () => {
    const storage = new MemoryStorage();
    const store = new ChapterUnlockStore(storage, false);
    store.syncFromLegacyProgress(['act1', 'act2'], ['act3']);

    expect(store.isUnlocked('act1')).toBe(true);
    expect(store.isUnlocked('act2')).toBe(true);
    expect(store.isUnlocked('act3')).toBe(true);
    expect(store.isUnlocked('act4')).toBe(false);
  });
});
