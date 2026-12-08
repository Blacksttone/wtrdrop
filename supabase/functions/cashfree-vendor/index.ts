// A supplier owner adds their bank account (or UPI) so customer payments are split straight to them.
// Bank details go to Cashfree only; Waterdrop stores just the vendor id and its status.
//   POST /cashfree-vendor/create  (signed in, supplier owner) { name, email, phone, pan, account_type, bank?|upi? }
//   POST /cashfree-vendor/status  (signed in, supplier owner) -> refreshes the status from Cashfree
import { cashfreeConfig, createVendor, getVendor } from "../_shared/cashfree.ts";
import { corsHeaders, json } from "../_shared/cors.ts";
import { adminClient, userClient } from "../_shared/supabase.ts";

const clean = (v: unknown, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const action = new URL(req.url).pathname.split("/").pop();
  const cf = cashfreeConfig((k) => Deno.env.get(k));
  if (!cf) return json({ error: "Online payments are not set up yet." }, 503);
  const auth = req.headers.get("Authorization");
  if (!auth) return json({ error: "unauthorized" }, 401);
  const user = userClient(auth);
  const { data: u } = await user.auth.getUser();
  if (!u?.user) return json({ error: "unauthorized" }, 401);
  const db = adminClient();
  const { data: s } = await db.from("suppliers").select("id, business_code, business_name, cashfree_vendor_id").eq("owner_id", u.user.id).maybeSingle();
  if (!s) return json({ error: "Only the business owner can set up payments" }, 403);
  try {
    if (action === "status") {
      if (!s.cashfree_vendor_id) return json({ status: null });
      const v = await getVendor(cf, s.cashfree_vendor_id);
      await db.from("suppliers").update({ cashfree_vendor_status: v.status ?? null, cashfree_vendor_updated_at: new Date().toISOString() }).eq("id", s.id);
      return json({ status: v.status ?? null });
    }
    if (action === "create") {
      const b = await req.json().catch(() => ({}));
      const pan = clean(b.pan, 10).toUpperCase();
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) return json({ error: "Enter a valid PAN" }, 400);
      const holder = clean(b.account_holder, 100);
      const bank = b.account_number ? { account_number: clean(b.account_number, 20).replace(/\s/g, ""), account_holder: holder, ifsc: clean(b.ifsc, 11).toUpperCase() } : undefined;
      const upi = !bank && b.vpa ? { vpa: clean(b.vpa, 60), account_holder: holder } : undefined;
      if (!holder || (!bank && !upi)) return json({ error: "Enter bank account or UPI details" }, 400);
      if (bank && (!/^[0-9]{6,20}$/.test(bank.account_number) || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bank.ifsc))) return json({ error: "Check the account number and IFSC" }, 400);
      const vendorId = s.cashfree_vendor_id ?? `WD${s.business_code}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
      const v = await createVendor(cf, {
        vendorId, name: clean(b.name, 100) || s.business_name, email: clean(b.email, 120), phone: clean(b.phone, 15),
        bank, upi, pan, accountType: ["Individual", "Proprietorship", "Partnership", "Private Limited"].includes(b.account_type) ? b.account_type : "Proprietorship",
      });
      await db.from("suppliers").update({ cashfree_vendor_id: v.vendor_id ?? vendorId, cashfree_vendor_status: v.status ?? "IN_REVIEW", cashfree_vendor_updated_at: new Date().toISOString() }).eq("id", s.id);
      return json({ vendor_id: v.vendor_id ?? vendorId, status: v.status ?? "IN_REVIEW" });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 502);
  }
});
