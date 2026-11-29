import { describe, expect, it } from "vitest";
import { clampTilt, isShake } from "./useTilt";

describe("phone tilt", () => {
  it("limits how far the water leans", () => {
    expect(clampTilt(70)).toBe(40);
    expect(clampTilt(-90)).toBe(-40);
    expect(clampTilt(12)).toBe(12);
  });
  it("spots a shake but not normal movement", () => {
    const still = { x: 0, y: 9.8, z: 0.3 };
    expect(isShake(null, still)).toBe(false);
    expect(isShake(still, { x: 1, y: 9.5, z: 0.8 })).toBe(false);
    expect(isShake(still, { x: 14, y: -4, z: 6 })).toBe(true);
  });
});
