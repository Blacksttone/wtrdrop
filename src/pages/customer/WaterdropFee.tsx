import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { IndianRupee, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingState, PageHeader, StatCard } from "@/components/ui/states";
import { formatDate, formatMoney } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import { ACCOUNT_TYPES } from "@/auth/AuthProvider";
import { cansWord, tr } from "@/i18n";
import { slabLines } from "@/lib/plans";
import type { FeePlace, WaterdropFee as Fee } from "@/types/db";

function placeLine(p: FeePlace, prices: Fee["prices"]): string {
  if (p.free_month) return tr("Free this month (your first month)");
  if (p.account_type === "home") {
    const free = p.free_cans ?? prices.home_free_cans;
    return p.cans <= free
      ? tr("{n} of {free} free {cans} used", { n: p.cans, free, cans: cansWord(free) })
      : tr("{n} extra {cans} × {fee}", { n: p.cans - free, cans: cansWord(p.cans - free), fee: formatMoney(prices.home_per_extra_can) });
  }
  if (p.cans === 0) return tr("No cans yet: free");
  return tr("{n} {cans} this month", { n: p.cans, cans: cansWord(p.cans) });
}

/** Customer's small monthly Waterdrop app fee. It is on the same water bill: one payment to the supplier. */
export default function WaterdropFee() {
  const fee = useQuery({ queryKey: ["waterdrop-fee"], queryFn: () => rpc<Fee>("my_waterdrop_fee") });
  if (fee.isLoading) return <LoadingState rows={4} />;
  if (fee.error || !fee.data) return <ErrorState error={fee.error} onRetry={fee.refetch} />;
  const f = fee.data;
  const monthTotal = f.places.reduce((t, p) => t + Number(p.amount), 0);
  return (
    <div className="space-y-5">
      <PageHeader title={tr("Waterdrop fee")} description={tr("A small monthly fee for using the Waterdrop app. It comes on the same water bill, so you make only one payment to your supplier.")} />
      <StatCard label={tr("{month} so far", { month: formatDate(f.month, "MMM") })} value={formatMoney(monthTotal)} icon={IndianRupee} hint={tr("Added to your water bill on the 1st")} />

      {f.places.length > 0 && (
        <Card>
          <CardHeader><CardTitle>{tr("This month")}</CardTitle></CardHeader>
          <CardContent className="divide-y p-0">
            {f.places.map((p) => (
              <div key={p.customer_id} className="flex items-center justify-between gap-3 px-4 py-3" data-testid="fee-place">
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{tr(ACCOUNT_TYPES[p.account_type]?.label ?? p.account_type)} · {placeLine(p, f.prices)}</p>
                </div>
                <span className="shrink-0 font-semibold">{Number(p.amount) > 0 ? formatMoney(p.amount) : <Badge variant="success">{tr("free")}</Badge>}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Link to="/app/bills" className="block text-center text-sm font-semibold text-primary">{tr("See your water bill")}</Link>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Info className="h-4 w-4" /> {tr("How it works")}</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>• {tr("Home: first {n} cans a month free, then {fee} for each extra can.", { n: f.prices.home_free_cans, fee: formatMoney(f.prices.home_per_extra_can) })}</p>
          <p>• {tr("Shop")}: {slabLines(f.prices.store_slabs).map((l) => `${tr(l.range)} ${l.rate}`).join(" · ")}</p>
          <p>• {tr("Company")}: {slabLines(f.prices.company_slabs).map((l) => `${tr(l.range)} ${l.rate}`).join(" · ")}</p>
          <p>• {tr("Each rate applies only to the cans in its slab, so more cans never costs less.")}</p>
          <p>• {tr("The month you join is free. The fee comes with your water bill on the 1st.")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
