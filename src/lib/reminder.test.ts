import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/native", () => ({ siteUrl: () => "https://example.test" }));
import { paymentReminderText, waNumber, whatsappUrl } from "./reminder";

describe("payment reminder", () => {
  it("adds 91 to 10-digit numbers", () => {
    expect(waNumber("98765 43210")).toBe("919876543210");
    expect(waNumber("+91 98765 43210")).toBe("919876543210");
  });
  it("says the amount and the UPI ID", () => {
    const t = paymentReminderText({ customer: "Meena", business: "Blue Waters", due: 1240.5, upi: "blue@upi" });
    expect(t).toContain("₹1,241");
    expect(t).toContain("blue@upi");
    expect(t).toContain("/app/bills");
  });
  it("leaves out UPI when there is none", () => {
    expect(paymentReminderText({ customer: "A", business: "B", due: 10 })).not.toContain("UPI to");
  });
  it("builds a wa.me link with the text", () => {
    expect(whatsappUrl("9876543210", "Hi there")).toBe("https://wa.me/919876543210?text=Hi%20there");
  });
});
