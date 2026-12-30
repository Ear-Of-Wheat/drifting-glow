import type { Act2BookmarkId, Act2KeepsakeId, Act2PuzzleEvent, Act2PuzzleSave, Act2Symbol } from './types';

export const WINDOW_REVEAL_THRESHOLD = 0.8;
export const ACT2_BOOK_ORDER = ['rain', 'tea', 'book', 'lantern'] as const satisfies readonly Act2Symbol[];
const INITIAL_BOOKS = ['book', 'lantern', 'rain', 'tea'] as const satisfies readonly Act2Symbol[];
const BOOKMARKS: readonly Act2BookmarkId[] = ['blue_hydrangea', 'dry_ginkgo', 'green_fern'];
const KEEPSAKES: readonly Act2KeepsakeId[] = ['rain_keepsake_01', 'rain_keepsake_02', 'rain_keepsake_03', 'rain_keepsake_04'];
const BOOKMARK_REWARD = 'rain_keepsake_04';

function isUniqueSubset<T extends string>(value: unknown, allowed: readonly T[]): value is T[] {
  return Array.isArray(value) && value.length <= allowed.length
    && Array.from(value).every(item => allowed.includes(item)) && new Set(value).size === value.length;
}

export function isAct2PuzzleSave(value: unknown): value is Act2PuzzleSave {
  if (typeof value !== 'object' || value === null
    || !('windowProgress' in value) || typeof value.windowProgress !== 'number'
    || !Number.isFinite(value.windowProgress) || value.windowProgress < 0 || value.windowProgress > 1
    || !('books' in value) || !isUniqueSubset(value.books, ACT2_BOOK_ORDER) || value.books.length !== ACT2_BOOK_ORDER.length
    || !('bookmarks' in value) || !isUniqueSubset(value.bookmarks, BOOKMARKS)
    || !('keepsakes' in value) || !isUniqueSubset(value.keepsakes, KEEPSAKES)) return false;

  const { books } = value;
  return (value.windowProgress >= WINDOW_REVEAL_THRESHOLD || INITIAL_BOOKS.every((book, i) => book === books[i]))
    && value.keepsakes.includes(BOOKMARK_REWARD) === (value.bookmarks.length === BOOKMARKS.length);
}

export class Act2PuzzleEngine {
  private windowProgress = 0;
  private books: Act2Symbol[] = [...INITIAL_BOOKS];
  private readonly bookmarks = new Set<Act2BookmarkId>();
  private readonly keepsakes = new Set<Act2KeepsakeId>();

  get clue(): readonly Act2Symbol[] | null {
    return this.windowProgress >= WINDOW_REVEAL_THRESHOLD ? [...ACT2_BOOK_ORDER] : null;
  }

  get act2Solved(): boolean {
    return this.windowProgress >= WINDOW_REVEAL_THRESHOLD && this.books.every((_, i) => this.isBookAligned(i));
  }

  wipeWindow(amount: number): Act2PuzzleEvent[] {
    if (!Number.isFinite(amount) || amount <= 0) return [];
    const before = this.windowProgress;
    this.windowProgress = Math.min(1, before + amount);
    if (before < WINDOW_REVEAL_THRESHOLD && this.windowProgress >= WINDOW_REVEAL_THRESHOLD) {
      return [{ type: 'clueRevealed', order: [...ACT2_BOOK_ORDER] }];
    }
    return [];
  }

  isBookAligned(index: number): boolean {
    return this.isValidIndex(index) && this.books[index] === ACT2_BOOK_ORDER[index];
  }

  swapBooks(from: number, to: number): Act2PuzzleEvent[] {
    if (!this.canReorder(from, to)) return [];
    const next = [...this.books];
    [next[from], next[to]] = [next[to], next[from]];
    return this.applyOrder(next);
  }

  /** Move a book to its final index, shifting the books between both indices. */
  moveBook(from: number, to: number): Act2PuzzleEvent[] {
    if (!this.canReorder(from, to)) return [];
    const next = [...this.books];
    const [book] = next.splice(from, 1);
    next.splice(to, 0, book);
    return this.applyOrder(next);
  }

  collectBookmark(id: Act2BookmarkId): boolean {
    if (!BOOKMARKS.includes(id) || this.bookmarks.has(id)) return false;
    this.bookmarks.add(id);
    if (this.bookmarks.size === BOOKMARKS.length) this.keepsakes.add(BOOKMARK_REWARD);
    return true;
  }

  collectKeepsake(id: Act2KeepsakeId): boolean {
    if (!KEEPSAKES.includes(id) || id === BOOKMARK_REWARD || this.keepsakes.has(id)) return false;
    this.keepsakes.add(id);
    return true;
  }

  serialize(): Act2PuzzleSave {
    return {
      windowProgress: this.windowProgress,
      books: [...this.books],
      bookmarks: [...this.bookmarks],
      keepsakes: [...this.keepsakes],
    };
  }

  restore(value: unknown): boolean {
    if (!isAct2PuzzleSave(value)) return false;
    this.windowProgress = value.windowProgress;
    this.books = [...value.books];
    this.bookmarks.clear();
    this.keepsakes.clear();
    for (const id of value.bookmarks) this.bookmarks.add(id);
    for (const id of value.keepsakes) this.keepsakes.add(id);
    return true;
  }

  private isValidIndex(index: number): boolean {
    return Number.isInteger(index) && index >= 0 && index < this.books.length;
  }

  private canReorder(from: number, to: number): boolean {
    return this.windowProgress >= WINDOW_REVEAL_THRESHOLD && !this.act2Solved
      && from !== to && this.isValidIndex(from) && this.isValidIndex(to);
  }

  private applyOrder(next: Act2Symbol[]): Act2PuzzleEvent[] {
    const events: Act2PuzzleEvent[] = [];
    next.forEach((book, index) => {
      if (book === ACT2_BOOK_ORDER[index] && !this.isBookAligned(index)) {
        events.push({ type: 'bookAligned', book, index });
      }
    });
    this.books = next;
    if (this.act2Solved) events.push({ type: 'act2Solved' });
    return events;
  }
}
