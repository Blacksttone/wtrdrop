import { registerPlugin } from "@capacitor/core";
import { isNativeApp, openExternal } from "@/lib/native";
import { parseUpiResponse, type UpiResult } from "@/lib/upi";

interface WdUpiPayPlugin { pay(o: { url: string; title?: string }): Promise<{ resultCode: number; response: string }> }
const WdUpiPay = registerPlugin<WdUpiPayPlugin>("WdUpiPay");

/**
 * Android app: opens the UPI app and waits for it to say how the payment went (and its reference).
 * Elsewhere (or if the app sends nothing back) the result is "unknown" and the person enters the reference.
 */
export async function payWithUpiApp(url: string, title: string): Promise<UpiResult> {
  if (!isNativeApp) { await openExternal(url); return { status: "unknown", ref: null }; }
  try {
    const r = await WdUpiPay.pay({ url, title });
    return parseUpiResponse(r.response);
  } catch (e) {
    // Older app builds without the plugin: just open the link.
    if (String((e as { code?: string })?.code ?? "").includes("UNIMPLEMENTED") || /not implemented/i.test(String(e))) {
      await openExternal(url);
      return { status: "unknown", ref: null };
    }
    throw e;
  }
}
