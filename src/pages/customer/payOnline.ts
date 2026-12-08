import { useQuery } from "@tanstack/react-query";
import { isNativeApp, openExternal, siteUrl } from "@/lib/native";
import { rpc, supabase } from "@/lib/supabase";
import { payInApp } from "../public/Pay";

/** Online pay is shown only when the supplier has set up their bank with Cashfree (Easy Split). */
export function useOnlinePayEnabled(customerId: string) {
  return useQuery({
    queryKey: ["online-pay", customerId],
    queryFn: async () => (await rpc<{ enabled: boolean } | null>("customer_online_pay_status", { p_customer_id: customerId }))?.enabled === true,
    staleTime: 5 * 60_000,
  });
}

/**
 * Pays the water bill through Cashfree. The supplier's share is split to the supplier's bank,
 * the Waterdrop app fee stays with Waterdrop. Marked paid only after the server confirms with Cashfree.
 */
export async function payOnline(customerId: string, amount: number): Promise<"paid" | "failed" | "pending" | "cancelled" | "redirected"> {
  if (!(amount >= 1)) throw new Error("Enter an amount");
  const { data, error } = await supabase.functions.invoke("cashfree-customer/create", { body: { customer_id: customerId, amount } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const detail = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(detail?.error ?? error.message);
  }
  try {
    return await payInApp(data.payment_session_id, data.mode, data.order_id);
  } catch {
    const path = `/pay?s=${encodeURIComponent(data.payment_session_id)}&m=${data.mode}`;
    if (isNativeApp) await openExternal(`${siteUrl()}${path}`); else window.location.href = path;
    return "redirected";
  }
}
