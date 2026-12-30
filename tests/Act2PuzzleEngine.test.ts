import { describe, expect, it } from 'vitest';
import { ACT2_BOOK_ORDER, Act2PuzzleEngine, isAct2PuzzleSave, WINDOW_REVEAL_THRESHOLD } from '../src/core/Act2PuzzleEngine';
import type { Act2BookmarkId, Act2KeepsakeId } from '../src/core/types';
import act2 from '../src/data/act2.json';

describe('Act2PuzzleEngine', () => {
  it('clamps progress, emits the clue once at the threshold and blocks the shelf until then', () => {
    const puzzle = new Act2PuzzleEngine();
    const initial = puzzle.serialize().books;
    for (const amount of [-1, 0, NaN, Infinity, -Infinity]) expect(puzzle.wipeWindow(amount)).toEqual([]);
    expect(puzzle.serialize().windowProgress).toBe(0);
    expect(puzzle.wipeWindow(WINDOW_REVEAL_THRESHOLD - .1)).toEqual([]);
    expect(puzzle.clue).toBeNull();
    expect(puzzle.swapBooks(0, 2)).toEqual([]);
    expect(puzzle.moveBook(2, 0)).toEqual([]);
    expect(puzzle.serialize().books).toEqual(initial);
    expect(puzzle.wipeWindow(.1)).toEqual([{ type: 'clueRevealed', order: ACT2_BOOK_ORDER }]);
    expect(puzzle.clue).toEqual(ACT2_BOOK_ORDER);
    expect(puzzle.wipeWindow(100)).toEqual([]);
    expect(puzzle.serialize().windowProgress).toBe(1);
  });

  it('checks individual placements and emits one solved event after all slots align', () => {
    const puzzle = new Act2PuzzleEngine();
    puzzle.wipeWindow(1);
    expect(puzzle.swapBooks(0, 2)).toEqual([
      { type: 'bookAligned', book: 'rain', index: 0 },
      { type: 'bookAligned', book: 'book', index: 2 },
    ]);
    expect(puzzle.isBookAligned(0)).toBe(true);
    expect(puzzle.isBookAligned(1)).toBe(false);
    expect(puzzle.act2Solved).toBe(false);
    expect(puzzle.swapBooks(1, 3)).toEqual([
      { type: 'bookAligned', book: 'tea', index: 1 },
      { type: 'bookAligned', book: 'lantern', index: 3 },
      { type: 'act2Solved' },
    ]);
    expect(puzzle.act2Solved).toBe(true);
    expect(puzzle.swapBooks(0, 1)).toEqual([]);
    expect(puzzle.moveBook(0, 1)).toEqual([]);
    expect(puzzle.serialize().books).toEqual(ACT2_BOOK_ORDER);
  });

  it('moves by final index, rejects invalid indices and reports only newly aligned books', () => {
    const puzzle = new Act2PuzzleEngine();
    puzzle.wipeWindow(1);
    for (const index of [-1, 4, .2, NaN, Infinity]) {
      expect(puzzle.swapBooks(index, 1)).toEqual([]);
      expect(puzzle.moveBook(1, index)).toEqual([]);
      expect(puzzle.isBookAligned(index)).toBe(false);
    }
    expect(puzzle.swapBooks(0, 0)).toEqual([]);
    expect(puzzle.moveBook(1, 1)).toEqual([]);
    expect(puzzle.moveBook(2, 0)).toEqual([{ type: 'bookAligned', book: 'rain', index: 0 }]);
    expect(puzzle.serialize().books).toEqual(['rain', 'book', 'lantern', 'tea']);
    expect(puzzle.moveBook(3, 1).map(event => event.type)).toEqual(['bookAligned', 'bookAligned', 'bookAligned', 'act2Solved']);
  });

  it('deduplicates collections and grants the fourth keepsake for the complete bookmark set only', () => {
    const puzzle = new Act2PuzzleEngine();
    expect(puzzle.collectBookmark('unknown' as Act2BookmarkId)).toBe(false);
    expect(puzzle.collectKeepsake('unknown' as Act2KeepsakeId)).toBe(false);
    expect(puzzle.collectKeepsake('rain_keepsake_04')).toBe(false);
    expect(puzzle.collectKeepsake('rain_keepsake_01')).toBe(true);
    expect(puzzle.collectKeepsake('rain_keepsake_01')).toBe(false);
    expect(puzzle.collectBookmark('blue_hydrangea')).toBe(true);
    expect(puzzle.collectBookmark('blue_hydrangea')).toBe(false);
    puzzle.collectBookmark('dry_ginkgo');
    expect(puzzle.serialize().keepsakes).toEqual(['rain_keepsake_01']);
    puzzle.collectBookmark('green_fern');
    expect(puzzle.serialize().keepsakes).toEqual(['rain_keepsake_01', 'rain_keepsake_04']);
    expect(puzzle.act2Solved).toBe(false);
  });

  it('round-trips partial and solved saves without mutating caller-owned arrays', () => {
    const original = new Act2PuzzleEngine();
    original.wipeWindow(1);
    original.swapBooks(0, 2);
    original.collectBookmark('dry_ginkgo');
    original.collectKeepsake('rain_keepsake_02');
    const saved = JSON.parse(JSON.stringify(original.serialize()));
    const restored = new Act2PuzzleEngine();
    expect(restored.restore(saved)).toBe(true);
    expect(restored.serialize()).toEqual(saved);
    saved.books[0] = 'lantern';
    expect(restored.isBookAligned(0)).toBe(true);
    restored.swapBooks(1, 3);
    expect(original.act2Solved).toBe(false);
    expect(original.restore(restored.serialize())).toBe(true);
    expect(original.act2Solved).toBe(true);
  });

  it('rejects malformed and out-of-order saves atomically', () => {
    const puzzle = new Act2PuzzleEngine();
    const initial = puzzle.serialize();
    const invalid = [
      null, {}, { ...initial, windowProgress: NaN }, { ...initial, windowProgress: 1.1 },
      { ...initial, books: ['rain', 'rain', 'tea', 'lantern'] }, { ...initial, books: ACT2_BOOK_ORDER },
      { ...initial, bookmarks: ['green_fern', 'green_fern'] }, { ...initial, keepsakes: ['rain_keepsake_04'] },
      { ...initial, bookmarks: ['green_fern', 'dry_ginkgo', 'blue_hydrangea'] },
    ];
    for (const save of invalid) {
      expect(isAct2PuzzleSave(save)).toBe(false);
      expect(puzzle.restore(save)).toBe(false);
    }
    expect(puzzle.serialize()).toEqual(initial);
  });

  it('shares bookmark and keepsake IDs with the Act 2 configuration', () => {
    const puzzle = new Act2PuzzleEngine();
    const journal = new Set(act2.journalEntries.map(entry => entry.id));
    for (const bookmark of act2.hiddenBookmarks) {
      expect(puzzle.collectBookmark(bookmark.id as Act2BookmarkId)).toBe(true);
      expect(act2.interactions.find(interaction => interaction.id === bookmark.interactionId)?.bookmarkId).toBe(bookmark.id);
    }
    for (const keepsake of act2.keepsakes) {
      expect(journal.has(keepsake.journalEntryId)).toBe(true);
      if (keepsake.id !== act2.puzzle.bookmarkRewardId) expect(puzzle.collectKeepsake(keepsake.id as Act2KeepsakeId)).toBe(true);
    }
    expect(puzzle.serialize().keepsakes).toHaveLength(4);
  });
});
