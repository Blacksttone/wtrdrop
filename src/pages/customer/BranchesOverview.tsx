import { AlertTriangle, Building2, Droplets, Truck } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/states";
import { LevelPill, StockGauge } from "@/components/water/StockGauge";
import { formatDate } from "@/lib/format";
import { useCustomerSummary } from "@/lib/queries";
import { cn } from "@/lib/utils";
import type { Customer } from "@/types/db";
import { QuickConsumption } from "./QuickConsumption";
import { StockCheckCard } from "./StockCheckCard";
import { pl, tr } from "@/i18n";

/** One place with its own water: drop, days left, today's usage and refill. */
function PlaceCard({ c, accountName, isStore }: { c: Customer; accountName?: string; isStore: boolean }) {
  const s = useCustomerSummary(c.id);
  const p = s.data?.prediction;
  const name = c.branch_name || c.address.split(",")[0] || c.customer_name;
  if (!p) return <Skeleton className="h-80" />;
  const capacity = Math.max(p.current_stock, c.low_stock_threshold * 3, (p.avg_daily_consumption ?? 1) * 7, 10);
  const urgent = p.level === "critical" || p.current_stock === 0;
  const held = Boolean(c.payment_hold_at);
  return (
    <Card className="overflow-hidden">
      <CardContent className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-lg font-bold">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{accountName ? `${accountName} · ` : ""}{c.address}</p>
          </div>
          <LevelPill level={p.level} />
        </div>
        <StockCheckCard customer={c} current={p.stock_confirmed ? p.current_stock : 0} />
        <div className="grid grid-cols-[auto_1fr] items-center gap-4">
          <StockGauge small stock={p.current_stock} level={p.level} capacity={capacity} />
          <div className="space-y-2 text-sm">
            {!p.stock_confirmed ? (
              <p className="rounded-lg bg-slate-100 p-2 text-xs text-slate-700">{tr("Stock not confirmed yet. Confirm a delivery to start.")}</p>
            ) : p.days_remaining == null ? (
              <p className="rounded-lg bg-slate-100 p-2 text-xs text-slate-700">{tr("Record usage to see when water runs out.")}</p>
            ) : (
              <>
                <div className="rounded-xl bg-secondary p-2.5"><p className="text-xs text-muted-foreground">{tr("Water lasts")}</p><p className="font-bold">{p.days_remaining}{" "}{tr("day")}{pl(p.days_remaining)}</p></div>
                <div className="rounded-xl bg-secondary p-2.5"><p className="text-xs text-muted-foreground">{tr("Runs out on")}</p><p className="font-bold">{formatDate(p.predicted_empty_date, "EEE, d MMM")}</p></div>
              </>
            )}
          </div>
        </div>
        {!held && (p.order_now ? (
          <p className={cn("flex items-center gap-2 rounded-xl p-2.5 text-sm font-semibold", urgent ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900")}>
            <AlertTriangle className="h-4 w-4 shrink-0" /> {p.current_stock === 0 ? tr("Out of water.") : `Only ${p.current_stock} can${pl(p.current_stock)} left.`}{" "}{tr("Time to refill.")}
          </p>
        ) : p.stock_confirmed && (
          <p className="flex items-center gap-2 text-xs text-emerald-800"><Droplets className="h-4 w-4 shrink-0" />{" "}{tr("Enough water. Reminder at")}{" "}{c.low_stock_threshold}{" "}{tr("cans.")}</p>
        ))}
        <div className="-mx-4 border-t px-4 pt-3 [&>div]:border-0 [&>div]:shadow-none [&>div>div]:px-0 [&>div>div:first-child]:pt-0">
          <QuickConsumption customerId={c.id} today={p.today} isStore={isStore} />
        </div>
        {!held && (
          <Button variant={p.order_now ? "default" : "outline"} className="w-full" asChild>
            <Link to={`/app/order?branch=${c.id}`}><Truck />{" "}{tr("Request refill for")}{" "}{name}</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/** Every branch / home on the home page, each with its own water. No switching needed. */
export function BranchesOverview() {
  const { customers, accounts } = useAuth();
  const places = customers.filter((c) => c.status === "active");
  if (places.length < 2) return null;
  const account = (c: Customer) => accounts.find((a) => a.id === c.account_id);
  return (
    <section data-tour="places" className="space-y-3" aria-label={tr("Your places")}>
      <p className="flex items-center gap-2 font-semibold"><Building2 className="h-4 w-4 text-primary" />{" "}{tr("Your places ·")}{" "}{places.length}</p>
      {places.map((c) => (
        <PlaceCard key={c.id} c={c} accountName={accounts.length > 1 ? account(c)?.name : undefined} isStore={account(c)?.account_type === "store"} />
      ))}
    </section>
  );
}
