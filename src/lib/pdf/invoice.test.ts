import { describe, expect, it } from "vitest";
import { amountInWords } from "./invoice";

describe("amountInWords", () => {
  it("uses the Indian system", () => {
    expect(amountInWords(1120)).toBe("Rupees One Thousand One Hundred Twenty Only");
    expect(amountInWords(250000)).toBe("Rupees Two Lakh Fifty Thousand Only");
    expect(amountInWords(12345678.5)).toBe("Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight and Fifty Paise Only");
    expect(amountInWords(0)).toBe("Rupees Zero Only");
  });
});
