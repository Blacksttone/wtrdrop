import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Droplets, IndianRupee, Landmark, Package, QrCode, Store, Truck, Upload } from "lucide-react";
import * as React from "react";
import { useAuth, useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EditableSection } from "@/components/ui/editable-section";
import { Avatar } from "@/components/ui/avatar";
import { SettingsGroup, SettingsSheet } from "@/components/ui/settings-list";
import { LookRow } from "@/components/brand/LookPicker";
import { WaterQualityEditor } from "@/components/water/Quality";
import { ProductsAdvanceEditor } from "@/components/water/ProductsAdvance";
import { Field, Input, Switch, Textarea } from "@/components/ui/input";
import { ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { useSupplierSettings } from "@/lib/queries";
import { supabase } from "@/lib/supabase";
import type { SupplierInvite, SupplierSettings } from "@/types/db";
import { uploadLogo } from "../public/Onboarding";
import { InviteDialog } from "./Customers";
import { useSearchParams } from "react-router-dom";
import { ReceivePaymentsCard } from "@/components/water/ReceivePayments";
import { SPLIT_PAYMENTS } from "@/lib/upi";

function BusinessCard({ part }: { part: "profile" | "payment" }) {
  const supplier = useSupplier();
  const { session, refresh } = useAuth();
  const initial = () => ({
    business_name: supplier.business_name, owner_name: supplier.owner_name, phone: supplier.phone, email: supplier.email ?? "",
    address: supplier.address, delivery_area: supplier.delivery_area ?? "", ...supplier.billing_info,
    listed: supplier.listed === false ? "no" : "yes",
  } as Record<string, string>);
  const [f, setF] = React.useState(initial);
  const [logo, setLogo] = React.useState<File | null>(null);
  const save = useAction(async () => {
    const logo_url = logo && session ? await uploadLogo(logo, session.user.id) : supplier.logo_url;
    const billing_info = Object.fromEntries(["gstin", "upi_id", "bank_name", "account_number", "ifsc"].map((k) => [k, (f[k] ?? "").trim()]).filter(([, v]) => v));
    if (billing_info.upi_id && !/^[\w.-]{2,}@[a-zA-Z][\w.-]{1,}$/.test(billing_info.upi_id)) throw new Error("UPI ID looks wrong. Example: tamilwater@okbizaxis");
    if (billing_info.ifsc) billing_info.ifsc = billing_info.ifsc.toUpperCase();
    if (billing_info.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(billing_info.ifsc)) throw new Error("IFSC looks wrong: 11 characters like SBIN0001234 (not your PAN).");
    const { error } = await supabase.from("suppliers").update({
      business_name: f.business_name, owner_name: f.owner_name, phone: f.phone, email: f.email || null, address: f.address,
      delivery_area: f.delivery_area || null, billing_info, logo_url, listed: f.listed !== "no",
    }).eq("id", supplier.id);
    if (error) throw error;
  }, { success: "Business details saved", onSuccess: () => refresh() });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <EditableSection title={part === "profile" ? "Business profile" : "Payment details"}
      description={part === "profile" ? <>Supplier code <b className="tracking-widest text-primary">{supplier.business_code}</b></> : "Printed on your bills so customers can pay you."}
      onSave={() => save.mutateAsync(undefined)} onCancel={() => { setF(initial()); setLogo(null); }} saving={save.isPending}>
      {part === "profile" ? <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Business name" htmlFor="bn"><Input id="bn" value={f.business_name} onChange={set("business_name")} /></Field>
        <Field label="Owner name" htmlFor="on"><Input id="on" value={f.owner_name} onChange={set("owner_name")} /></Field>
        <Field label="Mobile" htmlFor="ph"><Input id="ph" value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Email" htmlFor="em"><Input id="em" value={f.email} onChange={set("email")} /></Field>
        <Field label="Address" htmlFor="ad" className="sm:col-span-2"><Textarea id="ad" value={f.address} onChange={set("address")} /></Field>
        <Field label="Delivery area" htmlFor="da" className="sm:col-span-2"><Input id="da" value={f.delivery_area} onChange={set("delivery_area")} /></Field>
        <div className="flex items-center justify-between gap-3 rounded-xl bg-secondary p-3 sm:col-span-2">
          <div>
            <p className="text-sm font-semibold">Show my business in customer search</p>
            <p className="text-xs text-muted-foreground">New customers can find you by name or area and send a request. You accept or decline each one.</p>
          </div>
          <Switch id="listed" label="Show my business in customer search" checked={f.listed !== "no"} onChange={(v) => setF({ ...f, listed: v ? "yes" : "no" })} />
        </div>
        <Field label="Logo" htmlFor="lg">
          <label htmlFor="lg" className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 text-sm hover:bg-secondary">
            {supplier.logo_url && !logo ? <img src={supplier.logo_url} alt="" className="h-6 w-6 rounded object-cover" /> : <Upload className="h-4 w-4" />} {logo?.name ?? "Change logo"}
          </label>
          <input id="lg" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} />
        </Field>
      </div> : <div className="grid gap-3 sm:grid-cols-2">
        <Field label="UPI ID" htmlFor="upi" hint="Use a business (merchant) UPI ID from Google Pay for Business, PhonePe Business or Paytm for Business (free). Personal UPI IDs are often blocked by GPay when customers pay from the app."><Input id="upi" autoCapitalize="none" placeholder="tamilwater@okbizaxis" value={f.upi_id ?? ""} onChange={set("upi_id")} /></Field>
        <Field label="GSTIN (printed on bills)" htmlFor="gst" hint="With a GSTIN and a tax rate, bills show as TAX INVOICE with CGST + SGST"><Input id="gst" maxLength={15} className="uppercase" value={f.gstin ?? ""} onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} /></Field>
        <Field label="Bank name" htmlFor="bk"><Input id="bk" value={f.bank_name ?? ""} onChange={set("bank_name")} /></Field>
        <Field label="Account number" htmlFor="ac"><Input id="ac" value={f.account_number ?? ""} onChange={set("account_number")} /></Field>
        <Field label="IFSC" htmlFor="ifsc"><Input id="ifsc" maxLength={11} className="uppercase" placeholder="SBIN0001234" value={f.ifsc ?? ""} onChange={set("ifsc")} /></Field>
      </div>}
    </EditableSection>
  );
}

function OperationsCard({ settings, part }: { settings: SupplierSettings; part: "billing" | "delivery" }) {
  const qc = useQueryClient();
  const [f, setF] = React.useState({ ...settings });
  const save = useAction(async () => {
    if (f.default_critical_threshold > f.default_low_stock_threshold) throw new Error("Critical threshold must be at or below the low threshold");
    const { error } = await supabase.from("supplier_settings").update({
      default_can_price: Number(f.default_can_price), delivery_lead_days: Number(f.delivery_lead_days), billing_day: Number(f.billing_day),
      billing_due_days: Number(f.billing_due_days), tax_rate: Number(f.tax_rate), tax_label: f.tax_label, invoice_prefix: f.invoice_prefix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6),
      bulk_order_threshold: Number(f.bulk_order_threshold), default_low_stock_threshold: Number(f.default_low_stock_threshold),
      default_critical_threshold: Number(f.default_critical_threshold), default_safety_stock: Number(f.default_safety_stock),
      notification_settings: f.notification_settings,
    }).eq("id", settings.id);
    if (error) throw error;
  }, { success: "Settings saved", onSuccess: () => qc.invalidateQueries() });
  const num = (k: keyof SupplierSettings) => ({ value: String(f[k] ?? ""), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  const notif = f.notification_settings ?? {};
  return (
    <EditableSection title={part === "billing" ? "Price & billing" : "Delivery & alerts"}
      description={part === "billing" ? "New prices apply to new deliveries only." : undefined}
      onSave={() => save.mutateAsync(undefined)} onCancel={() => setF({ ...settings })} saving={save.isPending}>
      {part === "billing" ? <div className="grid grid-cols-2 gap-3">
        <Field label="Price per can (₹)" htmlFor="p"><Input id="p" type="number" min={0} step="0.5" {...num("default_can_price")} /></Field>
        <Field label="Billing day (1–28)" htmlFor="bd" hint="Bills for the previous cycle are generated on this day"><Input id="bd" type="number" min={1} max={28} {...num("billing_day")} /></Field>
        <Field label="Payment due after (days)" htmlFor="dd"><Input id="dd" type="number" min={0} max={90} {...num("billing_due_days")} /></Field>
        <Field label="Bill short name" htmlFor="ip" hint={`Bills: ${(f.invoice_prefix || "TW").toUpperCase()}-001-26/27, from 001 every April`}><Input id="ip" maxLength={6} {...num("invoice_prefix")} /></Field>
        <Field label="Tax rate (%)" htmlFor="tr"><Input id="tr" type="number" min={0} max={50} step="0.01" {...num("tax_rate")} /></Field>
        <Field label="Tax label" htmlFor="tl"><Input id="tl" {...num("tax_label")} /></Field>
      </div> : <div className="grid grid-cols-2 gap-3">
        <Field label="Delivery lead time (days)" htmlFor="l"><Input id="l" type="number" min={0} max={30} {...num("delivery_lead_days")} /></Field>
        <Field label="Bulk order from (cans)" htmlFor="b"><Input id="b" type="number" min={2} {...num("bulk_order_threshold")} /></Field>
        <Field label="Default low-stock alert" htmlFor="lo"><Input id="lo" type="number" min={0} {...num("default_low_stock_threshold")} /></Field>
        <Field label="Default critical alert" htmlFor="cr"><Input id="cr" type="number" min={0} {...num("default_critical_threshold")} /></Field>
        <Field label="Default safety stock" htmlFor="ss"><Input id="ss" type="number" min={0} {...num("default_safety_stock")} /></Field>
        <div className="col-span-2 space-y-3">
          {([["notify_new_orders", "Notify me about new orders"], ["notify_shortages", "Notify me when customers report shortages"], ["notify_critical_customers", "Notify me when a customer is critically low"]] as const).map(([k, label]) => (
            <div key={k} className="flex items-center justify-between rounded-lg bg-muted/50 p-3">
              <span className="text-sm">{label}</span>
              <Switch id={k} label={label} checked={notif[k] !== false} onChange={(v) => setF({ ...f, notification_settings: { ...notif, [k]: v } })} />
            </div>
          ))}
        </div>
      </div>}
    </EditableSection>
  );
}

function InvitesCard() {
  const supplier = useSupplier();
  const [show, setShow] = React.useState(false);
  const invites = useQuery({ queryKey: ["invites", supplier.id], queryFn: async () => {
    const { data, error } = await supabase.from("supplier_invites").select("*").eq("supplier_id", supplier.id).order("created_at", { ascending: false });
    if (error) throw error;
    return data as SupplierInvite[];
  } });
  const revoke = useAction(async (id: string) => {
    const { error } = await supabase.from("supplier_invites").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
  }, { success: "Invite revoked", invalidate: [["invites"]] });
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle>Invitation links</CardTitle><Button size="sm" onClick={() => setShow(true)}><QrCode /> Show QR / create link</Button></CardHeader>
      <CardContent>
        {!invites.data?.length ? <p className="text-sm text-muted-foreground">No private links yet. Customers can always join with your supplier code.</p> : (
          <ul className="divide-y text-sm">
            {invites.data.map((i) => (
              <li key={i.id} className="flex items-center justify-between py-2">
                <span>…{i.token.slice(-6)} · used {i.uses}{i.max_uses ? `/${i.max_uses}` : ""} · {i.revoked_at ? "revoked" : i.expires_at ? `expires ${formatDate(i.expires_at)}` : "no expiry"}</span>
                {!i.revoked_at && <Button size="sm" variant="ghost" onClick={() => revoke.mutate(i.id)}>Revoke</Button>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {show && <InviteDialog onClose={() => { setShow(false); invites.refetch(); }} />}
    </Card>
  );
}

export default function SupplierSettingsPage() {
  const supplier = useSupplier();
  const { session } = useAuth();
  const isOwner = supplier.owner_id === session?.user.id;
  const [params] = useSearchParams();
  const s = useSupplierSettings(supplier.id);
  const st = s.data;
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader title="Business settings" />
      <div className="flex items-center gap-4 px-1">
        <Avatar name={supplier.business_name} src={supplier.logo_url} className="h-16 w-16 text-xl" />
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{supplier.business_name}</p>
          <p className="text-sm text-muted-foreground">Code <b className="tracking-widest text-primary">{supplier.business_code}</b> · {supplier.status}</p>
        </div>
      </div>
      <SettingsGroup title="App">
        <LookRow />
      </SettingsGroup>
      <SettingsGroup title="Business">
        <SettingsSheet icon={Store} label="Business profile" value={supplier.owner_name}><BusinessCard part="profile" /></SettingsSheet>
        <SettingsSheet icon={Landmark} label="Payment & GST details" title="Payment & GST details" defaultOpen={params.get("upi") === "1"} value={supplier.billing_info?.upi_id || "Not set"}><BusinessCard part="payment" /></SettingsSheet>
        {isOwner && SPLIT_PAYMENTS && (
          <SettingsSheet icon={CreditCard} label="Receive online payments" title="Receive online payments" defaultOpen={params.get("receive") === "1"}
            value={supplier.cashfree_vendor_status ?? "Off"}><ReceivePaymentsCard /></SettingsSheet>
        )}
        <SettingsSheet icon={QrCode} label="Invitation links"><InvitesCard /></SettingsSheet>
      </SettingsGroup>
      {s.isLoading ? <LoadingState rows={2} /> : s.error || !st ? <ErrorState error={s.error} onRetry={s.refetch} /> : (
        <>
          <SettingsGroup title="Prices & billing">
            <SettingsSheet icon={IndianRupee} label="Price & billing" value={`₹${st.default_can_price}/can`}><OperationsCard settings={st} part="billing" /></SettingsSheet>
            <SettingsSheet icon={Package} label="Bottle cases & join advance"><ProductsAdvanceEditor joinAdvance={Number(st.join_advance ?? 0)} /></SettingsSheet>
          </SettingsGroup>
          <SettingsGroup title="Delivery">
            <SettingsSheet icon={Truck} label="Delivery & alerts" value={`${st.delivery_lead_days} day lead`}><OperationsCard settings={st} part="delivery" /></SettingsSheet>
            <SettingsSheet icon={Droplets} label="Water quality"><WaterQualityEditor value={st.water_quality ?? {}} /></SettingsSheet>
          </SettingsGroup>
        </>
      )}
    </div>
  );
}
