import { describe, expect, it } from "vitest";
import { cleanParam, templateMessage, waNumber } from "./whatsapp";

describe("whatsapp", () => {
  it("cleans template parameters", () => {
    expect(cleanParam("Bill ready\nPay by 10th\t now   please")).toBe("Bill ready · Pay by 10th · now please");
    expect(cleanParam("")).toBe("-");
  });
  it("formats Indian numbers", () => {
    expect(waNumber("98765 43210")).toBe("919876543210");
    expect(waNumber("+91 98765-43210")).toBe("919876543210");
    expect(waNumber("123")).toBeNull();
  });
  it("builds a template message with first name, title, message, link", () => {
    const m = templateMessage({ to: "919876543210", template: "waterdrop_update", lang: "en", name: "Meena Iyer",
      title: "Water bill overdue", message: "Pay ₹520\nby 12 Dec", link: "https://example.in/app/bills" });
    expect(m.type).toBe("template");
    expect(m.template.components[0].parameters.map((p) => p.text)).toEqual(["Meena", "Water bill overdue", "Pay ₹520 · by 12 Dec", "https://example.in/app/bills"]);
  });
});
