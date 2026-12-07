import { AlertTriangle, CalendarDays, ChevronRight, FileText, PackageCheck, Truck } from "lucide-react";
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
import { tr } from "@/i18n";
import { CustomerBillPopup } from "@/components/water/BillPopup";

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
            <p className="font-semibold">{tr("Confirm your delivery")}</p>
            <p className="text-sm">{s.pending_confirmations === 1 ? tr("1 delivery is waiting. Stock updates only after you confirm.") : tr("{n} deliveries are waiting. Stock updates only after you confirm.", { n: s.pending_confirmations })}</p>
          </div>
          <ChevronRight className="h-5 w-5" />
        </Link>
      )}

      {advancePending && <AdvanceBanner amount={Number(customer.advance_due)} />}
      {s.can_see_money !== false && <CustomerBillPopup invoiceId={s.latest_invoice?.id} />}
      <CustomerBillBanner onHold={Boolean(customer.payment_hold_at)} amount={outstanding}
        dueDate={s.latest_invoice?.due_date} status={s.latest_invoice?.status} />

      <BranchesOverview />

      {/* Several places: each one has its own water card above. */}
      {!multi && (
        <Card className="overflow-hidden" data-tour="stock">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-muted-foreground">{tr("Water cans available")}</p>
              <LevelPill level={p.level} />
            </div>
            <div className="mt-2 flex items-center gap-4">
              <StockGauge stock={p.current_stock} level={p.level} capacity={capacity} />
              <div className="min-w-0 flex-1 space-y-1">
                {!p.stock_confirmed ? (
                  <p className="text-sm text-muted-foreground">{tr("Confirm a delivery or set your cans to start.")}</p>
                ) : p.days_remaining == null ? (
                  <p className="text-sm text-muted-foreground">{tr("We'll show when water runs out after a few days of use.")}</p>
                ) : (
                  <>
                    <p className="text-2xl font-bold" data-testid="lasts">{tr(p.days_remaining === 1 ? "{n} day" : "{n} days", { n: p.days_remaining })}</p>
                    <p className="text-sm text-muted-foreground">{tr("Runs out on")}{" "}<b className="text-foreground">{formatDate(p.predicted_empty_date, "EEE, d MMM")}</b></p>
                  </>
                )}
              </div>
            </div>
            {p.order_now && !customer.payment_hold_at && !advancePending && (
              <p className={cn("mt-4 flex items-center gap-2 rounded-xl p-3 text-sm font-semibold",
                p.level === "critical" || p.current_stock === 0 ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-900")}>
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {p.current_stock === 0 ? tr("You're out of water.") : tr(p.current_stock === 1 ? "Only 1 can left." : "Only {n} cans left.", { n: p.current_stock })}{" "}{tr("Time to refill.")}
              </p>
            )}
            {!customer.payment_hold_at && !advancePending && (
              <Button asChild size="xl" className="mt-4 w-full" data-tour="refill">
                <Link to="/app/order"><Truck />{" "}{tr("Order water")}</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {s.next_delivery_date && (
        <Link to="/app/orders" className="flex items-center gap-3 rounded-xl border bg-card p-3 text-sm">
          <CalendarDays className="h-4 w-4 text-primary" />
          <span className="flex-1">{tr("Next delivery")}{" "}<b>{formatDate(s.next_delivery_date, "EEE, d MMM")}</b></span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
      )}

      {!multi && <StockCheckCard customer={customer} current={p.stock_confirmed ? p.current_stock : 0} />}

      {/* Everything else, one tap away. */}
      <details className="group rounded-2xl border bg-card" data-tour="summary">
        <summary className="flex cursor-pointer list-none items-center justify-between p-4 text-sm font-semibold">
          {tr("More")}
          <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90" />
        </summary>
        <div className="space-y-3 border-t p-4">
          {!multi && <div data-tour="used"><QuickConsumption customerId={customer.id} today={p.today} isStore={activeAccount?.account_type === "store"} /></div>}
          {(cans.data ?? 0) > 0 && (
            <p className="rounded-xl bg-secondary p-3 text-sm">
              <b>{cans.data}</b>{" "}{tr("of your supplier's cans are with you (full + empty). Keep the empty cans ready to give back at the next delivery.")}
            </p>
          )}
          <Link to="/app/orders" className="flex items-center gap-3 rounded-xl bg-secondary p-3">
            <Truck className="h-5 w-5 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{tr("Latest order")}</p>
              {s.latest_order ? (
                <p className="font-semibold">{s.latest_order.quantity}{" "}{tr("cans")}{" "}<StatusBadge status={s.latest_order.status} /></p>
              ) : <p className="font-semibold">{tr("No orders yet")}</p>}
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </Link>
          {s.can_see_money !== false && (
            <Link to="/app/bills" className="flex items-center gap-3 rounded-xl bg-secondary p-3">
              <FileText className="h-5 w-5 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">{tr("Outstanding bill")}</p>
                <p className={cn("font-semibold", outstanding > 0 && "text-amber-700")}>{formatMoney(outstanding)}</p>
                {Number(s.unbilled.amount) > 0 && <p className="text-xs text-muted-foreground">+ {formatMoney(s.unbilled.amount)}{" "}{tr("this month so far")}</p>}
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          )}
          {!multi && p.avg_daily_consumption != null && (
            <p className="text-xs text-muted-foreground">
              {tr("Average use {n} cans/day", { n: p.avg_daily_consumption })}
              {customer.weekly_required_cans ? <>{" · "}{tr("Weekly need:")}{" "}{tr("{n} cans", { n: customer.weekly_required_cans })}</> : null}
            </p>
          )}
          <SupplierCard supplierId={customer.supplier_id} />
          <WaterQualityCard customerId={customer.id} />
        </div>
      </details>
    </div>
  );
}
