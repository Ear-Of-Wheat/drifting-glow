import { describe, expect, it } from 'vitest';
import { Act5PuzzleEngine, CHIME_TARGET_LEVELS } from '../src/puzzles/Act5PuzzleEngine';

describe('Act5PuzzleEngine', () => {
  it('solves wind chimes in dock and unlocks petal key', () => {
    const engine = new Act5PuzzleEngine();
    expect(engine.isChimesSolved).toBe(false);

    for (let i = 0; i < 5; i++) {
      let guard = 0;
      while (!engine.isChimeAligned(i) && guard < 4) {
        engine.cycleChime(i);
        guard++;
      }
      expect(engine.currentChimeLevels[i]).toBe(CHIME_TARGET_LEVELS[i]);
    }
    expect(engine.isChimesSolved).toBe(true);
    expect(engine.hasPetalKey).toBe(true);
  });

  it('rotates stained glass rings to 0 deg and unlocks dawn prism core', () => {
    const engine = new Act5PuzzleEngine();
    for (let i = 0; i < 3; i++) {
      let guard = 0;
      while (!engine.isGlassRingAligned(i) && guard < 10) {
        engine.rotateGlassRing(i, 45);
        guard++;
      }
    }
    expect(engine.isGlassSolved).toBe(true);
    expect(engine.hasDawnPrismCore).toBe(true);
  });

  it('places four emblems chronologically and aligns sundial pointer to dawn', () => {
    const engine = new Act5PuzzleEngine();
    expect(engine.placeEmblem('morning', 'act2').correct).toBe(false);
    expect(engine.placeEmblem('morning', 'act1').correct).toBe(true);
    expect(engine.placeEmblem('rain', 'act2').correct).toBe(true);
    expect(engine.placeEmblem('dusk', 'act3').correct).toBe(true);
    expect(engine.placeEmblem('night', 'act4').allPlaced).toBe(true);

    let solved = false;
    for (let i = 0; i < 10; i++) {
      const res = engine.rotateSundialPointer(45);
      if (res.justSolved) solved = true;
    }
    expect(solved).toBe(true);
    expect(engine.dawnLit).toBe(true);
  });

  it('collects 3 morning-dew glass petals and serializes/restores cleanly', () => {
    const engine = new Act5PuzzleEngine();
    expect(engine.collectPetal('gold_petal')).toEqual({ added: true, allCollected: false });
    expect(engine.collectPetal('rose_petal')).toEqual({ added: true, allCollected: false });
    expect(engine.collectPetal('mist_petal')).toEqual({ added: true, allCollected: true });

    const snap = engine.serialize();
    const restored = new Act5PuzzleEngine();
    restored.restore(snap);
    expect(restored.collectedPetals).toHaveLength(3);
  });
});
