import { describe, expect, it } from "vitest";
import { homePlanLines, tierFee } from "./plans";

const tiers = [{ max: 10, fee: 0 }, { max: 19, fee: 10 }, { max: 20, fee: 20 }, { max: 30, fee: 30 }, { max: 40, fee: 40 }];

describe("home single plan", () => {
  it("matches the owner's sheet", () => {
    expect([0, 10, 11, 19, 20, 21, 30, 31, 40, 41, 90].map((n) => tierFee(n, tiers, 50))).toEqual([0, 0, 10, 10, 20, 30, 30, 40, 40, 50, 50]);
  });
  it("lists the steps", () => {
    const h = homePlanLines({ single_tiers: tiers, single_top_fee: 50, family_free_cans: 15, family_fee: 29, bulk_order_fee: 10 });
    expect(h.single.map((l) => l.cans)).toEqual(["1–10", "11–19", "20", "21–30", "31–40", "41+"]);
    expect([h.familyFree, h.familyFee, h.bulkFee]).toEqual([15, 29, 10]);
  });
});
