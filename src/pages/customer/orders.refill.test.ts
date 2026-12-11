import { describe, expect, it } from "vitest";
import { looksLikeAddress, usualRefill } from "./Orders";

describe("refill request", () => {
  it("uses the weekly required cans first", () => {
    expect(usualRefill(6, 3, 4)).toBe(6);
    expect(usualRefill(null, 3, 4)).toBe(3);
    expect(usualRefill(0, null, null)).toBe(2);
  });
  it("rejects GST numbers and one-word addresses", () => {
    expect(looksLikeAddress("33AAACC2474P1ZI")).toBe(false);
    expect(looksLikeAddress("Anna Nagar")).toBe(false);
    expect(looksLikeAddress("12, Lake View Road, Anna Nagar")).toBe(true);
  });
});
