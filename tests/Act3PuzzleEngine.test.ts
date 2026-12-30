import { describe, expect, it } from 'vitest';
import { Act3PuzzleEngine, isAct3Progress } from '../src/puzzles/Act3PuzzleEngine';

describe('Act3PuzzleEngine (Dusk Cloud Station)', () => {
  it('solves departure board when flipped to 18:45 · 晚霞线', () => {
    const engine = new Act3PuzzleEngine();
    expect(engine.isBoardSolved).toBe(false);

    // 0 -> '1', 1 -> '8', 2 -> '4', 3 -> '5', 4 -> '晚霞线'
    engine.cycleBoardSlot(0); // '1'
    engine.cycleBoardSlot(1);
    engine.cycleBoardSlot(1); // '8'
    engine.cycleBoardSlot(2);
    engine.cycleBoardSlot(2);
    engine.cycleBoardSlot(2); // '4'
    engine.cycleBoardSlot(3); // '5'
    engine.cycleBoardSlot(4);
    const finalFlip = engine.cycleBoardSlot(4); // '晚霞线'

    expect(finalFlip.solvedNow).toBe(true);
    expect(engine.isBoardSolved).toBe(true);
    expect(engine.currentBoardValues).toEqual(['1', '8', '4', '5', '晚霞线']);
  });

  it('unlocks signal tower when brass clock reaches 18:45', () => {
    const engine = new Act3PuzzleEngine();
    expect(engine.isTowerUnlocked).toBe(false);

    // Starts at 16:15 -> +2 hours, +30 minutes -> 18:45
    engine.advanceClockHour(); // 17:15
    engine.advanceClockHour(); // 18:15
    engine.advanceClockMinute(); // 18:30
    const res = engine.advanceClockMinute(); // 18:45

    expect(res.solvedNow).toBe(true);
    expect(engine.isClockSolved).toBe(true);
    expect(engine.isTowerUnlocked).toBe(true);
  });

  it('requires blue -> gold -> green lever sequence and gently resets on wrong order', () => {
    const engine = new Act3PuzzleEngine();
    expect(engine.pullLever('gold')).toEqual({ accepted: false, reset: true, solvedNow: false });
    expect(engine.currentPulledLevers).toEqual([]);

    expect(engine.pullLever('blue')).toEqual({ accepted: true, reset: false, solvedNow: false });
    expect(engine.pullLever('green')).toEqual({ accepted: false, reset: true, solvedNow: false });
    expect(engine.currentPulledLevers).toEqual([]);

    expect(engine.pullLever('blue')).toEqual({ accepted: true, reset: false, solvedNow: false });
    expect(engine.pullLever('gold')).toEqual({ accepted: true, reset: false, solvedNow: false });
    expect(engine.pullLever('green')).toEqual({ accepted: true, reset: false, solvedNow: true });
    expect(engine.trainArrived).toBe(true);
  });

  it('tracks 3 hidden tickets and serializes/restores cleanly', () => {
    const engine = new Act3PuzzleEngine();
    engine.readLostFound();
    expect(engine.collectTicket('dusk_ticket')).toEqual({ added: true, allCollected: false });
    expect(engine.collectTicket('breeze_ticket')).toEqual({ added: true, allCollected: false });
    expect(engine.collectTicket('starlight_ticket')).toEqual({ added: true, allCollected: true });

    const saved = engine.serialize();
    expect(isAct3Progress({ room: 'platform', puzzle: saved })).toBe(true);
    expect(isAct3Progress({ room: 'invalid', puzzle: saved })).toBe(false);

    const restored = new Act3PuzzleEngine();
    restored.restore(saved);
    expect(restored.collectedTickets).toEqual(['dusk_ticket', 'breeze_ticket', 'starlight_ticket']);
  });
});
