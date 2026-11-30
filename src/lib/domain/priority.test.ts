import { describe, expect, it } from "vitest";
import { sortByPriority } from "./priority";

describe("order priority", () => {
  it("puts critical customers first, then low, then oldest first", () => {
    const orders = [
      { id: "a", customer_id: "ok1", created_at: "2026-11-30T08:00:00Z" },
      { id: "b", customer_id: "crit", created_at: "2026-11-30T10:00:00Z" },
      { id: "c", customer_id: "low", created_at: "2026-11-30T09:00:00Z" },
      { id: "d", customer_id: "ok2", created_at: "2026-11-30T07:00:00Z" },
    ];
    const levels: Record<string, string> = { crit: "critical", low: "low", ok1: "ok", ok2: "ok" };
    expect(sortByPriority(orders, (c) => levels[c]).map((o) => o.id)).toEqual(["b", "c", "d", "a"]);
  });
});
