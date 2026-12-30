import { expect, it } from 'vitest';
import { Act2PuzzleEngine, isAct2PuzzleSave } from '../src/core/Act2PuzzleEngine';
import { ChapterProgressStore, isAct1Progress } from '../src/core/ChapterProgressStore';
import { JournalStore, MemoryStorage } from '../src/core/JournalStore';
import { PuzzleEngine } from '../src/core/PuzzleEngine';
import type { Act1Progress } from '../src/core/types';

it('offers continue only for valid snapshots and keeps acts and postcard messages independent', () => {
  const storage = new MemoryStorage();
  const store = new ChapterProgressStore(storage);
  const act1 = new PuzzleEngine();
  const act2 = new Act2PuzzleEngine();
  const journal = new JournalStore([], storage);
  expect(store.canContinue('act1', isAct1Progress)).toBe(false);
  expect(store.canContinue('act2', isAct2PuzzleSave)).toBe(false);
  act1.readWindLog();
  act1.revealStele(true);
  act1.setSignpostAngle('signpost_1', 0);
  act1.collectFeather('feather_dandelion');
  act2.wipeWindow(.5);
  const checkpoint: Act1Progress = {
    location: 'act1_indoor', player: { position: { x: 2200, y: 805 }, facing: -1 }, puzzle: act1.serialize(),
  };
  store.save('act1', checkpoint);
  store.save('act2', act2.serialize());
  journal.unlockPostcard('act1', 1712345678000);
  journal.setPostcardMessage('act1', '留给下次见面的我');

  const restored = new ChapterProgressStore(storage);
  expect(restored.canContinue('act1', isAct1Progress)).toBe(true);
  expect(restored.canContinue('act2', isAct2PuzzleSave)).toBe(true);
  expect(restored.load('act1', isAct1Progress)).toEqual(checkpoint);
  expect(restored.load('act2', isAct2PuzzleSave)).toEqual(act2.serialize());
  expect(restored.canContinue('act1', isAct2PuzzleSave)).toBe(false);
  const restoredPuzzle = new PuzzleEngine();
  expect(restoredPuzzle.restore(restored.load('act1', isAct1Progress)?.puzzle)).toBe(true);
  expect(restoredPuzzle.state).toEqual(act1.state);
  expect(new JournalStore([], storage).getUnlockedPostcardIds()).toEqual(['act1']);
  expect(new JournalStore([], storage).getPostcard('act1').message).toBe('留给下次见面的我');
  expect(new JournalStore([], storage).getPostcardUnlockedAt('act1')).toBe(1712345678000);
});

it('rejects corrupted saves and derives the bridge completion from a valid puzzle snapshot', () => {
  const storage = new MemoryStorage();
  storage.setItem('drifting-glow:chapter:act1', '{');
  const progress = new ChapterProgressStore(storage);
  expect(progress.canContinue('act1', isAct1Progress)).toBe(false);
  const puzzle = new PuzzleEngine();
  puzzle.readWindLog();
  puzzle.revealStele(true);
  const save = { ...puzzle.serialize(), signpostAngles: { signpost_1: 0, signpost_2: 90, signpost_3: 180 } };
  expect(puzzle.restore(save)).toBe(true);
  expect(puzzle.state.act1_completed).toBe(true);
  expect(puzzle.state.cloudBridgeAppeared).toBe(true);
  expect(puzzle.restore({ ...save, windLogRead: false })).toBe(false);
  expect(puzzle.state.act1_completed).toBe(true);
});
