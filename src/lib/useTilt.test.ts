import { describe, expect, it } from "vitest";
import { clampTilt, stepWater, type WaterState } from "./useTilt";

const run = (s: WaterState, target: number, frames: number, push = 0) => {
  const seen: number[] = [];
  for (let i = 0; i < frames; i++) { s = stepWater(s, target, i === 0 ? push : 0); seen.push(s.angle); }
  return { s, seen };
};

describe("water physics", () => {
  it("limits how far the water leans", () => {
    expect(clampTilt(70)).toBe(40);
    expect(clampTilt(-90)).toBe(-40);
  });
  it("follows a tilt with a small overshoot, then settles", () => {
    const { s, seen } = run({ angle: 0, vel: 0, agitation: 0 }, -20, 240);
    expect(Math.min(...seen)).toBeLessThan(-20.5); // swings a bit past level
    expect(Math.min(...seen)).toBeGreaterThan(-26); // but not bouncy
    expect(Math.abs(s.angle + 20)).toBeLessThan(0.3); // and comes to rest
  });
  it("a push makes it slosh and the waves get rough, then calm", () => {
    const after = run({ angle: 0, vel: 0, agitation: 0 }, 0, 20, 3).s;
    expect(after.agitation).toBeGreaterThan(0.3);
    const calm = run(after, 0, 400).s;
    expect(Math.abs(calm.angle)).toBeLessThan(0.3);
    expect(calm.agitation).toBeLessThan(0.05);
  });
});
