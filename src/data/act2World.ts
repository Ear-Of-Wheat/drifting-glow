import { isAct2PuzzleSave } from '../core/Act2PuzzleEngine';
import type { Act2PuzzleSave, FacingDirection, Vec2 } from '../core/types';

export const ACT2_WIDTH = 4320;
export const ACT2_HEIGHT = 1080;
export const ACT2_START = { x: 400, y: 640 };

// Vertical intersections of the walkable polygon, ordered from alley to ferry.
const PATH = [
  [100, 626, 673], [900, 615, 662], [1200, 610, 650], [1510, 610, 650],
  [1920, 590, 630], [2350, 590, 630], [2980, 650, 690], [4150, 650, 690],
] as const;

export function clampAct2Walk(x: number, y: number): Vec2 {
  const clampedX = Math.max(PATH[0][0], Math.min(PATH[PATH.length - 1][0], x));
  const index = PATH.findIndex(([edge], i) => i > 0 && clampedX <= edge);
  const [x0, min0, max0] = PATH[index - 1];
  const [x1, min1, max1] = PATH[index];
  const t = (clampedX - x0) / (x1 - x0);
  const top = min0 + (min1 - min0) * t;
  const bottom = max0 + (max1 - max0) * t;
  return { x: clampedX, y: Math.max(top, Math.min(bottom, y)) };
}

export const OUTDOOR_SPOTS = {
  old_umbrella: { x: 420, y: 637 },
  eaves_cat: { x: 680, y: 636 },
  alley_bookmark: { x: 925, y: 636 },
  wet_tiles: { x: 1100, y: 635 },
  bookshop_door: { x: 1350, y: 630 },
  corridor_bookmark: { x: 2180, y: 610 },
  paper_boat: { x: 4000, y: 671 },
};

// Normalized hotspot coordinates within the 4:3 indoor art, not the viewport.
export const INDOOR_SPOTS = {
  fogged_window: { x: .893, y: .43 }, old_shelf: { x: .48, y: .45 },
  borrow_register: { x: .82, y: .72 }, tea_stove: { x: .245, y: .8 },
  shelf_bookmark: { x: .45, y: .86 }, bookshop_exit: { x: .112, y: .92 },
};

export interface Act2Progress {
  location: 'outdoor' | 'indoor';
  player: { position: Vec2; facing: FacingDirection };
  puzzle: Act2PuzzleSave;
}

export function isAct2Progress(value: unknown): value is Act2Progress {
  if (typeof value !== 'object' || value === null || !('location' in value)
    || (value.location !== 'outdoor' && value.location !== 'indoor')
    || !('puzzle' in value) || !isAct2PuzzleSave(value.puzzle)
    || !('player' in value) || typeof value.player !== 'object' || value.player === null) return false;
  const { player } = value;
  if (!('facing' in player) || (player.facing !== -1 && player.facing !== 1)
    || !('position' in player) || typeof player.position !== 'object' || player.position === null) return false;
  const { position } = player;
  return 'x' in position && Number.isFinite(position.x) && 'y' in position && Number.isFinite(position.y);
}
