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

export type UpiResult = { status: "success" | "failure" | "unknown"; ref: string | null };

/**
 * Reads what a UPI app sends back, e.g. "txnId=AB1&responseCode=00&Status=SUCCESS&txnRef=WD123&ApprovalRefNo=412345678901".
 * The bank reference (ApprovalRefNo, the UTR) is preferred; then txnId / txnRef.
 */
export function parseUpiResponse(raw: string | null | undefined): UpiResult {
  if (!raw || !raw.trim()) return { status: "unknown", ref: null };
  const map = new Map<string, string>();
  for (const part of raw.split("&")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    let v = part.slice(i + 1).trim();
    try { v = decodeURIComponent(v); } catch { /* keep as is */ }
    map.set(part.slice(0, i).trim().toLowerCase(), v);
  }
  const s = (map.get("status") ?? "").toUpperCase();
  const code = map.get("responsecode");
  const ref = [map.get("approvalrefno"), map.get("txnid"), map.get("txnref")].find((v) => v && v.toLowerCase() !== "null" && v.trim()) ?? null;
  const status = s === "SUCCESS" || s === "SUBMITTED" || (!s && code === "00") ? "success" : s === "FAILURE" || s === "FAILED" ? "failure" : "unknown";
  return { status, ref: ref ? ref.slice(0, 60) : null };
}
