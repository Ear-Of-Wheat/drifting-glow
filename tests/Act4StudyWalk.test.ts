import { describe, expect, it } from 'vitest';
import {
  STUDY_DESK, STUDY_ENTRY, STUDY_LOOP_LENGTH, STUDY_STOPS, canCrossStudy, canStandInStudy,
  findStudyRoute, getStudyDeskSplitY, studyDistance, studyHeightRatio, studyOcclusion, walkStudyLoop,
} from '../src/scenes/act4StudyWalk';

describe('Act 4 study ring', () => {
  it('keeps the desk diagonal and excludes the desk, right pedestal, and left crate', () => {
    expect(STUDY_DESK[0].y - STUDY_DESK[1].y).toBeCloseTo(STUDY_DESK[3].y - STUDY_DESK[2].y);
    expect(canStandInStudy({ x: .5, y: .78 })).toBe(false);
    expect(canStandInStudy({ x: .658, y: .955 })).toBe(false);
    expect(canStandInStudy({ x: .15, y: .94 })).toBe(false);
  });

  it('reaches all anchors from the entrance and each other without crossing a forbidden surface', () => {
    const anchors = [STUDY_ENTRY, ...Object.values(STUDY_STOPS)];
    for (const from of anchors) for (const to of anchors) {
      const route = findStudyRoute(from, to);
      expect(route?.at(-1), `${JSON.stringify(from)} → ${JSON.stringify(to)}`).toEqual(to);
      expect(route?.every((p, i) => canCrossStudy(i ? route[i - 1] : from, p))).toBe(true);
    }
  });

  it('chooses the close rear edge for the cabinet and the front route for near objects', () => {
    for (const target of [STUDY_STOPS.globe, STUDY_STOPS.musicBox, STUDY_STOPS.crystals]) {
      const route = findStudyRoute(STUDY_ENTRY, target)!;
      const lastHalf = route.filter(point => point.x < .67);
      expect(lastHalf.every(point => point.y < .79)).toBe(true);
      const frontDetour = findStudyRoute(STUDY_ENTRY, STUDY_STOPS.compass)!;
      expect(route.reduce((sum, p, i) => sum + studyDistance(i ? route[i - 1] : STUDY_ENTRY, p), 0))
        .toBeLessThan(frontDetour.reduce((sum, p, i) => sum + studyDistance(i ? frontDetour[i - 1] : STUDY_ENTRY, p), 0)
          + studyDistance(STUDY_STOPS.compass, target) + .1);
    }
    const front = findStudyRoute(STUDY_ENTRY, STUDY_STOPS.magnifier)!;
    expect(front.filter(point => point.x < .70).every(point => point.y > .89)).toBe(true);
  });

  it('keeps the keyboard circuit continuous, inside the floor, and away from the cropped edge in both directions', () => {
    const count = 800;
    for (let i = 1; i <= count; i++) {
      const a = walkStudyLoop(STUDY_LOOP_LENGTH * (i - 1) / count);
      const b = walkStudyLoop(STUDY_LOOP_LENGTH * i / count);
      expect(b.y).toBeLessThan(.99);
      expect(canCrossStudy(a, b), `${JSON.stringify(a)} → ${JSON.stringify(b)}`).toBe(true);
      expect(canCrossStudy(b, a)).toBe(true);
    }
  });

  it('blends across the sloped depth line and uses the specified near/far scale', () => {
    expect(getStudyDeskSplitY(.53)).toBeLessThan(getStudyDeskSplitY(.38));
    const y = getStudyDeskSplitY(.54);
    expect(studyOcclusion({ x: .54, y: y - .02 })).toBe(1);
    expect(studyOcclusion({ x: .54, y })).toBeGreaterThan(0);
    expect(studyOcclusion({ x: .54, y })).toBeLessThan(1);
    expect(studyOcclusion({ x: .54, y: y + .02 })).toBe(0);
    expect(studyOcclusion(STUDY_ENTRY)).toBe(0);
    expect(studyHeightRatio(.66) / studyHeightRatio(.965)).toBeCloseTo(.89, 2);
    expect(studyHeightRatio(.81) / studyHeightRatio(.965)).toBeCloseTo(.945, 2);
  });
});
