import { describe, expect, it } from "vitest";
import { isUpiRef, parseUpiResponse, upiPayUrl } from "./upi";

describe("upi", () => {
  it("builds a UPI link with amount and note", () => {
    const u = new URL(upiPayUrl("tamil@okaxis", "Tamil water", 414, "Water bill TW-001-26/27"));
    expect(u.protocol).toBe("upi:");
    expect(u.searchParams.get("pa")).toBe("tamil@okaxis");
    expect(u.searchParams.get("am")).toBe("414.00");
    expect(u.searchParams.get("tn")).toBe("Water bill TW-001-26/27");
    expect(upiPayUrl("a@b", "X", 1, "Water bill")).toContain("tn=Water%20bill");
  });
  it("checks the 12-digit reference", () => {
    expect(isUpiRef("123456789012")).toBe(true);
    expect(isUpiRef("12345")).toBe(false);
  });
});

describe("parseUpiResponse", () => {
  it("reads a success with the bank reference", () => {
    expect(parseUpiResponse("txnId=AXI123&responseCode=00&Status=SUCCESS&txnRef=WD1&ApprovalRefNo=412345678901"))
      .toEqual({ status: "success", ref: "412345678901" });
  });
  it("reads a failure", () => expect(parseUpiResponse("Status=FAILURE&txnId=X1").status).toBe("failure"));
  it("nothing back is unknown", () => expect(parseUpiResponse("")).toEqual({ status: "unknown", ref: null }));
  it("ignores null fields", () => expect(parseUpiResponse("status=success&ApprovalRefNo=null&txnId=T9").ref).toBe("T9"));
});
