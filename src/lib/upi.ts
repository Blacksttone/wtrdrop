/** UPI payment link: opens GPay / PhonePe / Paytm with the payee, amount and note filled in. */
export function upiPayUrl(upi: string, name: string | null, amount: number, note: string) {
  // encodeURIComponent, not URLSearchParams: UPI apps show "+" for spaces.
  const q: [string, string][] = [["pa", upi.trim()], ["pn", name || "Waterdrop"], ["am", amount.toFixed(2)], ["cu", "INR"], ["tn", note.slice(0, 50)]];
  return `upi://pay?${q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}

/** A UPI transaction reference (UTR) is 12 digits. */
export const isUpiRef = (v: string) => /^\d{12}$/.test(v.trim());

/**
 * Split payments (customer pays online, Cashfree splits water money to the supplier) need Cashfree Easy Split,
 * which Cashfree gives only to registered companies (LLP / Pvt Ltd / partnership). Off until then: customers pay
 * the supplier straight by UPI instead.
 */
export const SPLIT_PAYMENTS = false;
