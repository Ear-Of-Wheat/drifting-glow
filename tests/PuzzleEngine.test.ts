import { describe, expect, it } from 'vitest';
import { PuzzleEngine } from '../src/core/PuzzleEngine';

describe('PuzzleEngine', () => {
  it('requires the log, lantern and three aligned signposts, and switches hints along the way', () => {
    const puzzle = new PuzzleEngine();
    const { signposts } = puzzle.state;
    expect(puzzle.getCurrentHint()).toContain('《旧驿风向日志》');
    expect(puzzle.revealStele(true)).toBe(false);
    expect(puzzle.setSignpostAngle('signpost_1', signposts.signpost_1.targetAngle)).toBe(false);
    expect(puzzle.collectFeather('by-the-post-office')).toBe(true);
    expect(puzzle.collectFeather('by-the-post-office')).toBe(false);

    expect(puzzle.readWindLog()).toBe(true);
    expect(puzzle.readWindLog()).toBe(false);
    expect(puzzle.getCurrentHint()).toContain('举起风灯');
    expect(puzzle.revealStele(false)).toBe(false);
    expect(puzzle.revealStele(true)).toBe(true);
    expect(puzzle.revealStele(true)).toBe(false);
    expect(puzzle.getCurrentHint()).toContain('三座歪斜的路牌');

    puzzle.setSignpostAngle('signpost_1', signposts.signpost_1.targetAngle - 0.4);
    expect(puzzle.isSignpostAligned('signpost_1')).toBe(true);
    puzzle.setSignpostAngle('signpost_2', signposts.signpost_2.targetAngle + 720);
    puzzle.setSignpostAngle('signpost_3', signposts.signpost_3.targetAngle + 1);
    expect(puzzle.isSignpostAligned('signpost_3')).toBe(false);
    expect(puzzle.state).toMatchObject({ cloudBridgeAppeared: false, act1_completed: false });
    expect(puzzle.setSignpostAngle('signpost_3', NaN)).toBe(false);

    puzzle.setSignpostAngle('signpost_3', signposts.signpost_3.targetAngle);
    expect(puzzle.state).toMatchObject({
      windLogRead: true,
      steleRevealed: true,
      cloudBridgeAppeared: true,
      act1_completed: true,
      collectedFeatherIds: ['by-the-post-office'],
    });
    expect(puzzle.setSignpostAngle('signpost_3', signposts.signpost_3.angle)).toBe(false);
    expect(puzzle.getCurrentHint()).toContain('还有 2 片');
    puzzle.collectFeather('by-the-bridge');
    expect(puzzle.getCurrentHint()).toContain('还有 1 片');
    puzzle.collectFeather('by-the-road');
    expect(puzzle.getCurrentHint()).toContain('三片羽毛都找到了');
    expect(puzzle.collectFeather('extra')).toBe(false);
  });

  it('allows the scene to define signpost angles and collects feathers independently', () => {
    const puzzle = new PuzzleEngine({
      signpost_1: { angle: 90, targetAngle: 450 },
      signpost_2: { angle: -90, targetAngle: 270 },
      signpost_3: { angle: 15, targetAngle: 15 },
    });
    for (const id of ['a', 'b', 'c']) puzzle.collectFeather(id);
    expect(puzzle.state.act1_completed).toBe(false);
    expect(puzzle.getCurrentHint()).toContain('邮亭');
    puzzle.readWindLog();
    puzzle.revealStele(true);
    expect(puzzle.state.act1_completed).toBe(true);
    expect(puzzle.getCurrentHint()).toContain('三片羽毛都找到了');
  });
});
