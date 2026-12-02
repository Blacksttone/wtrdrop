import { Building2, Truck } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth, useCustomer } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LevelPill } from "@/components/water/StockGauge";
import { formatDate } from "@/lib/format";
import { useCustomerSummary } from "@/lib/queries";
import { cn } from "@/lib/utils";
import type { Customer } from "@/types/db";

function BranchCard({ c, accountName, selected, onSelect }: { c: Customer; accountName?: string; selected: boolean; onSelect: () => void }) {
  const s = useCustomerSummary(c.id);
  const p = s.data?.prediction;
  return (
    <Card className={cn("transition-shadow", selected && "ring-2 ring-primary")}>
      <CardContent className="space-y-2 p-4">
        <button type="button" className="w-full text-left" onClick={onSelect} aria-pressed={selected}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-bold">{c.branch_name || c.address.split(",")[0] || c.customer_name}</p>
              <p className="truncate text-xs text-muted-foreground">{accountName ? `${accountName} · ` : ""}{c.address}</p>
            </div>
            {p && <LevelPill level={p.level} />}
          </div>
          <div className="mt-2 flex items-end gap-4">
            <p><span className="text-3xl font-extrabold tabular-nums">{p ? (p.stock_confirmed ? p.current_stock : "?") : "…"}</span> <span className="text-xs text-muted-foreground">cans</span></p>
            {p?.predicted_empty_date && <p className="pb-1 text-xs text-muted-foreground">Runs out {formatDate(p.predicted_empty_date, "EEE, d MMM")}</p>}
          </div>
        </button>
        <Button size="sm" variant={p?.order_now ? "default" : "outline"} className="w-full" asChild>
          <Link to={`/app/order?branch=${c.id}`}><Truck /> Request refill</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

/** Every branch / home on the home page: no account switching needed to see or order for any of them. */
export function BranchesOverview() {
  const { customers, accounts, setActiveCustomerId } = useAuth();
  const active = useCustomer();
  const branches = customers.filter((c) => c.status === "active");
  if (branches.length < 2) return null;
  const accountName = (c: Customer) => (accounts.length > 1 ? accounts.find((a) => a.id === c.account_id)?.name : undefined);
  return (
    <section className="space-y-2" aria-label="Your branches">
      <p className="flex items-center gap-2 font-semibold"><Building2 className="h-4 w-4 text-primary" /> Your places · {branches.length}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {branches.map((c) => <BranchCard key={c.id} c={c} accountName={accountName(c)} selected={c.id === active.id} onSelect={() => setActiveCustomerId(c.id)} />)}
      </div>
      <p className="text-xs text-muted-foreground">Tap a place to see its details below.</p>
    </section>
  );
}
