import { describe, expect, it } from 'vitest';
import { JournalStore, MemoryStorage } from '../src/core/JournalStore';
import type { JournalEntry } from '../src/core/types';

const ENTRIES: readonly JournalEntry[] = [
  { id: 'grass', type: 'sketch', title: '青草', description: '长在旧驿门边。', unlocked: false },
  { id: 'letter', type: 'memory', title: '旧信', description: '夹在日志中间。', unlocked: true },
  { id: 'wind', type: 'sound', title: '风声', description: '来自断桥。', unlocked: false },
];

describe('JournalStore', () => {
  it('unlocks known entries once and counts all three categories', () => {
    const journal = new JournalStore(ENTRIES);
    expect(journal.getProgress()).toEqual({ unlocked: 1, total: 3 });
    expect(journal.unlockEntry('grass')).toBe(true);
    expect(journal.unlockEntry('grass')).toBe(false);
    expect(journal.unlockEntry('missing')).toBe(false);
    expect(journal.getEntry('missing')).toBeUndefined();
    expect(journal.getEntry('grass')?.unlocked).toBe(true);
    expect(journal.getEntries('sound').map(entry => entry.id)).toEqual(['wind']);
    expect(journal.getProgress('sketch')).toEqual({ unlocked: 1, total: 1 });
    expect(journal.getProgress('memory')).toEqual({ unlocked: 1, total: 1 });
    expect(journal.getProgress('sound')).toEqual({ unlocked: 0, total: 1 });
  });

  it('restores postcards and round-trips the exact handwritten message', () => {
    const storage = new MemoryStorage();
    const journal = new JournalStore(ENTRIES, storage, 'player-a');
    const message = '  寄给从前的我\n风正好，慢慢走。🌾  ';
    expect(journal.setPostcardMessage('act1', message)).toBe(false);
    expect(journal.unlockPostcard('act1')).toBe(true);
    expect(journal.setPostcardMessage('act1', message)).toBe(true);
    expect(journal.unlockPostcard('act1')).toBe(false);
    expect(journal.unlockPostcard('act2')).toBe(true);
    journal.unlockEntry('wind');

    const restored = new JournalStore(ENTRIES, storage, 'player-a');
    expect(restored.getPostcard('act1')).toEqual({ unlocked: true, message });
    expect(restored.getPostcard('act2')).toEqual({ unlocked: true, message: '' });
    expect(restored.getPostcard('act3')).toEqual({ unlocked: false, message: '' });
    expect(restored.getEntry('wind')?.unlocked).toBe(true);
    expect(new JournalStore(ENTRIES, storage, 'player-b').getPostcard('act1').unlocked).toBe(false);

    restored.setPostcardMessage('act1', '');
    expect(journal.load()).toBe(true);
    expect(journal.getPostcard('act1')).toEqual({ unlocked: true, message: '' });
  });

  it('keeps progress on unreadable or structurally invalid saves', () => {
    const storage = new MemoryStorage();
    const journal = new JournalStore(ENTRIES, storage, 'journal');
    journal.unlockEntry('grass');
    journal.unlockPostcard('act1');
    storage.setItem('journal', '{');
    expect(journal.load()).toBe(false);
    storage.setItem('journal', JSON.stringify({ version: 1, unlockedEntries: [], postcards: [{ actId: 'act2' }] }));
    expect(journal.load()).toBe(false);
    expect(journal.getEntry('grass')?.unlocked).toBe(true);
    expect(journal.getPostcard('act1').unlocked).toBe(true);
    journal.save();
    expect(new JournalStore(ENTRIES, storage, 'journal').getPostcard('act1').unlocked).toBe(true);
  });

  it('leaves the in-memory state intact when storage cannot write', () => {
    const journal = new JournalStore(ENTRIES, {
      getItem: () => null,
      setItem: () => { throw new Error('storage full'); },
    });
    expect(() => journal.unlockEntry('grass')).toThrow('storage full');
    expect(() => journal.unlockPostcard('act1')).toThrow('storage full');
    expect(journal.getEntry('grass')?.unlocked).toBe(false);
    expect(journal.getPostcard('act1').unlocked).toBe(false);
  });
});
