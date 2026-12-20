import { describe, expect, it } from "vitest";
import { tidyPhone } from "./phoneHint";

describe("tidyPhone", () => {
  it("formats Indian numbers from the SIM", () => {
    expect(tidyPhone("+919876543210")).toBe("98765 43210");
    expect(tidyPhone("919876543210")).toBe("98765 43210");
    expect(tidyPhone("9876543210")).toBe("98765 43210");
  });
  it("leaves other numbers as digits", () => {
    expect(tidyPhone("+44 20 7946 0958")).toBe("+442079460958");
  });
});
