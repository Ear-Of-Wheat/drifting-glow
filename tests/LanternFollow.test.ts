import { describe, expect, it } from 'vitest';
import { LanternFollow } from '../src/core/LanternFollow';

describe('LanternFollow', () => {
  it('lags behind walking, then settles in front and above the stopped player', () => {
    const lantern = new LanternFollow();
    lantern.update(0, { x: 100, y: 200 }, 1);
    for (let step = 1; step <= 60; step++) lantern.update(1 / 60, { x: 100 + 3 * step, y: 200 }, 1);
    expect(lantern.state.position.x).toBeLessThan(352 - 15);
    expect(lantern.state.velocity.x).toBeGreaterThan(0);

    for (let step = 0; step < 180; step++) lantern.update(1 / 60, { x: 280, y: 200 }, 1);
    expect(lantern.state.position.x).toBeCloseTo(352, 1);
    expect(Math.abs(lantern.state.velocity.x)).toBeLessThan(0.01);
    expect(lantern.state.position.y).toBeLessThan(112);
    expect(lantern.state.position.y).toBeGreaterThan(100);
  });

  it('moves across the player smoothly and keeps bobbing and pulsing while raised', () => {
    const lantern = new LanternFollow();
    const player = { x: 300, y: 200 };
    lantern.update(0, player, 1);
    const firstTurn = lantern.update(1 / 60, player, -1);
    expect(firstTurn.position.x).toBeLessThan(372);
    expect(firstTurn.position.x).toBeGreaterThan(365);

    lantern.setRaised(true);
    for (let step = 0; step < 180; step++) lantern.update(1 / 60, player, -1);
    const raised = lantern.state;
    expect(raised.isRaised).toBe(true);
    expect(raised.position.x).toBeCloseTo(228, 1);
    expect(raised.position.y).toBeLessThan(71);
    expect(raised.glowRadius).toBeGreaterThan(120);
    for (let step = 0; step < 60; step++) lantern.update(1 / 60, player, -1);
    expect(Math.abs(lantern.state.position.y - raised.position.y)).toBeGreaterThan(1);
    expect(Math.abs(lantern.state.glowRadius - raised.glowRadius)).toBeGreaterThan(1);
  });
});
