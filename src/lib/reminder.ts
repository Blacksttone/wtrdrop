import { siteUrl } from "@/lib/native";

/** wa.me number: 10-digit Indian numbers get the 91 country code. */
export const waNumber = (phone: string) => { const d = phone.replace(/\D/g, ""); return d.length === 10 ? `91${d}` : d; };

const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Polite payment reminder, English + Tamil, with the UPI ID and an app link to pay online. */
export function paymentReminderText(o: { customer: string; business: string; due: number; upi?: string | null }): string {
  const upi = o.upi?.trim();
  return [
    `Hello ${o.customer} 🙏`,
    `This is ${o.business}. Your water bill balance is ${rupees(o.due)}.`,
    upi ? `Pay by UPI to: ${upi}` : null,
    `Or pay in the Waterdrop app: ${siteUrl()}/app/bills`,
    "",
    `வணக்கம்! உங்கள் தண்ணீர் பில் நிலுவை ${rupees(o.due)}. தயவுசெய்து செலுத்தவும். நன்றி!`,
  ].filter((l) => l !== null).join("\n");
}

/** WhatsApp link that opens the chat with the message typed in (the person still taps Send). */
export function whatsappUrl(phone: string, text: string): string {
  return `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;
}
