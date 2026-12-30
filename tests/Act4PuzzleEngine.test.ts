import { describe, expect, it } from 'vitest';
import {
  Act4PuzzleEngine,
  CONSTELLATION_IDS,
  PRISM_TARGET_ANGLES,
  tracePrismBeam,
} from '../src/puzzles/Act4PuzzleEngine';

describe('Act4PuzzleEngine', () => {
  it('traces real 2D vector reflection: mirror III at 225° misses left, 135°/315° hits chart right', () => {
    // 镜 III 为 225° (\) 时，向上光线应向左反射，不能命中右侧星图
    const wrongTrace = tracePrismBeam([45, 135, 225]);
    expect(wrongTrace.hitChart).toBe(false);
    expect(wrongTrace.points[wrongTrace.points.length - 1].x).toBeLessThan(100);

    // 镜 III 为 135° (/) 或双面对称 315° 时，向上光线向右水平命中星图
    expect(tracePrismBeam([45, 135, 135]).hitChart).toBe(true);
    expect(tracePrismBeam([225, 315, 315]).hitChart).toBe(true);
  });

  it('completes moonlight prism -> telescope constellations -> armillary rings in sequence', () => {
    const engine = new Act4PuzzleEngine();
    expect(engine.isPrismSolved).toBe(false);
    expect(engine.isTelescopeSolved).toBe(false);
    expect(engine.starsLit).toBe(false);

    // 1. 旋转三面双面镜至正确光路（45°, 135°, 135° mod 180°）
    for (let i = 0; i < 3; i++) {
      let guard = 0;
      while (!engine.isMirrorAligned(i) && guard < 8) {
        engine.rotateMirror(i);
        guard++;
      }
      expect(engine.currentMirrorAngles[i] % 180).toBe(PRISM_TARGET_ANGLES[i] % 180);
    }
    expect(engine.isPrismSolved).toBe(true);

    // 2. 连出三组星宿（支持乱序点亮）
    for (const cid of CONSTELLATION_IDS) {
      engine.connectStar(cid, 3);
      engine.connectStar(cid, 0);
      engine.connectStar(cid, 2);
      engine.connectStar(cid, 1);
      expect(engine.isConstellationComplete(cid)).toBe(true);
    }
    expect(engine.isTelescopeSolved).toBe(true);

    // 3. 校准三层黄铜星环至 0°
    for (let r = 0; r < 3; r++) {
      let guard = 0;
      while (!engine.isRingAligned(r) && guard < 8) {
        engine.rotateRing(r, 45);
        guard++;
      }
      expect(engine.currentRingAngles[r]).toBe(0);
    }
    expect(engine.starsLit).toBe(true);
  });

  it('collects 3 moon tokens and serializes/restores cleanly', () => {
    const engine = new Act4PuzzleEngine();
    expect(engine.collectMoonToken('new_moon')).toEqual({ added: true, allCollected: false });
    expect(engine.collectMoonToken('new_moon')).toEqual({ added: false, allCollected: false });
    expect(engine.collectMoonToken('crescent_moon')).toEqual({ added: true, allCollected: false });
    expect(engine.collectMoonToken('full_moon')).toEqual({ added: true, allCollected: true });

    const saved = engine.serialize();
    const restored = new Act4PuzzleEngine();
    restored.restore(saved);
    expect(restored.collectedTokens).toHaveLength(3);
  });
});
