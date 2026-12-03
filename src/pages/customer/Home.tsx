import { AlertTriangle, CalendarDays, ChevronRight, Droplets, FileText, PackageCheck, Truck } from "lucide-react";
import { PageTour } from "@/components/tour/PageTour";
import { TOURS } from "@/components/tour/tours";
import { Link } from "react-router-dom";
import { useAuth, useCustomer } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { LevelPill, StockGauge } from "@/components/water/StockGauge";
import { StatusBadge } from "@/components/water/StatusBadge";
import { formatDate, formatMoney } from "@/lib/format";
import { useCustomerSummary } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { QuickConsumption } from "./QuickConsumption";
import { StockCheckCard } from "./StockCheckCard";
import { BranchesOverview } from "./BranchesOverview";
import { AdvanceBanner, CustomerBillBanner } from "@/components/water/BillHold";
import { WaterQualityCard } from "@/components/water/Quality";
import { SupplierCard } from "@/components/water/SupplierContact";
import { updateWidget } from "@/lib/widget";
import * as React from "react";
import { useCansWithCustomer } from "@/components/water/CanControls";

export default function CustomerHome() {
  const customer = useCustomer();
  const { activeAccount, customers } = useAuth();
  const { data: s, isLoading, error, refetch } = useCustomerSummary(customer.id);
  const cans = useCansWithCustomer(customer.id);
  const pred = s?.prediction;
  React.useEffect(() => { if (pred) updateWidget(pred); }, [pred]);

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-72" /><Skeleton className="h-20" /><Skeleton className="h-32" /></div>;
  if (error || !s) return <ErrorState error={error} onRetry={refetch} />;
  const p = s.prediction;
  const outstanding = Math.max(Number(s.outstanding_balance), 0);
  const advancePending = Boolean(customer.advance_due && !customer.advance_paid_at && !customer.advance_waived);
  const multi = customers.filter((c) => c.status === "active").length > 1;
  const capacity = Math.max(p.current_stock, s.thresholds.low * 3, (p.avg_daily_consumption ?? 1) * 7, 10);

  return (
    <div className="space-y-4">
      <PageTour id="customer-home" steps={TOURS["customer-home"]} />
      {s.pending_confirmations > 0 && (
        <Link to="/app/deliveries" className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <PackageCheck className="h-6 w-6 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Confirm your delivery</p>
            <p className="text-sm">{s.pending_confirmations} deliver{s.pending_confirmations === 1 ? "y is" : "ies are"} waiting. Stock updates only after you confirm.</p>
          </div>
          <ChevronRight className="h-5 w-5" />
        </Link>
      )}

      {advancePending && <AdvanceBanner amount={Number(customer.advance_due)} />}
      <CustomerBillBanner onHold={Boolean(customer.payment_hold_at)} amount={outstanding}
        dueDate={s.latest_invoice?.due_date} status={s.latest_invoice?.status} />

      <BranchesOverview />

      {!multi && <StockCheckCard customer={customer} current={p.stock_confirmed ? p.current_stock : 0} />}

      {/* Several places: each one has its own water card above. */}
      {!multi && (<>
      {/* 1. How many cans do I have? */}
      <Card className="overflow-hidden" data-tour="stock">
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Water cans available</p>
            <LevelPill level={p.level} />
          </div>
          <div className="mt-2 grid items-center gap-4 sm:grid-cols-[auto_1fr]">
            <StockGauge stock={p.current_stock} level={p.level} capacity={capacity} />
            {/* 2. When will my water run out? */}
            <div className="space-y-3">
              {!p.stock_confirmed ? (
                <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-700">
                  Stock not confirmed yet. Confirm a delivery or set your current cans in <Link to="/app/settings" className="font-semibold text-primary underline">Settings</Link>.
                </p>
              ) : p.days_remaining == null ? (
                <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-700">Consumption data needed to calculate stock prediction.</p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Water lasts</p>
                    <p className="text-xl font-bold">{p.days_remaining} day{p.days_remaining === 1 ? "" : "s"}</p>
                  </div>
                  <div className="rounded-xl bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Runs out on</p>
                    <p className="text-xl font-bold">{formatDate(p.predicted_empty_date, "EEE, d MMM")}</p>
                  </div>
                  <div className="col-span-2 text-xs text-muted-foreground">
                    Average use {p.avg_daily_consumption} cans/day
                    {p.basis === "configured" ? " (your setting — log daily usage for better accuracy)" : p.basis === "weekly" ? " (from your weekly cans)" : ` (last ${p.days_with_data} days)`}.
                    {customer.weekly_required_cans ? <> Weekly need: <b className="text-foreground">{customer.weekly_required_cans} cans</b>.</> : <> <Link to="/app/settings" className="font-semibold text-primary underline">Set weekly cans</Link></>}
                  </div>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Do I need a refill? Only asked when 2 or fewer full cans are left. */}
      {customer.payment_hold_at || advancePending ? null : p.order_now ? (
        <div data-tour="refill" className={cn("rounded-2xl p-4", p.level === "critical" || p.current_stock === 0 ? "bg-red-50 ring-1 ring-red-200" : "bg-amber-50 ring-1 ring-amber-200")}>
          <div className="flex items-start gap-3">
            <AlertTriangle className={cn("mt-0.5 h-5 w-5 shrink-0", p.level === "critical" || p.current_stock === 0 ? "text-stock-critical" : "text-amber-600")} />
            <div className="text-sm">
              <p className="font-semibold">{p.current_stock === 0 ? "You're out of water." : `Only ${p.current_stock} can${p.current_stock === 1 ? "" : "s"} left.`} Time to refill.</p>
              <p className="mt-0.5 text-muted-foreground">Send a refill request and your supplier will bring water. Delivery takes about {p.delivery_lead_days} day{p.delivery_lead_days === 1 ? "" : "s"}.</p>
            </div>
          </div>
          <Button asChild size="xl" className="mt-4 w-full">
            <Link to="/app/order"><Truck /> Request refill</Link>
          </Button>
        </div>
      ) : (
        <div data-tour="refill" className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
          <div className="flex items-start gap-3">
            <Droplets className="mt-0.5 h-5 w-5 shrink-0 text-stock-ok" />
            <p className="text-sm font-semibold text-emerald-900">You have enough water for now. We'll remind you when {customer.low_stock_threshold} can{customer.low_stock_threshold === 1 ? " is" : "s are"} left.</p>
          </div>
          <Button asChild variant="outline" className="mt-3 w-full">
            <Link to="/app/order"><Truck /> Request water anyway</Link>
          </Button>
        </div>
      )}

      <div data-tour="used"><QuickConsumption customerId={customer.id} today={p.today} isStore={activeAccount?.account_type === "store"} /></div>
      </>)}

      {(cans.data ?? 0) > 0 && (
        <p className="rounded-xl border bg-card p-3 text-sm">
          <b>{cans.data}</b> of your supplier's cans are with you (full + empty). Keep the empty cans ready to give back at the next delivery.
        </p>
      )}
      <div data-tour="summary" className="grid gap-3 sm:grid-cols-2">
        <Link to="/app/orders" className="block">
          <Card className="h-full transition-shadow hover:shadow-md">
            <CardContent className="flex items-center gap-3 p-4">
              <Truck className="h-5 w-5 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Latest order</p>
                {s.latest_order ? (
                  <p className="font-semibold">{s.latest_order.quantity} cans <StatusBadge status={s.latest_order.status} /></p>
                ) : <p className="font-semibold">No orders yet</p>}
                {s.next_delivery_date && <p className="text-xs text-muted-foreground"><CalendarDays className="mr-1 inline h-3 w-3" />Next delivery {formatDate(s.next_delivery_date, "EEE, d MMM")}</p>}
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </CardContent>
          </Card>
        </Link>
        {s.can_see_money !== false && <Link to="/app/bills" className="block">
          <Card className="h-full transition-shadow hover:shadow-md">
            <CardContent className="flex items-center gap-3 p-4">
              <FileText className="h-5 w-5 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Outstanding bill</p>
                <p className={cn("font-semibold", outstanding > 0 && "text-amber-700")}>{formatMoney(outstanding)}</p>
                {s.latest_invoice && <p className="text-xs text-muted-foreground">Due {formatDate(s.latest_invoice.due_date)} · <StatusBadge status={s.latest_invoice.status} /></p>}
                {Number(s.unbilled.amount) > 0 && <p className="text-xs text-muted-foreground">+ {formatMoney(s.unbilled.amount)} this month so far</p>}
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </CardContent>
          </Card>
        </Link>}
      </div>
      <SupplierCard supplierId={customer.supplier_id} />
      <WaterQualityCard customerId={customer.id} />
    </div>
  );
}
