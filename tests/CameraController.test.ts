import { describe, expect, it } from 'vitest';
import { CameraController } from '../src/core/CameraController';

describe('CameraController', () => {
  it('clamps both positions when dragging or resizing between aspect ratios', () => {
    const camera = new CameraController(4800, 1440, -30);
    expect(camera.state.x).toBe(0);
    camera.startDrag();
    camera.dragBy(-9000);
    expect(camera.state).toMatchObject({ mode: 'free_drag', x: 3360, targetX: 3360 });
    camera.setViewportWidth(2520);
    expect(camera.state).toMatchObject({ x: 2280, targetX: 2280 });
    camera.setViewportWidth(1920);
    camera.dragBy(-9000);
    expect(camera.state.x).toBe(2880);
    camera.setViewportWidth(5000);
    expect(camera.state).toMatchObject({ x: 0, targetX: 0 });
    camera.setViewportWidth(1440);
    camera.dragBy(9000);
    expect(camera.state.x).toBe(0);

    camera.returnToFollow();
    expect(camera.update(10, 9000, 1)).toMatchObject({ x: 3360, targetX: 3360 });
    expect(camera.update(10, -9000, -1)).toMatchObject({ x: 0, targetX: 0 });
  });

  it('follows with a deadzone and places the player near 40% or 60% of the screen', () => {
    const camera = new CameraController(4800, 1920);
    const right = camera.update(5, 2500, 1);
    expect((2500 - right.x) / 1920).toBeCloseTo(0.4, 1);
    expect(camera.update(1, 2496, 1).targetX).toBe(right.targetX);

    const left = camera.update(5, 2496, -1);
    expect((2496 - left.x) / 1920).toBeCloseTo(0.6, 1);
    expect(left.x).toBeLessThan(right.x);
  });

  it('converges by the same amount for the same elapsed follow time', () => {
    const coarse = new CameraController(4800, 1920);
    const fine = new CameraController(4800, 1920);
    coarse.update(1, 2750, 1);
    for (let frame = 0; frame < 60; frame++) fine.update(1 / 60, 2750, 1);
    expect(fine.state.x).toBeCloseTo(coarse.state.x, 9);
  });

  it('holds the preview after release and resumes smoothly when the player moves', () => {
    const camera = new CameraController(4800, 1920);
    camera.update(0, 1000, 1);
    camera.startDrag();
    camera.dragBy(-1200);
    camera.endDrag();
    camera.dragBy(-100);
    expect(camera.update(1, 1000, 1)).toMatchObject({ mode: 'free_drag', x: 1200 });
    const resumed = camera.update(1 / 60, 1010, 1);
    expect(resumed.mode).toBe('follow');
    expect(resumed.x).toBeLessThan(1200);
    expect(resumed.x).toBeGreaterThan(resumed.targetX);
  });
});
