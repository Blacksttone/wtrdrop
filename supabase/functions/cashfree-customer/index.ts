// Customers pay their water bill online through Cashfree, split with Easy Split:
// the supplier's share goes to the supplier's bank (vendor), the Waterdrop app fee stays with Waterdrop.
//   POST /cashfree-customer/create   (signed in) { customer_id, amount } -> { order_id, payment_session_id, mode }
//   POST /cashfree-customer/verify   { order_id } -> re-checks with Cashfree and records the payment
//   POST /cashfree-customer/webhook  (Cashfree; signature checked)
// A payment counts only after Cashfree itself reports the order PAID.
import { cashfreeConfig, createOrder, getOrder, verifyCashfreeSignature, webhookOrderId } from "../_shared/cashfree.ts";
import { corsHeaders, json, siteUrl } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";

const fnUrl = () => `${Deno.env.get("SUPABASE_URL")}/functions/v1/cashfree-customer`;

async function settle(orderId: string) {
  const cf = cashfreeConfig((k) => Deno.env.get(k));
  if (!cf) return { status: "not_configured" };
  const db = adminClient();
  const { data: p } = await db.from("payments").select("id, status").eq("gateway_order_id", orderId).maybeSingle();
  if (!p) return { status: "unknown_order" };
  if (p.status === "succeeded") return { status: "paid" };
  const order = await getOrder(cf, orderId);
  if (order.order_status === "PAID") {
    const { error } = await db.rpc("confirm_gateway_payment", { p_gateway_order_id: orderId, p_gateway_payment_id: order.cf_order_id ?? orderId, p_amount: order.order_amount });
    if (error) throw new Error(error.message);
    return { status: "paid" };
  }
  if (order.order_status === "EXPIRED" || order.order_status === "TERMINATED") {
    await db.rpc("fail_gateway_payment", { p_gateway_order_id: orderId, p_reason: `Cashfree ${order.order_status}` });
    return { status: "failed" };
  }
  return { status: "pending" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const action = new URL(req.url).pathname.split("/").pop();
  const cf = cashfreeConfig((k) => Deno.env.get(k));
  try {
    if (action === "webhook") {
      const raw = await req.text();
      if (!cf || !(await verifyCashfreeSignature(raw, req.headers.get("x-webhook-timestamp"), req.headers.get("x-webhook-signature"), cf.secret))) {
        return json({ error: "invalid signature" }, 401);
      }
      const orderId = webhookOrderId(JSON.parse(raw));
      if (orderId) await settle(orderId);
      return json({ ok: true });
    }
    if (action === "verify") {
      const { order_id } = await req.json().catch(() => ({}));
      if (typeof order_id !== "string" || !/^[A-Za-z0-9_-]{6,45}$/.test(order_id)) return json({ error: "invalid order" }, 400);
      return json(await settle(order_id));
    }
    if (action === "create") {
      if (!cf) return json({ error: "Online payment is not set up yet. Please pay by UPI." }, 503);
      const auth = req.headers.get("Authorization");
      if (!auth) return json({ error: "unauthorized" }, 401);
      const { data: u, error: uErr } = await userClient(auth).auth.getUser();
      if (uErr || !u.user) return json({ error: "unauthorized" }, 401);
      const { customer_id, amount } = await req.json().catch(() => ({}));
      const amt = Math.round(Number(amount) * 100) / 100;
      if (typeof customer_id !== "string" || !(amt >= 1) || amt > 1_000_000) return json({ error: "invalid amount" }, 400);
      const orderId = `wdc_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
      const { data: info, error } = await adminClient().rpc("start_customer_online_payment", {
        p_customer_id: customer_id, p_amount: amt, p_order_id: orderId, p_actor: u.user.id,
      });
      if (error) return json({ error: error.message }, 400);
      const vendorAmount = Number(info.vendor_amount);
      const order = await createOrder(cf, {
        orderId, amount: Number(info.amount), customerId: `cus_${String(info.customer_id).replace(/-/g, "")}`.slice(0, 50),
        phone: info.phone, email: info.email, name: info.name,
        returnUrl: `${siteUrl()}/pay/done?order_id=${orderId}&kind=water`, notifyUrl: `${fnUrl()}/webhook`,
        note: `Water bill · ${info.supplier_name}`,
        splits: vendorAmount > 0 ? [{ vendor_id: info.vendor_id, amount: vendorAmount }] : [],
      });
      return json({ order_id: orderId, payment_session_id: order.payment_session_id, mode: cf.env });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 502);
  }
});
