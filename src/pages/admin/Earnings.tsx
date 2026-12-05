import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, IndianRupee, RefreshCw, Tag, Wallet } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { EditableSection } from "@/components/ui/editable-section";
import { Avatar } from "@/components/ui/avatar";
import { SettingsButton, SettingsGroup, SettingsSheet } from "@/components/ui/settings-list";
import { Field, Input, Switch } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/ui/states";
import { formatDate, formatMoney } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import type { PlatformInvoiceRow, PlatformPricing } from "@/types/db";

export const PRICE_GROUPS: { title: string; fields: [keyof PlatformPricing, string, string][] }[] = [
  { title: "Supplier plans", fields: [
    ["sup_t1_max", "Plan 1: up to (home customers)", "customers"],
    ["sup_t1_fee", "Plan 1 fee", "₹ a month"],
    ["sup_t2_max", "Plan 2: up to (home customers)", "customers"],
    ["sup_t2_fee", "Plan 2 fee", "₹ a month"],
    ["sup_t3_per_customer", "Plan 3: per home customer", "₹ × all home customers"],
    ["sup_store_fee", "Per store customer", "₹ a month"],
    ["sup_company_fee", "Per company customer", "₹ a month"],
  ] },
  { title: "Home customers", fields: [
    ["home_t1_free", "Free cans (supplier on plan 1)", "cans a month"],
    ["home_t1_fee", "Fee above that (plan 1)", "₹ a month"],
    ["home_t2_free", "Free cans (plan 2)", "cans a month"],
    ["home_t2_fee", "Fee above that (plan 2)", "₹ a month"],
    ["home_t3_free", "Free cans (plan 3)", "cans a month"],
    ["home_t3_fee", "Fee above that (plan 3)", "₹ a month"],
  ] },
  { title: "Stores & companies", fields: [
    ["store_base_cans", "Store: flat fee up to", "cans a month"],
    ["store_base_fee", "Store flat fee", "₹ a month"],
    ["store_per_can", "Store above that: per can", "₹ × all cans"],
    ["company_per_can", "Company: per can", "₹ × cans"],
  ] },
];
const PRICE_FIELDS = PRICE_GROUPS.flatMap((g) => g.fields);


export function PricingCard() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["platform-pricing"],
    queryFn: async () => {
      const { data, error } = await supabase.from("platform_pricing").select("*").single();
      if (error) throw error;
      return data as PlatformPricing;
    },
  });
  const toForm = (p?: PlatformPricing) => Object.fromEntries([
    ...PRICE_FIELDS.map(([k]) => [k, String(p?.[k] ?? "")]),
    ["owner_upi_id", p?.owner_upi_id ?? ""], ["owner_payee_name", p?.owner_payee_name ?? ""],
  ]) as Record<string, string>;
  const [f, setF] = React.useState<Record<string, string>>(toForm());
  const [enabled, setEnabled] = React.useState(true);
  React.useEffect(() => { if (q.data) { setF(toForm(q.data)); setEnabled(q.data.fees_enabled); } }, [q.data]);
  const save = useAction(() => rpc("admin_update_pricing", {
    p: { ...Object.fromEntries(PRICE_FIELDS.map(([k]) => [k, Number(f[k])])), fees_enabled: enabled,
         owner_upi_id: f.owner_upi_id, owner_payee_name: f.owner_payee_name },
  }), { success: "Prices saved", onSuccess: () => qc.invalidateQueries({ queryKey: ["platform-pricing"] }) });
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return (
    <EditableSection title="Prices" description="Changes apply to bills created from now on. The month someone joins is always free."
      onSave={() => save.mutateAsync(undefined)} onCancel={() => { setF(toForm(q.data)); setEnabled(q.data!.fees_enabled); }} saving={save.isPending}>
      <div className="flex items-center justify-between rounded-xl bg-secondary p-3">
        <div><p className="text-sm font-semibold">Charge service fees</p><p className="text-xs text-muted-foreground">Switch off to stop all new fees.</p></div>
        <Switch id="fees-on" label="Charge service fees" checked={enabled} onChange={setEnabled} />
      </div>
      {PRICE_GROUPS.map((g) => (
        <div key={g.title} className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {g.fields.map(([k, label, hint]) => (
              <Field key={k} label={label} htmlFor={`pr-${k}`} hint={hint}>
                <Input id={`pr-${k}`} type="number" min={0} step="1" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
              </Field>
            ))}
          </div>
        </div>
      ))}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Your UPI ID (suppliers pay you here)" htmlFor="pr-upi"><Input id="pr-upi" placeholder="yourname@okaxis" value={f.owner_upi_id} onChange={(e) => setF({ ...f, owner_upi_id: e.target.value })} /></Field>
        <Field label="Payee name" htmlFor="pr-name"><Input id="pr-name" placeholder="Waterdrop" value={f.owner_payee_name} onChange={(e) => setF({ ...f, owner_payee_name: e.target.value })} /></Field>
      </div>
    </EditableSection>
  );
}

function BillActions({ row }: { row: PlatformInvoiceRow }) {
  const [ref, setRef] = React.useState("");
  const mark = useAction((status: string) => rpc("admin_set_platform_invoice_status", { p_invoice_id: row.invoice_id, p_status: status, p_reference: ref || null }), {
    success: "Updated", invalidate: [["platform-earnings"]],
  });
  const line = (k: string, v: React.ReactNode) => <div className="flex justify-between py-1.5"><span className="text-muted-foreground">{k}</span><span>{v}</span></div>;
  return (
    <div className="space-y-4 text-sm">
      <div className="divide-y">
        {line(row.plan ? `Plan ${row.plan} (${row.home_customers ?? 0} home customers)` : "Plan", formatMoney(row.subscription_fee))}
        {line(`Stores (${row.stores ?? 0})`, formatMoney(row.store_fee ?? 0))}
        {line(`Companies (${row.companies ?? 0})`, formatMoney(row.company_fee ?? 0))}
        {line("Customer app fees collected", formatMoney(row.customer_fees))}
        <div className="flex justify-between py-2 text-base font-bold"><span>Total</span><span>{formatMoney(row.total)}</span></div>
      </div>
      {row.status === "unpaid" ? (
        <>
          <p className="text-xs text-muted-foreground">Due {formatDate(row.due_date)}</p>
          <Field label="Payment reference (UPI / bank)" htmlFor="pi-ref"><Input id="pi-ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. UPI ref 4123…" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" loading={mark.isPending} onClick={() => mark.mutate("waived")}>Waive</Button>
            <Button variant="success" loading={mark.isPending} onClick={() => mark.mutate("paid")}><CheckCircle2 /> Mark paid</Button>
          </div>
        </>
      ) : <p className="font-semibold">{row.status === "paid" ? "Paid ✓" : "Waived"}</p>}
    </div>
  );
}

export default function AdminEarnings() {
  const [month, setMonth] = React.useState("");
  const list = useQuery({
    queryKey: ["platform-earnings", month],
    queryFn: () => rpc<PlatformInvoiceRow[]>("admin_platform_earnings", { p_month: month ? `${month}-01` : null }),
  });
  const thisMonth = new Date().toISOString().slice(0, 7);
  const refresh = useAction(() => rpc<number>("admin_generate_platform_invoices", { p_month: `${month || thisMonth}-01` }), {
    success: (n) => `Bills refreshed for ${n} supplier${n === 1 ? "" : "s"} and their customers`, invalidate: [["platform-earnings"]],
  });
  const rows = list.data ?? [];
  const sum = (pred: (r: PlatformInvoiceRow) => boolean) => rows.filter(pred).reduce((t, r) => t + Number(r.total), 0);
  const unpaid = sum((r) => r.status === "unpaid");
  const fees = useQuery({
    queryKey: ["platform-earnings", "customer-fees", month],
    queryFn: () => rpc<{ bills: number; billed: number; paid: number; unpaid: number }>("admin_customer_fee_summary", { p_month: month ? `${month}-01` : null }),
  });
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Earnings" />
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Collected" value={formatMoney(sum((r) => r.status === "paid"))} icon={Wallet} tone="ok" />
        <StatCard label="Unpaid" value={formatMoney(unpaid)} hint="Supplier bills" icon={IndianRupee} tone={unpaid > 0 ? "low" : "default"} />
        <StatCard label="Customer fees paid" value={formatMoney(fees.data?.paid ?? 0)} hint={`${fees.data?.bills ?? 0} bills · ${formatMoney(fees.data?.billed ?? 0)} billed`} icon={Wallet} tone="ok" />
        <StatCard label="Customer fees unpaid" value={formatMoney(fees.data?.unpaid ?? 0)} icon={IndianRupee} tone={Number(fees.data?.unpaid ?? 0) > 0 ? "low" : "default"} />
      </div>
      <SettingsGroup>
        <SettingsSheet icon={Tag} label="Prices & your UPI" description="Changes apply to bills created from now on. The month someone joins is always free."><PricingCard /></SettingsSheet>
        <SettingsButton icon={RefreshCw} label={`Refresh ${month ? "" : "this month's "}bills now`} onClick={() => refresh.mutate(undefined)} />
      </SettingsGroup>
      <div className="flex items-end justify-between gap-3">
        <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Supplier bills</p>
        <Input aria-label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" />
      </div>
      {list.isLoading ? <LoadingState /> : list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !rows.length ? (
        <EmptyState icon={IndianRupee} title="No bills yet" description="Bills appear on the 1st of next month. Tap Refresh to create this month's bills now." />
      ) : (
        <SettingsGroup>
          {rows.map((r) => (
            <SettingsSheet key={r.invoice_id} title={`${r.business_name} · ${formatDate(r.month, "MMM yyyy")}`}
              leading={<Avatar name={r.business_name} className="h-10 w-10 text-sm" />}
              label={r.business_name} sub={`${formatDate(r.month, "MMM yyyy")} · ${formatMoney(r.total)}`}
              value={r.status === "paid" ? <span className="text-xs font-medium text-emerald-700">paid</span> : r.status === "waived" ? <span className="text-xs">waived</span> : <span className="text-xs font-medium text-red-700">unpaid</span>}>
              <BillActions row={r} />
            </SettingsSheet>
          ))}
        </SettingsGroup>
      )}
    </div>
  );
}
