import { describe, expect, it } from "vitest";
import { change } from "./Insights";

describe("insights", () => {
  it("shows the change vs last month", () => {
    expect(change(120, 100)).toBe("+20%");
    expect(change(90, 100)).toBe("−10%");
    expect(change(5, 0)).toBeNull();
  });
});
