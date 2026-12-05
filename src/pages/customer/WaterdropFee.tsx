import { useQuery } from "@tanstack/react-query";
import { CreditCard, IndianRupee, Info } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/ui/states";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatMoney } from "@/lib/format";
import { isNativeApp, openExternal, siteUrl } from "@/lib/native";
import { rpc, supabase } from "@/lib/supabase";
import { ACCOUNT_TYPES } from "@/auth/AuthProvider";
import { cansWord, tr } from "@/i18n";
import type { CustomerFeeBill, FeePlace, WaterdropFee as Fee } from "@/types/db";
import { payInApp } from "../public/Pay";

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

/** Customer's own small monthly Waterdrop fee, paid online to Waterdrop (not to the supplier). */
export default function WaterdropFee() {
  const fee = useQuery({ queryKey: ["waterdrop-fee"], queryFn: () => rpc<Fee>("my_waterdrop_fee") });
  const bills = useQuery({
    queryKey: ["waterdrop-fee-bills"],
    queryFn: async () => {
      const { data, error } = await supabase.from("customer_fee_bills").select("*").order("month", { ascending: false }).limit(36);
      if (error) throw error;
      return data as CustomerFeeBill[];
    },
  });
  const [paying, setPaying] = React.useState<string | null>(null);
  if (fee.isLoading) return <LoadingState rows={4} />;
  if (fee.error || !fee.data) return <ErrorState error={fee.error} onRetry={fee.refetch} />;
  const f = fee.data;
  const monthTotal = f.places.reduce((t, p) => t + Number(p.amount), 0);

  const pay = async (b: CustomerFeeBill) => {
    setPaying(b.id);
    try {
      const { data, error } = await supabase.functions.invoke("cashfree-platform/create", { body: { fee_bill_id: b.id } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const detail = ctx ? await ctx.json().catch(() => null) : null;
        throw new Error(ctx?.status === 503 ? tr("Online payment is not ready yet. Please try again later.") : detail?.error ?? error.message);
      }
      let outcome: Awaited<ReturnType<typeof payInApp>>;
      try {
        outcome = await payInApp(data.payment_session_id, data.mode, data.order_id);
      } catch {
        const path = `/pay?s=${encodeURIComponent(data.payment_session_id)}&m=${data.mode}`;
        if (isNativeApp) await openExternal(`${siteUrl()}${path}`); else window.location.href = path;
        return;
      }
      if (outcome === "paid") toast.success(tr("Paid. Thank you!"));
      else if (outcome === "failed") toast.error(tr("Payment failed. No money was taken. Please try again."));
      else if (outcome === "pending") toast(tr("Payment is being confirmed. This updates in a few minutes."));
      await Promise.all([fee.refetch(), bills.refetch()]);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPaying(null);
    }
  };

  const home = f.prices.home;
  return (
    <div className="space-y-5">
      <PageHeader title={tr("Waterdrop fee")} description={tr("A small monthly fee for using the Waterdrop app. It is added to your monthly water bill, so you pay everything at once.")} />
      <div className="grid grid-cols-2 gap-3">
        <StatCard label={tr("Unpaid")} value={formatMoney(f.unpaid_total)} icon={IndianRupee} tone={Number(f.unpaid_total) > 0 ? "low" : "ok"} />
        <StatCard label={tr("{month} so far", { month: formatDate(f.month, "MMM") })} value={formatMoney(monthTotal)} hint={tr("Added to your water bill on the 1st")} />
      </div>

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

      {Boolean(bills.data?.length) && <Card>
        <CardHeader><CardTitle>{tr("Older fee bills")}</CardTitle><CardDescription>{tr("Pay with UPI, card or net banking. The bill is marked paid right away.")}</CardDescription></CardHeader>
        <CardContent>
          {bills.isLoading ? <LoadingState /> : !bills.data?.length ? (
            <EmptyState icon={IndianRupee} title={tr("No bills")} description={tr("If you stay within the free cans, there is nothing to pay.")} />
          ) : (
            <div className="divide-y">
              {bills.data.map((b) => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid="fee-bill">
                  <div>
                    <p className="font-medium">{formatDate(b.month, "MMM yyyy")} · {formatMoney(b.amount)}</p>
                    <p className="text-xs text-muted-foreground">{b.bill_number} · {b.cans} {cansWord(b.cans)}</p>
                  </div>
                  {b.status === "paid" ? <Badge variant="success">{tr("paid")}</Badge>
                    : b.status === "waived" ? <Badge variant="muted">{tr("no charge")}</Badge>
                    : (
                      <div className="flex items-center gap-2">
                        <Badge variant="danger">{tr("due {date}", { date: formatDate(b.due_date, "d MMM") })}</Badge>
                        <Button size="sm" loading={paying === b.id} onClick={() => pay(b)}><CreditCard /> {tr("Pay")}</Button>
                      </div>
                    )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>}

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
