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
import type { FeePlace, WaterdropFee as Fee } from "@/types/db";

function placeLine(p: FeePlace, prices: Fee["prices"]): string {
  if (p.free_month) return tr("Free this month (your first month)");
  if (p.account_type === "home") {
    const free = p.free_cans ?? 0;
    const fee = prices.home[Math.min(Math.max(p.supplier_plan, 1), 3) - 1]?.fee ?? 0;
    return p.cans <= free
      ? tr("{n} of {free} free {cans} used", { n: p.cans, free, cans: cansWord(free) })
      : tr("Above {free} {cans}: {fee} for this month", { free, cans: cansWord(free), fee: formatMoney(fee) });
  }
  if (p.account_type === "store") {
    if (p.cans === 0) return tr("No cans yet: free");
    return p.cans <= prices.store_base_cans
      ? tr("Up to {n} {cans}: {fee}", { n: prices.store_base_cans, cans: cansWord(prices.store_base_cans), fee: formatMoney(prices.store_base_fee) })
      : tr("{n} {cans} × {fee}", { n: p.cans, cans: cansWord(p.cans), fee: formatMoney(prices.store_per_can) });
  }
  return tr("{n} {cans} × {fee}", { n: p.cans, cans: cansWord(p.cans), fee: formatMoney(prices.company_per_can) });
}

/** Customer's small monthly Waterdrop app fee. It is on the same water bill: one payment to the supplier. */
export default function WaterdropFee() {
  const fee = useQuery({ queryKey: ["waterdrop-fee"], queryFn: () => rpc<Fee>("my_waterdrop_fee") });
  if (fee.isLoading) return <LoadingState rows={4} />;
  if (fee.error || !fee.data) return <ErrorState error={fee.error} onRetry={fee.refetch} />;
  const f = fee.data;
  const monthTotal = f.places.reduce((t, p) => t + Number(p.amount), 0);
  const home = f.prices.home;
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
          <p>• {tr("Home: free up to {a}, {b} or {c} cans a month (depends on your supplier's plan). Above that, {fa} or {fb} for the month.", {
            a: home[0]?.free, b: home[1]?.free, c: home[2]?.free, fa: formatMoney(home[0]?.fee ?? 0), fb: formatMoney(home[1]?.fee ?? 0) })}</p>
          <p>• {tr("Store: no cans, free. Up to {n} cans, {fee}. Above that, {per} for every can.", {
            n: f.prices.store_base_cans, fee: formatMoney(f.prices.store_base_fee), per: formatMoney(f.prices.store_per_can) })}</p>
          <p>• {tr("Company: {per} for every can.", { per: formatMoney(f.prices.company_per_can) })}</p>
          <p>• {tr("The month you join is free. The fee comes with your water bill on the 1st.")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
