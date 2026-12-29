import { useQuery } from "@tanstack/react-query";
import { Copy, CreditCard, Eye, IndianRupee, Smartphone } from "lucide-react";
import * as React from "react";
import { errorMessage } from "@/lib/errors";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/ui/states";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatDate, formatMoney } from "@/lib/format";
import { gstRows } from "@/lib/gst";
import { upiPayUrl } from "@/lib/upi";
import { isNativeApp, openExternal, siteUrl } from "@/lib/native";
import { rpc, supabase } from "@/lib/supabase";
import type { PlatformInvoice, PlatformSummary } from "@/types/db";
import { isPlayBuild } from "@/lib/distribution";
import { payInApp } from "../public/Pay";
import { supplierPlanLines } from "@/lib/plans";


/** Supplier's monthly Waterdrop bill: plan by home customers, plus stores and companies. */
export default function WaterdropBill() {
  const summary = useQuery({ queryKey: ["platform-summary"], queryFn: () => rpc<PlatformSummary>("my_platform_summary") });
  const bills = useQuery({
    queryKey: ["platform-invoices"],
    queryFn: async () => {
      const { data, error } = await supabase.from("platform_invoices").select("*").order("month", { ascending: false }).limit(24);
      if (error) throw error;
      return data as PlatformInvoice[];
    },
  });
  const [paying, setPaying] = React.useState<string | null>(null);
  const [onlineOff, setOnlineOff] = React.useState(false);
  const [viewing, setViewing] = React.useState<PlatformInvoice | null>(null);
  if (summary.isLoading) return <LoadingState rows={4} />;
  if (summary.error || !summary.data) return <ErrorState error={summary.error} onRetry={summary.refetch} />;
  const s = summary.data;
  const payOnline = async (b: PlatformInvoice) => {
    setPaying(b.id);
    try {
      const { data, error } = await supabase.functions.invoke("cashfree-platform/create", { body: { invoice_id: b.id } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const detail = ctx ? await ctx.json().catch(() => null) : null;
        if (ctx?.status === 503) setOnlineOff(true);
        throw new Error(detail?.error ?? error.message);
      }
      let outcome: Awaited<ReturnType<typeof payInApp>>;
      try {
        outcome = await payInApp(data.payment_session_id, data.mode, data.order_id);
      } catch {
        // Checkout sheet could not open here: fall back to the payment page.
        const url = `${siteUrl()}/pay?s=${encodeURIComponent(data.payment_session_id)}&m=${data.mode}`;
        if (isNativeApp) await openExternal(url); else window.location.href = `/pay?s=${encodeURIComponent(data.payment_session_id)}&m=${data.mode}`;
        return;
      }
      if (outcome === "paid") toast.success("Payment successful. Your Waterdrop bill is paid.");
      else if (outcome === "failed") toast.error("Payment failed. No money was taken. Please try again.");
      else if (outcome === "pending") toast("Payment is being confirmed. The bill updates within a few minutes.");
      await Promise.all([summary.refetch(), bills.refetch()]);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPaying(null);
    }
  };
  const pay = (b: PlatformInvoice) => {
    if (!s.pay_to.upi_id) return toast.error("Payment details are not set yet. Please contact Waterdrop support.");
    openExternal(upiPayUrl(s.pay_to.upi_id, s.pay_to.name, Number(b.total), b.invoice_number));
  };
  return (
    <div className="space-y-5">
      <PageHeader title="Waterdrop bill" description="Your monthly fee for using Waterdrop." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Unpaid" value={formatMoney(s.unpaid_total)} icon={IndianRupee} tone={Number(s.unpaid_total) > 0 ? "low" : "ok"} />
        <StatCard label={`This month (${formatDate(s.month, "MMM")}) so far`} value={formatMoney(s.estimate)} hint={s.free_month ? "Free trial: no fee this month" : undefined} />
        <StatCard label="Your plan" value={`Plan ${s.plan}`} hint={`${s.customers} customer${s.customers === 1 ? "" : "s"}`} />
        <StatCard label="App fees collected" value={formatMoney(s.customer_fees_so_far)} hint={Number(s.customer_fees_waiting ?? 0) > 0 ? `Paid by customers · ${formatMoney(s.customer_fees_waiting)} waiting for customers to pay` : "Paid by customers, goes on your next bill"} />
      </div>
      <Card>
        <CardHeader><CardTitle>How it works</CardTitle><CardDescription>Your plan depends on how many active customers you serve.</CardDescription></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="grid gap-2 sm:grid-cols-3">
            {supplierPlanLines(s.prices).map((l) => (
              <div key={l.plan} className={`rounded-lg border p-3 ${l.plan === s.plan ? "border-primary bg-primary/5" : ""}`} data-testid={`plan-${l.plan}`}>
                <div className="flex items-center justify-between font-semibold">Plan {l.plan}{l.plan === s.plan && <Badge variant="success">you</Badge>}</div>
                <div className="text-xs text-muted-foreground">{l.who}</div>
                <div className="mt-1 font-medium">{l.price}</div>
              </div>
            ))}
          </div>
          <p>• Every active customer in your list counts. Your first bill is free (join after the 1st and the next month is free too).</p>
          <p>• Your customers' small Waterdrop app fee is added to their monthly water bill, so they pay you once. You pass it on here as a separate line. When customers pay online, it goes to Waterdrop automatically and isn't charged here again.</p>
          <p>• Your bill for each month is ready on the 1st of the next month and is due by the 10th.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Bills</CardTitle><CardDescription>"Pay online" (UPI, card, net banking via Cashfree) marks the bill paid automatically. Paying straight to the UPI ID is checked by Waterdrop first.</CardDescription></CardHeader>
        <CardContent>
          {bills.isLoading ? <LoadingState /> : !bills.data?.length ? (
            <EmptyState icon={IndianRupee} title="No bills yet" description="Your first bill appears on the 1st of next month." />
          ) : (
            <div className="space-y-3">
              {bills.data.map((b) => (
                <div key={b.id} className="rounded-2xl border p-4" data-testid="wd-bill">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{formatDate(b.month, "MMMM yyyy")}</p>
                      <p className="truncate text-xs text-muted-foreground">{b.invoice_number}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold">{formatMoney(b.total)}</p>
                      {b.status === "paid" ? <Badge variant="success">paid</Badge> : b.status === "waived" ? <Badge variant="muted">no charge</Badge> : b.status === "carried" ? <Badge variant="muted">moved to next bill</Badge> : <Badge variant="danger">pay by {formatDate(b.due_date, "d MMM")} · last {formatDate(addDays(b.due_date, 5), "d MMM")}</Badge>}
                    </div>
                  </div>
                  <div className="mt-3 grid gap-2">
                    {b.status === "unpaid" && !(isPlayBuild && isNativeApp) && !onlineOff && (
                      <Button className="w-full" loading={paying === b.id} onClick={() => payOnline(b)}><CreditCard /> Pay online</Button>
                    )}
                    {b.status === "unpaid" && !(isPlayBuild && isNativeApp) && (
                      <Button className="w-full" variant="outline" onClick={() => pay(b)}><Smartphone /> UPI app</Button>
                    )}
                    <Button className="w-full" variant="outline" onClick={() => setViewing(b)}><Eye /> View bill</Button>
                    {b.status === "unpaid" && isPlayBuild && isNativeApp && <p className="text-center text-xs text-muted-foreground">Pay on the Waterdrop website</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
          {s.pay_to.upi_id && (
            <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              UPI: <b className="text-foreground">{s.pay_to.upi_id}</b>
              <button type="button" aria-label="Copy UPI ID" onClick={async () => { await navigator.clipboard.writeText(s.pay_to.upi_id!); toast.success("UPI ID copied"); }}><Copy className="h-3 w-3" /></button>
              · Put the bill number in the payment note.
            </p>
          )}
        </CardContent>
      </Card>
      {viewing && (
        <Dialog open onOpenChange={(o) => !o && setViewing(null)}>
          <DialogContent title={`${Number(viewing.tax_amount ?? 0) > 0 ? "Tax invoice" : "Waterdrop bill"} · ${formatDate(viewing.month, "MMMM yyyy")}`}
            description={[viewing.invoice_number, viewing.seller_gstin && `Waterdrop GSTIN ${viewing.seller_gstin}`].filter(Boolean).join(" · ")}>
            <div className="divide-y text-sm" data-testid="wd-bill-view">
              {([
                [viewing.plan ? `Your plan (Plan ${viewing.plan}, ${viewing.customers || viewing.home_customers || 0} customers)` : "Your plan", viewing.subscription_fee],
                ...(Number(viewing.store_fee ?? 0) + Number(viewing.company_fee ?? 0) > 0 ? [["Stores & companies", Number(viewing.store_fee ?? 0) + Number(viewing.company_fee ?? 0)] as [string, number]] : []),
                ["Customer app fees collected", viewing.customer_fees],
                ...(Number(viewing.carried_forward ?? 0) > 0 ? [["Unpaid from earlier bills", Number(viewing.carried_forward)] as [string, number]] : []),
                ...gstRows(viewing),
              ] as [string, number][]).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-2"><span className="text-muted-foreground">{k}</span><span>{formatMoney(v)}</span></div>
              ))}
              <div className="flex justify-between py-2 text-base font-bold"><span>Total</span><span>{formatMoney(viewing.total)}</span></div>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {viewing.status === "paid" ? `Paid${viewing.paid_at ? ` on ${formatDate(viewing.paid_at, "d MMM yyyy")}` : ""}.` : viewing.status === "waived" ? "No charge for this month." : viewing.status === "carried" ? "Not paid by the last date: moved onto the next Waterdrop bill." : `Pay by ${formatDate(viewing.due_date, "d MMM")}. Last date ${formatDate(addDays(viewing.due_date, 5), "d MMM yyyy")}; after that it moves onto next month\u2019s bill.`}
            </p>
            {viewing.status === "unpaid" && !(isPlayBuild && isNativeApp) && (
              <div className="mt-4 grid gap-2">
                {!onlineOff && <Button className="w-full" loading={paying === viewing.id} onClick={() => payOnline(viewing)}><CreditCard /> Pay online</Button>}
                <Button className="w-full" variant="outline" onClick={() => pay(viewing)}><Smartphone /> UPI app</Button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** YYYY-MM-DD plus n days. */
function addDays(d: string, n: number) {
  const t = new Date(`${d.slice(0, 10)}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10);
}
