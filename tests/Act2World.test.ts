import { describe, expect, it } from 'vitest';
import { Act2PuzzleEngine } from '../src/core/Act2PuzzleEngine';
import { ACT2_START, INDOOR_SPOTS, OUTDOOR_SPOTS, clampAct2Walk, isAct2Progress } from '../src/data/act2World';
import act2 from '../src/data/act2.json';

describe('rain-eaves world', () => {
  it('clamps movement to the endpoints and the correct vertical band through the door, side corridor and pier', () => {
    expect(clampAct2Walk(ACT2_START.x, ACT2_START.y)).toEqual(ACT2_START);
    expect(clampAct2Walk(-500, 1000)).toEqual({ x: 100, y: 673 });
    expect(clampAct2Walk(5000, 0)).toEqual({ x: 4150, y: 650 });
    expect(clampAct2Walk(1350, 0)).toEqual({ x: 1350, y: 610 });
    expect(clampAct2Walk(1350, 1000)).toEqual({ x: 1350, y: 650 });
    expect(clampAct2Walk(2180, 1000)).toEqual({ x: 2180, y: 630 });
    expect(clampAct2Walk(4000, 1000)).toEqual({ x: 4000, y: 690 });
    expect(Math.abs(clampAct2Walk(2350.01, 0).y - clampAct2Walk(2349.99, 0).y)).toBeLessThan(.002);
    for (const spot of Object.values(OUTDOOR_SPOTS)) expect(clampAct2Walk(spot.x, spot.y)).toEqual(spot);
  });

  it('places every configured interaction in exactly one of the two presentations', () => {
    for (const interaction of act2.interactions) {
      expect(interaction.id in OUTDOOR_SPOTS).toBe(interaction.locationId !== 'bookshop');
      expect(interaction.id in INDOOR_SPOTS).toBe(interaction.locationId === 'bookshop');
    }
  });

  it('validates indoor/outdoor saves without accepting another chapter location or invalid player state', () => {
    const puzzle = new Act2PuzzleEngine();
    puzzle.wipeWindow(.43);
    const good = { location: 'indoor', player: { position: ACT2_START, facing: 1 }, puzzle: puzzle.serialize() };
    expect(isAct2Progress(good)).toBe(true);
    expect(isAct2Progress({ ...good, location: 'outdoor' })).toBe(true);
    expect(isAct2Progress({ ...good, location: 'act1_indoor' })).toBe(false);
    expect(isAct2Progress({ ...good, player: { ...good.player, facing: 0 } })).toBe(false);
    expect(isAct2Progress({ ...good, player: { ...good.player, position: { x: Infinity, y: 640 } } })).toBe(false);
  });
});
