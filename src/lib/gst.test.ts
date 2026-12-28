import { describe, expect, it } from "vitest";
import { gstRows } from "./gst";

describe("gstRows", () => {
  it("is empty without GST", () => expect(gstRows({ tax_rate: 0, tax_amount: 0 })).toEqual([]));
  it("splits 18% into CGST and SGST", () => expect(gstRows({ tax_rate: 18, tax_amount: 35.83 })).toEqual([["CGST @ 9%", 17.92], ["SGST @ 9%", 17.91]]));
});
