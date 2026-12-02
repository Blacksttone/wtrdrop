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

function BranchCard({ c, selected, onSelect }: { c: Customer; selected: boolean; onSelect: () => void }) {
  const s = useCustomerSummary(c.id);
  const p = s.data?.prediction;
  return (
    <Card className={cn("transition-shadow", selected && "ring-2 ring-primary")}>
      <CardContent className="space-y-2 p-4">
        <button type="button" className="w-full text-left" onClick={onSelect} aria-pressed={selected}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-bold">{c.branch_name || c.customer_name}</p>
              <p className="truncate text-xs text-muted-foreground">{c.address}</p>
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

/** All branches of the account on the home page: no switching needed to see or order for any branch. */
export function BranchesOverview() {
  const { customers, activeAccount, setActiveCustomerId } = useAuth();
  const active = useCustomer();
  const branches = activeAccount ? customers.filter((c) => c.account_id === activeAccount.id && c.status === "active") : [];
  if (branches.length < 2) return null;
  return (
    <section className="space-y-2" aria-label="Your branches">
      <p className="flex items-center gap-2 font-semibold"><Building2 className="h-4 w-4 text-primary" /> {activeAccount!.name} · {branches.length} branches</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {branches.map((c) => <BranchCard key={c.id} c={c} selected={c.id === active.id} onSelect={() => setActiveCustomerId(c.id)} />)}
      </div>
      <p className="text-xs text-muted-foreground">Tap a branch to see its details below.</p>
    </section>
  );
}
