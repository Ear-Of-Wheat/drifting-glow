import { describe, expect, it } from 'vitest';
import type { Act3RoomId } from '../src/puzzles/Act3PuzzleEngine';
import { ACT3_APPROACH, ACT3_WALK_START, canCrossAct3, canWalkAct3, findAct3Path, isAct3ForegroundInFront } from '../src/scenes/act3Walk';

const ROUTES = {
  hall: ['departure_board', 'lost_and_found', 'ticket_punch', 'brass_speaker', 'to_platform'],
  platform: ['brass_clock', 'old_suitcase', 'paper_plane', 'to_tower', 'to_hall', 'board_train'],
  tower: ['track_map', 'track_levers', 'telegraph', 'to_platform_from_tower'],
  carriage: ['sunset_sketchbook', 'hot_cocoa', 'depart_window'],
} as const satisfies Record<Act3RoomId, readonly (keyof typeof ACT3_APPROACH)[]>;

describe('Act 3 floor plans', () => {
  for (const room of Object.keys(ROUTES) as Act3RoomId[]) {
    it(`reaches every ${room} interaction from the start and from other interactions`, () => {
      const targets = ROUTES[room].map(id => ACT3_APPROACH[id]);
      for (const start of [ACT3_WALK_START[room], ...targets]) {
        for (const target of targets) {
          const path = findAct3Path(room, start, target);
          expect(path?.at(-1), `${JSON.stringify(start)} -> ${JSON.stringify(target)}`).toEqual(target);
          expect(path?.every((point, i) => canCrossAct3(room, i ? path[i - 1] : start, point))).toBe(true);
        }
      }
    });
  }

  it('rejects clicks on walls, tracks, furniture and the stair opening', () => {
    expect(canWalkAct3('hall', { x: .31, y: .55 })).toBe(false);
    expect(canWalkAct3('hall', { x: .71, y: .89 })).toBe(false);
    expect(canWalkAct3('platform', { x: .68, y: .89 })).toBe(false);
    expect(canWalkAct3('tower', { x: .83, y: .84 })).toBe(false);
    expect(canWalkAct3('carriage', { x: .51, y: .80 })).toBe(false);
    expect(findAct3Path('hall', ACT3_WALK_START.hall, { x: .31, y: .55 })).toBeNull();
  });

  it('routes around the bench instead of crossing it', () => {
    const from = ACT3_APPROACH.to_platform;
    const to = ACT3_APPROACH.brass_speaker;
    expect(canCrossAct3('hall', from, to)).toBe(false);
    expect(findAct3Path('hall', from, to)?.length).toBeGreaterThan(1);
  });

  it('keeps the pillar gap closed and sorts the platform bench along its angled front edge', () => {
    expect(canWalkAct3('platform', { x: .128, y: .851 })).toBe(false);
    expect(canWalkAct3('platform', ACT3_APPROACH.old_suitcase)).toBe(true);
    const bench = { shape: [], floor: [[.15, .836], [.299, .769]] } as const;
    expect(isAct3ForegroundInFront(bench, { x: .16, y: .812 })).toBe(true);
    expect(isAct3ForegroundInFront(bench, { x: .288, y: .812 })).toBe(false);
  });
});
