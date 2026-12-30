import { describe, expect, it } from 'vitest';
import { ScarfPhysics } from '../src/core/ScarfPhysics';

describe('ScarfPhysics', () => {
  it('pins the head and keeps every segment finite and near its rest length', () => {
    const scarf = new ScarfPhysics(8);
    for (let frame = 0; frame < 360; frame++) {
      const velocity = frame < 180 ? 140 : -140;
      const anchor = { x: 200 + (frame < 180 ? frame : 360 - frame) * 2, y: 95 + Math.sin(frame / 11) * 2 };
      scarf.update(frame % 33 === 0 ? 0.4 : 1 / 60, anchor, velocity, velocity > 0 ? 1 : -1);
      expect(scarf.nodes).toHaveLength(8);
      expect(scarf.nodes[0].position).toEqual(anchor);
      for (let index = 1; index < scarf.nodes.length; index++) {
        const { position, prevPosition } = scarf.nodes[index];
        const parent = scarf.nodes[index - 1].position;
        const length = Math.hypot(position.x - parent.x, position.y - parent.y);
        expect(length).toBeGreaterThan(12);
        expect(length).toBeLessThan(18);
        expect(Number.isFinite(prevPosition.x) && Number.isFinite(prevPosition.y)).toBe(true);
      }
    }
  });

  it('sways in place and trails on either side after the player turns', () => {
    const scarf = new ScarfPhysics();
    const anchor = { x: 300, y: 100 };
    scarf.update(0, anchor, 0, 1);
    expect(scarf.nodes).toHaveLength(7);
    const tip = scarf.nodes[6].position;
    for (let frame = 0; frame < 240; frame++) scarf.update(1 / 60, anchor, 0, 1);
    const idleX = tip.x;
    for (let frame = 0; frame < 60; frame++) scarf.update(1 / 60, anchor, 0, 1);
    expect(Math.abs(tip.x - idleX)).toBeGreaterThan(1);
    for (let frame = 0; frame < 180; frame++) scarf.update(1 / 60, anchor, 160, 1);
    expect(tip.x).toBeLessThan(anchor.x - 65);
    for (let frame = 0; frame < 240; frame++) scarf.update(1 / 60, anchor, -160, -1);
    expect(tip.x).toBeGreaterThan(anchor.x + 65);
  });

  it('repositions cleanly when the neck anchor jumps to another scene', () => {
    const scarf = new ScarfPhysics(6);
    scarf.update(1 / 60, { x: 20, y: 40 }, 150, 1);
    const anchor = { x: 3600, y: 800 };
    scarf.update(0, anchor, 0, -1);
    expect(scarf.nodes[0].position).toEqual(anchor);
    expect(scarf.nodes[5].position.x).toBeCloseTo(anchor.x + 60);
  });
});
