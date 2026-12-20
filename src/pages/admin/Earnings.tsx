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

type Row = Record<string, string>;
interface PriceForm {
  tiers: Row[]; top: string; extra: string; trial: string; single: Row[]; singleTop: string; famFree: string; famFee: string; bulk: string; store: Row[]; company: Row[]; upi: string; payee: string;
}
const str = (v: unknown) => (v == null ? "" : String(v));
const toForm = (p?: PlatformPricing): PriceForm => ({
  tiers: (p?.sup_tiers ?? []).map((t) => ({ max: str(t.max), fee: str(t.fee) })),
  top: str(p?.sup_top_fee), extra: str(p?.sup_extra_per_customer), trial: str(p?.trial_days ?? 50), 
  single: (p?.home_single_tiers ?? []).map((t) => ({ max: str(t.max), fee: str(t.fee) })), singleTop: str(p?.home_single_top_fee),
  famFree: str(p?.home_family_free_cans), famFee: str(p?.home_family_fee), bulk: str(p?.bulk_order_fee),
  store: (p?.store_slabs ?? []).map((s) => ({ upto: str(s.upto), rate: str(s.rate) })),
  company: (p?.company_slabs ?? []).map((s) => ({ upto: str(s.upto), rate: str(s.rate) })),
  upi: p?.owner_upi_id ?? "", payee: p?.owner_payee_name ?? "",
});
const toSlabs = (rows: Row[]) => rows.map((r, i) => ({ upto: i === rows.length - 1 || r.upto === "" ? null : Number(r.upto), rate: Number(r.rate) }));

/** Editable list of rows (supplier plans or can slabs). */
function RowsEditor({ id, rows, cols, onChange, lastOpen }: {
  id: string; rows: Row[]; cols: [string, string][]; onChange: (rows: Row[]) => void; lastOpen?: boolean;
}) {
  const set = (i: number, k: string, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex items-end gap-2">
          {cols.map(([k, label]) => {
            const open = lastOpen && k === "upto" && i === rows.length - 1;
            return (
              <Field key={k} label={`${label}${cols[0][0] === k ? ` (${i + 1})` : ""}`} htmlFor={`${id}-${k}-${i}`}>
                <Input id={`${id}-${k}-${i}`} type="number" min={0} step="0.01" disabled={open} placeholder={open ? "no limit" : undefined}
                  value={open ? "" : r[k]} onChange={(e) => set(i, k, e.target.value)} />
              </Field>
            );
          })}
          <Button type="button" size="sm" variant="ghost" aria-label="Remove" disabled={rows.length <= 1} onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={() => onChange(lastOpen ? [...rows.slice(0, -1), { upto: "", rate: "" }, rows[rows.length - 1]] : [...rows, Object.fromEntries(cols.map(([k]) => [k, ""]))])}>+ Add</Button>
    </div>
  );
}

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
  const [f, setF] = React.useState<PriceForm>(toForm());
  const [enabled, setEnabled] = React.useState(true);
  React.useEffect(() => { if (q.data) { setF(toForm(q.data)); setEnabled(q.data.fees_enabled); } }, [q.data]);
  const save = useAction(async () => {
    await rpc("admin_set_trial_days", { p_days: Number(f.trial) });
    return rpc("admin_update_pricing", {
    p: {
      sup_tiers: f.tiers.map((t) => ({ max: Number(t.max), fee: Number(t.fee) })),
      sup_top_fee: Number(f.top), sup_extra_per_customer: Number(f.extra), 
      home_single_tiers: f.single.map((t) => ({ max: Number(t.max), fee: Number(t.fee) })), home_single_top_fee: Number(f.singleTop),
      home_family_free_cans: Number(f.famFree), home_family_fee: Number(f.famFee), bulk_order_fee: Number(f.bulk),
      store_slabs: toSlabs(f.store), company_slabs: toSlabs(f.company),
      fees_enabled: enabled, owner_upi_id: f.upi, owner_payee_name: f.payee,
    },
  });
  }, { success: "Prices saved", onSuccess: () => qc.invalidateQueries({ queryKey: ["platform-pricing"] }) });
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const head = (t: string, d?: string) => (
    <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t}</p>{d && <p className="text-xs text-muted-foreground">{d}</p>}</div>
  );
  return (
    <EditableSection title="Prices" description="Changes apply to bills created from now on. Everyone gets a free trial when they join (set below)."
      onSave={() => save.mutateAsync(undefined)} onCancel={() => { setF(toForm(q.data)); setEnabled(q.data!.fees_enabled); }} saving={save.isPending}>
      <div className="flex items-center justify-between rounded-xl bg-secondary p-3">
        <div><p className="text-sm font-semibold">Charge service fees</p><p className="text-xs text-muted-foreground">Switch off to stop all new fees.</p></div>
        <Switch id="fees-on" label="Charge service fees" checked={enabled} onChange={setEnabled} />
      </div>
      <Field label="Free trial for new suppliers and customers (days)" htmlFor="pr-trial" hint="No Waterdrop fees during the trial">
        <Input id="pr-trial" type="number" min={0} max={365} value={f.trial} onChange={(e) => setF({ ...f, trial: e.target.value })} />
      </Field>
      <div className="space-y-2">
        {head("Supplier plans", "By number of active customers. Fee 0 = free.")}
        <RowsEditor id="tier" rows={f.tiers} cols={[["max", "Up to customers"], ["fee", "Fee ₹/month"]]} onChange={(tiers) => setF({ ...f, tiers })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Top plan (above the last limit): fee ₹/month" htmlFor="pr-top"><Input id="pr-top" type="number" min={0} step="1" value={f.top} onChange={(e) => setF({ ...f, top: e.target.value })} /></Field>
          <Field label="Top plan: extra ₹ per customer (0 = none)" htmlFor="pr-extra"><Input id="pr-extra" type="number" min={0} step="0.01" value={f.extra} onChange={(e) => setF({ ...f, extra: e.target.value })} /></Field>
        </div>
      </div>
      <div className="space-y-2">
        {head("Home: Single plan", "Living alone or bachelors. Flat fee by cans a month. Fee 0 = free.")}
        <RowsEditor id="single" rows={f.single} cols={[["max", "Up to cans"], ["fee", "Fee ₹/month"]]} onChange={(single) => setF({ ...f, single })} />
        <Field label="Above the last limit: fee ₹/month" htmlFor="pr-st"><Input id="pr-st" type="number" min={0} step="1" value={f.singleTop} onChange={(e) => setF({ ...f, singleTop: e.target.value })} /></Field>
        {head("Home: Family plan", "Everyone else at home.")}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Free cans a month" htmlFor="pr-ff"><Input id="pr-ff" type="number" min={0} value={f.famFree} onChange={(e) => setF({ ...f, famFree: e.target.value })} /></Field>
          <Field label="Above that: fee ₹/month" htmlFor="pr-fe"><Input id="pr-fe" type="number" min={0} step="1" value={f.famFee} onChange={(e) => setF({ ...f, famFee: e.target.value })} /></Field>
          <Field label="Bulk order month: extra ₹" htmlFor="pr-bk"><Input id="pr-bk" type="number" min={0} step="1" value={f.bulk} onChange={(e) => setF({ ...f, bulk: e.target.value })} /></Field>
        </div>
      </div>
      <div className="space-y-2">
        {head("Shop slabs", "Each rate applies only to the cans inside its slab.")}
        <RowsEditor id="store" rows={f.store} lastOpen cols={[["upto", "Up to cans"], ["rate", "₹ per can"]]} onChange={(store) => setF({ ...f, store })} />
      </div>
      <div className="space-y-2">
        {head("Company slabs")}
        <RowsEditor id="company" rows={f.company} lastOpen cols={[["upto", "Up to cans"], ["rate", "₹ per can"]]} onChange={(company) => setF({ ...f, company })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Your UPI ID (suppliers pay you here)" htmlFor="pr-upi"><Input id="pr-upi" placeholder="yourname@okaxis" value={f.upi} onChange={(e) => setF({ ...f, upi: e.target.value })} /></Field>
        <Field label="Payee name" htmlFor="pr-name"><Input id="pr-name" placeholder="Waterdrop" value={f.payee} onChange={(e) => setF({ ...f, payee: e.target.value })} /></Field>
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
        {line(row.plan ? `Plan ${row.plan} (${row.customers ?? 0} customers)` : "Plan", formatMoney(row.subscription_fee))}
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
        <SettingsSheet icon={Tag} label="Prices & your UPI" description="Changes apply to bills created from now on. Everyone gets a free trial when they join."><PricingCard /></SettingsSheet>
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
