import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertTriangle, BarChart3, QrCode, BadgeCheck, BellOff, Building2, ChevronRight, ExternalLink, FileText, IndianRupee, Moon, Users } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Avatar } from "@/components/ui/avatar";
import { SettingsButton, SettingsGroup, SettingsLink, SettingsSheet, SheetForm } from "@/components/ui/settings-list";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/water/StatusBadge";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import Reports from "../supplier/Reports";
import { SupplierQr } from "./SupplierQr";
import { MonthBars } from "@/components/ui/month-bars";
import { usePublicInfo, type BusinessInfo } from "@/lib/business";
import { POLICY_LINKS } from "../public/Policies";
import { PricingCard } from "./Earnings";
import { homePlanLines, slabLines, supplierPlanLines } from "@/lib/plans";
import type { PlatformPricing } from "@/types/db";

interface Stats { suppliers: number; active_suppliers: number; suspended_suppliers: number; customers: number; users: number; orders_30d: number; cans_delivered_30d: number; billed_30d: number; collected_30d: number; failed_jobs_7d: number; failed_notifications_7d: number }
interface SupplierRow { id: string; business_name: string; business_code: string; owner_name: string; phone: string; email: string | null; status: "active" | "suspended"; plan_name: string | null; customers: number; created_at: string; verified_at: string | null }
interface SupplierDetailsRow {
  address: string | null; delivery_area: string | null; email: string | null; owner_email: string | null; phone: string | null;
  billing_info: { gstin?: string; upi_id?: string; bank_name?: string; account_number?: string; ifsc?: string; payment_note?: string };
  can_price: number | null; billing_day: number | null; invoice_prefix: string | null;
}

/** Admin: the supplier's address and payment / bank details. The account number stays hidden until tapped. */
function SupplierDetails({ supplierId }: { supplierId: string }) {
  const q = useQuery({ queryKey: ["admin-supplier-details", supplierId], queryFn: () => rpc<SupplierDetailsRow | null>("admin_supplier_details", { p_supplier_id: supplierId }) });
  const [showAcc, setShowAcc] = React.useState(false);
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  if (!d) return null;
  const b = d.billing_info ?? {};
  const acc = b.account_number?.trim();
  const row = (label: string, value: React.ReactNode) => (
    <p><span className="block text-xs text-muted-foreground">{label}</span>{value || <span className="text-muted-foreground">Not added</span>}</p>
  );
  return (
    <div className="space-y-3" data-testid="supplier-details">
      <div className="space-y-2 rounded-lg border p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Business</p>
        {row("Address", d.address)}
        <div className="grid grid-cols-2 gap-2">
          {row("Delivery area", d.delivery_area)}
          {row("Email", d.email || d.owner_email)}
          {row("Can price", d.can_price != null ? formatMoney(d.can_price) : null)}
          {row("Bill short name", d.invoice_prefix)}
        </div>
      </div>
      <div className="space-y-2 rounded-lg border p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Payment & bank</p>
        <div className="grid grid-cols-2 gap-2">
          {row("UPI ID", b.upi_id && <span className="break-all">{b.upi_id}</span>)}
          {row("GSTIN", b.gstin && <span className="font-mono">{b.gstin}</span>)}
          {row("Bank", b.bank_name)}
          {row("IFSC", b.ifsc && <span className="font-mono">{b.ifsc}</span>)}
        </div>
        {row("Account number", acc && (
          <button type="button" className="font-mono" onClick={() => setShowAcc(!showAcc)} aria-label={showAcc ? "Hide account number" : "Show account number"}>
            {showAcc ? acc : `•••• ${acc.slice(-4)}`} <span className="ml-1 font-sans text-xs text-primary">{showAcc ? "Hide" : "Show"}</span>
          </button>
        ))}
        {b.payment_note && row("Payment note", b.payment_note)}
      </div>
    </div>
  );
}

interface Plan { id: string; name: string; price_monthly: number; max_customers: number | null; features: string[]; is_active: boolean }

interface Growth {
  months: { month: string; new_suppliers: number; new_customers: number; active_suppliers: number; cans: number; income: number; income_paid: number }[];
  totals: { suppliers: number; verified: number; customers: number; unpaid_income: number };
  churn: { supplier_id: string; business_name: string; phone: string | null; last_delivery: string }[];
  overdue: { invoice_id: string; invoice_number: string; business_name: string; phone: string | null; month: string; total: number; days: number }[];
}

/** Small coloured status word used at the end of list rows. */
function Pill({ tone, children }: { tone: "ok" | "bad" | "warn" | "muted"; children: React.ReactNode }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium",
    tone === "ok" ? "bg-emerald-50 text-emerald-700" : tone === "bad" ? "bg-red-50 text-red-700" : tone === "warn" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600")}>{children}</span>;
}

function GrowthCharts({ g }: { g: Growth }) {
  const [more, setMore] = React.useState(false);
  const m = g.months;
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>Last 12 months</CardTitle>
        <Button size="sm" variant="ghost" onClick={() => setMore(!more)}>{more ? "Less" : "More"}</Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-6 md:grid-cols-2">
          <MonthBars title="Waterdrop income" rows={m.map((r) => ({ month: r.month, value: Number(r.income) }))} format={(n) => formatMoney(n)} />
          <MonthBars title="Cans delivered" rows={m.map((r) => ({ month: r.month, value: r.cans }))} />
          {more && <MonthBars title="New customers" rows={m.map((r) => ({ month: r.month, value: r.new_customers }))} />}
          {more && <MonthBars title="Active suppliers" rows={m.map((r) => ({ month: r.month, value: r.active_suppliers }))} />}
        </div>
        {more && (
          <Table>
            <THead><TR><TH>Month</TH><TH className="text-right">Income</TH><TH className="text-right">Paid</TH><TH className="text-right">Cans</TH><TH className="text-right">New customers</TH><TH className="text-right">New suppliers</TH></TR></THead>
            <TBody>
              {[...m].reverse().map((r) => (
                <TR key={r.month}><TD>{formatDate(r.month, "MMM yyyy")}</TD><TD className="text-right">{formatMoney(r.income)}</TD><TD className="text-right">{formatMoney(r.income_paid)}</TD>
                  <TD className="text-right">{r.cans}</TD><TD className="text-right">{r.new_customers}</TD><TD className="text-right">{r.new_suppliers}</TD></TR>
              ))}
            </TBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export function AdminDashboard() {
  const stats = useQuery({ queryKey: ["admin-stats"], queryFn: () => rpc<Stats>("admin_platform_stats") });
  const growth = useQuery({ queryKey: ["admin-growth"], queryFn: () => rpc<Growth>("admin_growth") });
  if (stats.isLoading || growth.isLoading) return <LoadingState rows={4} />;
  const s = stats.data, g = growth.data;
  if (stats.error || growth.error || !s || !g) return <ErrorState error={stats.error ?? growth.error} onRetry={() => { stats.refetch(); growth.refetch(); }} />;
  const thisMonth = g.months.at(-1);
  const attention = s.failed_jobs_7d + s.failed_notifications_7d + g.overdue.length + g.churn.length;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Overview" />
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Suppliers" value={g.totals.suppliers} hint={`${g.totals.verified} verified`} icon={Building2} />
        <StatCard label="Customers" value={g.totals.customers} icon={Users} />
        <StatCard label="Income this month" value={formatMoney(thisMonth?.income ?? 0)} hint={`${formatMoney(thisMonth?.income_paid ?? 0)} paid`} icon={IndianRupee} tone="ok" />
        <StatCard label="Unpaid" value={formatMoney(g.totals.unpaid_income)} icon={AlertTriangle} tone={g.overdue.length ? "low" : "default"} />
      </div>

      <SettingsGroup title={attention ? "Needs attention" : undefined}>
        {!attention && <p className="p-4 text-sm text-emerald-700">All good. Nothing needs your attention.</p>}
        {g.overdue.length > 0 && (
          <SettingsSheet icon={FileText} tone="warn" label="Overdue Waterdrop bills" value={g.overdue.length}>
            <ul className="divide-y text-sm">
              {g.overdue.map((o) => (
                <li key={o.invoice_id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1"><p className="font-semibold">{o.business_name}</p><p className="text-xs text-muted-foreground">{formatDate(o.month, "MMM yyyy")} · {o.days} days late{o.phone ? ` · ${o.phone}` : ""}</p></div>
                  <b>{formatMoney(o.total)}</b>
                </li>
              ))}
            </ul>
          </SettingsSheet>
        )}
        {g.churn.length > 0 && (
          <SettingsSheet icon={Moon} tone="warn" label="Suppliers gone quiet (30+ days)" value={g.churn.length}>
            <ul className="divide-y text-sm">
              {g.churn.map((c) => <li key={c.supplier_id} className="py-2"><p className="font-semibold">{c.business_name}</p><p className="text-xs text-muted-foreground">Last delivery {formatDate(c.last_delivery)}{c.phone ? ` · ${c.phone}` : ""}</p></li>)}
            </ul>
          </SettingsSheet>
        )}
        {s.failed_jobs_7d > 0 && <SettingsLink to="/admin/activity" icon={Activity} tone="danger" label="Failed jobs (7 days)" value={s.failed_jobs_7d} />}
        {s.failed_notifications_7d > 0 && <SettingsLink to="/admin/activity" icon={BellOff} tone="warn" label="Failed notifications (7 days)" value={s.failed_notifications_7d} />}
      </SettingsGroup>

      <SettingsGroup title="Last 30 days">
        <div className="grid grid-cols-2 gap-px bg-border text-sm sm:grid-cols-4">
          {([["Orders", s.orders_30d], ["Cans delivered", s.cans_delivered_30d], ["Billed", formatMoney(s.billed_30d)], ["Collected", formatMoney(s.collected_30d)]] as const).map(([k, v]) => (
            <div key={k} className="bg-card p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="text-lg font-bold tabular-nums">{v}</p></div>
          ))}
        </div>
      </SettingsGroup>

      <GrowthCharts g={g} />
    </div>
  );
}

export function AdminSuppliers() {
  const list = useQuery({ queryKey: ["admin-suppliers"], queryFn: () => rpc<SupplierRow[]>("admin_list_suppliers") });
  const plans = useQuery({ queryKey: ["plans"], queryFn: async () => (await supabase.from("subscription_plans").select("*").order("price_monthly")).data as Plan[] });
  const [q, setQ] = React.useState("");
  const [target, setTarget] = React.useState<SupplierRow | null>(null);
  const [reason, setReason] = React.useState("");
  const [reportFor, setReportFor] = React.useState<string | null>(null);
  const [qrFor, setQrFor] = React.useState<SupplierRow | null>(null);
  const toggle = useAction(() => rpc("admin_set_supplier_status", { p_supplier_id: target!.id, p_status: target!.status === "active" ? "suspended" : "active", p_reason: reason }), {
    success: "Supplier status updated", invalidate: [["admin-suppliers"], ["admin-stats"]], onSuccess: () => { setTarget(null); setReason(""); },
  });
  const setPlan = useAction((v: { id: string; plan: string }) => rpc("admin_set_supplier_plan", { p_supplier_id: v.id, p_plan_id: v.plan || null }), {
    success: "Plan updated", invalidate: [["admin-suppliers"]],
  });
  const verify = useAction((v: { id: string; on: boolean }) => rpc("admin_set_supplier_verified", { p_supplier_id: v.id, p_verified: v.on, p_note: "Confirmed by phone" }), {
    success: "Updated", invalidate: [["admin-suppliers"], ["admin-growth"]],
  });
  if (qrFor) return <div><Button variant="outline" className="mb-4" onClick={() => setQrFor(null)}>← Back to suppliers</Button><SupplierQr supplier={qrFor} /></div>;
  if (reportFor) return <div><Button variant="outline" className="mb-4" onClick={() => setReportFor(null)}>← Back to suppliers</Button><Reports supplierId={reportFor} /></div>;
  const rows = (list.data ?? []).filter((s) => !q || `${s.business_name} ${s.owner_name} ${s.phone} ${s.business_code}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Suppliers" description={list.data ? `${list.data.length} total` : undefined} />
      <Input aria-label="Search suppliers" placeholder="Search name, phone or code" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.isLoading ? <LoadingState /> : list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !rows.length ? <EmptyState title="No suppliers found" /> : (
        <SettingsGroup>
          {rows.map((s) => (
            <SettingsSheet key={s.id} title={s.business_name}
              leading={<Avatar name={s.business_name} className="h-10 w-10 text-sm" />}
              label={<>{s.business_name}{s.verified_at && <BadgeCheck className="ml-1 inline h-4 w-4 text-primary" aria-label="Verified" />}</>}
              sub={`${s.owner_name} · ${s.customers} customers`}
              value={s.status === "active" ? undefined : <Pill tone="bad">suspended</Pill>}>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-2">
                  <p><span className="block text-xs text-muted-foreground">Owner</span>{s.owner_name}</p>
                  <p><span className="block text-xs text-muted-foreground">Phone</span>{s.phone}</p>
                  <p><span className="block text-xs text-muted-foreground">Code</span><span className="font-mono">{s.business_code}</span></p>
                  <p><span className="block text-xs text-muted-foreground">Joined</span>{formatDate(s.created_at)}</p>
                  <p><span className="block text-xs text-muted-foreground">Customers</span>{s.customers}</p>
                  <p><span className="block text-xs text-muted-foreground">Status</span><StatusBadge status={s.status} /></p>
                </div>
                <SupplierDetails supplierId={s.id} />
                <Field label="Plan" htmlFor={`plan-${s.id}`}>
                  <Select id={`plan-${s.id}`} value={plans.data?.find((p) => p.name === s.plan_name)?.id ?? ""} onChange={(e) => setPlan.mutate({ id: s.id, plan: e.target.value })}>
                    <option value="">No plan</option>
                    {plans.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" loading={verify.isPending && verify.variables?.id === s.id}
                    onClick={() => (s.verified_at ? window.confirm(`Remove the Verified badge from ${s.business_name}?`) : window.confirm(`Did you call ${s.owner_name} (${s.phone}) and confirm the business? Mark ${s.business_name} as verified?`)) && verify.mutate({ id: s.id, on: !s.verified_at })}>
                    <BadgeCheck /> {s.verified_at ? "Unverify" : "Verify"}
                  </Button>
                  <Button variant="outline" onClick={() => setReportFor(s.id)}><BarChart3 /> Reports</Button>
                </div>
                <Button className="w-full" onClick={() => setQrFor(s)} data-testid="supplier-qr"><QrCode /> Customers & QR stickers</Button>
                <Button className="w-full" variant={s.status === "active" ? "destructive" : "success"} onClick={() => setTarget(s)}>{s.status === "active" ? "Suspend supplier" : "Activate supplier"}</Button>
              </div>
            </SettingsSheet>
          ))}
        </SettingsGroup>
      )}
      {target && (
        <Dialog open onOpenChange={(o) => !o && setTarget(null)}>
          <DialogContent title={`${target.status === "active" ? "Suspend" : "Activate"} ${target.business_name}?`} description={target.status === "active" ? "Suspended suppliers can view data but cannot record deliveries, bill or accept orders." : "The supplier regains full access."}>
            <Field label="Reason (sent to supplier, audited)" htmlFor="rs"><Textarea id="rs" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <Button className="mt-4 w-full" variant={target.status === "active" ? "destructive" : "success"} disabled={reason.trim().length < 3} loading={toggle.isPending} onClick={() => toggle.mutate(undefined)}>Confirm</Button>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

interface AdminCustomerRow { id: string; customer_name: string; phone: string | null; supplier_name: string; has_app: boolean; user_id: string | null; user_disabled: boolean; status: string; current_stock: number; balance: number; created_at: string; account_name: string | null; account_type: string | null; branch_name: string | null }

export function AdminCustomers() {
  const [q, setQ] = React.useState("");
  const [search, setSearch] = React.useState("");
  const list = useQuery({ queryKey: ["admin-customers", search], queryFn: () => rpc<AdminCustomerRow[]>("admin_list_customers", { p_search: search || null }) });
  const toggle = useAction((r: AdminCustomerRow) => rpc("admin_set_user_disabled", { p_user_id: r.user_id, p_disabled: !r.user_disabled, p_reason: "Admin action" }), {
    success: "Account updated", invalidate: [["admin-customers"]],
  });
  const suppliers = useQuery({ queryKey: ["admin-suppliers"], queryFn: () => rpc<SupplierRow[]>("admin_list_suppliers") });
  const [open, setOpen] = React.useState<SupplierRow | null>(null);
  if (open) return <div><Button variant="outline" className="mb-4" onClick={() => setOpen(null)}>← All suppliers</Button><SupplierQr supplier={open} /></div>;
  const sups = (suppliers.data ?? []).filter((x) => !q || search || `${x.business_name} ${x.owner_name} ${x.phone} ${x.business_code}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Customers" description="Pick a supplier to see their customers and QR stickers, or search a customer." />
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
        <Input aria-label="Search" placeholder="Supplier, customer name or phone" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setSearch(""); }} /><Button type="submit" variant="secondary">Search customers</Button>
      </form>
      {!search && (suppliers.isLoading ? <LoadingState /> : suppliers.error ? <ErrorState error={suppliers.error} onRetry={suppliers.refetch} /> : !sups.length ? <EmptyState title="No suppliers found" /> : (
        <div className="grid gap-3 sm:grid-cols-2" data-testid="supplier-cards">
          {sups.map((x) => (
            <button key={x.id} type="button" onClick={() => setOpen(x)} className="flex items-center gap-3 rounded-2xl border bg-card p-4 text-left shadow-sm transition hover:border-primary hover:shadow-md">
              <Avatar name={x.business_name} className="h-12 w-12 text-base" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{x.business_name}{x.verified_at && <BadgeCheck className="ml-1 inline h-4 w-4 text-primary" aria-label="Verified" />}</span>
                <span className="block truncate text-xs text-muted-foreground">{x.owner_name} · {x.phone}</span>
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-primary"><Users className="h-3 w-3" />{x.customers} customers</span>
                {x.status !== "active" && <Pill tone="bad">suspended</Pill>}
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>
      ))}
      {!search ? null : list.isLoading ? <LoadingState /> : list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !list.data?.length ? <EmptyState title="No customers found" /> : (
        <SettingsGroup>
          {list.data.map((r) => (
            <SettingsSheet key={r.id} title={r.customer_name}
              leading={<Avatar name={r.customer_name} className="h-10 w-10 text-sm" />}
              label={r.customer_name} sub={`${r.supplier_name}${r.branch_name ? ` · ${r.branch_name}` : ""}`}
              value={!r.has_app ? <Pill tone="muted">no app</Pill> : r.user_disabled ? <Pill tone="bad">disabled</Pill> : undefined}>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-2">
                  <p><span className="block text-xs text-muted-foreground">Phone</span>{r.phone ?? "—"}</p>
                  <p><span className="block text-xs text-muted-foreground">Supplier</span>{r.supplier_name}</p>
                  <p><span className="block text-xs text-muted-foreground">Cans now</span>{r.current_stock}</p>
                  <p><span className="block text-xs text-muted-foreground">Balance</span>{formatMoney(r.balance)}</p>
                  {r.account_name && <p className="col-span-2"><span className="block text-xs text-muted-foreground">Account</span>{r.account_name} · {r.account_type}{r.branch_name ? ` · ${r.branch_name}` : ""}</p>}
                  <p><span className="block text-xs text-muted-foreground">Joined</span>{formatDate(r.created_at)}</p>
                </div>
                {r.user_id && <Button className="w-full" variant={r.user_disabled ? "success" : "destructive"} loading={toggle.isPending} onClick={() => toggle.mutate(r)}>{r.user_disabled ? "Enable login" : "Disable login"}</Button>}
              </div>
            </SettingsSheet>
          ))}
        </SettingsGroup>
      )}
    </div>
  );
}

export function AdminPlans() {
  const q = useQuery({ queryKey: ["platform-pricing"], queryFn: async () => {
    const { data, error } = await supabase.from("platform_pricing").select("*").single();
    if (error) throw error;
    return data as PlatformPricing;
  } });
  const p = q.data;
  const box = (title: string, who: string, lines: React.ReactNode[]) => (
    <Card key={title}>
      <CardHeader><CardTitle>{title}</CardTitle><p className="text-xs text-muted-foreground">{who}</p></CardHeader>
      <CardContent><ul className="space-y-1.5 text-sm">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul></CardContent>
    </Card>
  );
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title="Subscription plans" description="Suppliers pay by number of customers. The customer app fee is added to the customer's monthly water bill. New suppliers and customers get a free trial." />
      {q.isLoading ? <LoadingState /> : q.error || !p ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {box("Supplier", "By number of active customers (homes, shops, companies)",
              supplierPlanLines({ tiers: p.sup_tiers, top_fee: p.sup_top_fee, extra_per_customer: p.sup_extra_per_customer }).map((l) => <><b>Plan {l.plan}</b> · {l.who} · <b>{l.price}</b></>))}
            {(() => {
              const hp = homePlanLines({ single_tiers: p.home_single_tiers, single_top_fee: p.home_single_top_fee,
                family_free_cans: p.home_family_free_cans, family_fee: p.home_family_fee, bulk_order_fee: p.bulk_order_fee });
              return box("Home customer", "Added to the water bill, by cans a month", [
                <><b>Single</b> (alone / bachelors): {hp.single.map((l) => `${l.cans}: ${l.fee ? formatMoney(l.fee) : "free"}`).join(" · ")}</>,
                <><b>Family</b>: up to {hp.familyFree} cans free · above: <b>{formatMoney(hp.familyFee)}</b> a month</>,
                <><b>Bulk order</b>: <b>{formatMoney(hp.bulkFee)}</b> extra in that month</>,
              ]);
            })()}
            {box("Shop", "Slabs: each rate applies only to the cans in it", slabLines(p.store_slabs).map((l) => <>{l.range}: <b>{l.rate}</b></>))}
            {box("Company", "Slabs: each rate applies only to the cans in it", slabLines(p.company_slabs).map((l) => <>{l.range}: <b>{l.rate}</b></>))}
          </div>
          <Card><CardHeader><CardTitle>Edit prices</CardTitle></CardHeader><CardContent><PricingCard /></CardContent></Card>
        </>
      )}
    </div>
  );
}

export function AdminActivity() {
  const [all, setAll] = React.useState(false);
  const audit = useQuery({ queryKey: ["audit"], queryFn: async () => {
    const { data, error } = await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    return data as { id: number; action: string; entity_type: string; details: Record<string, unknown>; created_at: string }[];
  } });
  const jobs = useQuery({ queryKey: ["jobs"], queryFn: async () => {
    const { data, error } = await supabase.from("job_runs").select("*").order("started_at", { ascending: false }).limit(50);
    if (error) throw error;
    return data as { id: number; job_name: string; run_key: string; status: string; details: Record<string, unknown>; error: string | null; started_at: string }[];
  } });
  const shownJobs = (jobs.data ?? []).filter((j, i) => all || j.status !== "succeeded" || i < 8);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="System activity" />
      {jobs.isLoading ? <LoadingState rows={2} /> : (
        <SettingsGroup title="Scheduled jobs">
          {shownJobs.map((j) => (
            <SettingsSheet key={j.id} title={j.job_name} icon={Activity} tone={j.status === "failed" ? "danger" : "default"}
              label={j.job_name} sub={formatDateTime(j.started_at)}
              value={<Pill tone={j.status === "succeeded" ? "ok" : j.status === "failed" ? "bad" : "warn"}>{j.status}</Pill>}>
              <p className="text-xs text-muted-foreground">Run {j.run_key}</p>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-secondary p-3 text-xs">{j.error ?? JSON.stringify(j.details, null, 2)}</pre>
            </SettingsSheet>
          ))}
        </SettingsGroup>
      )}
      {audit.isLoading ? <LoadingState rows={3} /> : (
        <SettingsGroup title="Audit log">
          {(audit.data ?? []).slice(0, all ? 200 : 15).map((a) => (
            <SettingsSheet key={a.id} title={a.action} icon={FileText} label={a.action} sub={`${a.entity_type} · ${formatDateTime(a.created_at)}`}>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-secondary p-3 text-xs">{JSON.stringify(a.details, null, 2)}</pre>
            </SettingsSheet>
          ))}
        </SettingsGroup>
      )}
      {!all && <Button variant="outline" className="w-full" onClick={() => setAll(true)}>Show everything</Button>}
    </div>
  );
}

/** Business details shown on the public Privacy / Terms / Refund / Contact pages. */
export function AdminBusiness() {
  const info = usePublicInfo();
  const qc = useQueryClient();
  const [f, setF] = React.useState<BusinessInfo | null>(null);
  React.useEffect(() => { if (info.data && !f) setF(info.data.business ?? {}); }, [info.data, f]);
  const save = useAction(() => rpc("admin_update_business_info", { p: f }), {
    success: "Saved. The policy pages now show these details.", onSuccess: () => qc.invalidateQueries({ queryKey: ["public-business-info"] }),
  });
  if (info.isLoading || !f) return <LoadingState rows={3} />;
  const saved = info.data?.business ?? {};
  const set = (k: keyof BusinessInfo) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader title="Business & policies" description="Shown on the public policy pages (needed by Google Play and Cashfree)." />
      <SettingsGroup title="Your business">
        <SettingsSheet icon={Building2} label="Business details" value={saved.legal_name || "Not set"} onOpen={() => setF(saved)}>
          {(close) => (
            <SheetForm close={close} onSave={() => save.mutateAsync(undefined)} saving={save.isPending}>
              <Field label="Business / legal name" htmlFor="bn"><Input id="bn" maxLength={120} placeholder="e.g. Waterdrop (proprietor: your name)" value={f.legal_name ?? ""} onChange={set("legal_name")} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Support phone" htmlFor="bp"><Input id="bp" maxLength={20} value={f.phone ?? ""} onChange={set("phone")} /></Field>
                <Field label="City" htmlFor="bc"><Input id="bc" maxLength={60} placeholder="e.g. Chennai" value={f.city ?? ""} onChange={set("city")} /></Field>
              </div>
              <Field label="Support email" htmlFor="be"><Input id="be" type="email" maxLength={120} value={f.email ?? ""} onChange={set("email")} /></Field>
              <Field label="Grievance officer name" htmlFor="bg"><Input id="bg" maxLength={120} value={f.grievance_officer ?? ""} onChange={set("grievance_officer")} /></Field>
              <Field label="GSTIN (optional)" htmlFor="bgst"><Input id="bgst" maxLength={20} value={f.gstin ?? ""} onChange={set("gstin")} /></Field>
              <Field label="Full address with PIN code" htmlFor="ba"><Textarea id="ba" maxLength={400} value={f.address ?? ""} onChange={set("address")} /></Field>
            </SheetForm>
          )}
        </SettingsSheet>
      </SettingsGroup>
      <SettingsGroup title="Public pages">
        {[...POLICY_LINKS, ["/delete-account", "Delete account"] as const].map(([to, label]) => (
          <SettingsButton key={to} icon={ExternalLink} label={label} onClick={() => window.open(to, "_blank", "noopener")} />
        ))}
      </SettingsGroup>
    </div>
  );
}
