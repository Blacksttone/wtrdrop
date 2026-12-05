import { useQuery } from "@tanstack/react-query";
import { Copy, CreditCard, IndianRupee, Smartphone } from "lucide-react";
import * as React from "react";
import { errorMessage } from "@/lib/errors";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate, formatMoney } from "@/lib/format";
import { isNativeApp, openExternal, siteUrl } from "@/lib/native";
import { rpc, supabase } from "@/lib/supabase";
import type { PlatformInvoice, PlatformSummary } from "@/types/db";
import { isPlayBuild } from "@/lib/distribution";
import { payInApp } from "../public/Pay";
import { supplierPlanLines } from "@/lib/plans";

export function upiPayUrl(upi: string, name: string | null, amount: number, note: string) {
  const q = new URLSearchParams({ pa: upi, pn: name || "Waterdrop", am: amount.toFixed(2), cu: "INR", tn: note });
  return `upi://pay?${q.toString()}`;
}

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
        <StatCard label={`This month (${formatDate(s.month, "MMM")}) so far`} value={formatMoney(s.estimate)} hint={s.free_month ? "Free this month (joining month)" : undefined} />
        <StatCard label="Your plan" value={s.home_customers > 0 ? `Plan ${s.plan}` : "—"} hint={`${s.home_customers} home customer${s.home_customers === 1 ? "" : "s"}`} />
        <StatCard label="App fees collected" value={formatMoney(s.customer_fees_so_far)} hint="On customer bills this month" />
      </div>
      <Card>
        <CardHeader><CardTitle>How it works</CardTitle><CardDescription>Your plan depends on how many active home customers you serve.</CardDescription></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="grid gap-2 sm:grid-cols-3">
            {supplierPlanLines(s.prices).map((l) => (
              <div key={l.plan} className={`rounded-lg border p-3 ${l.plan === s.plan && s.home_customers > 0 ? "border-primary bg-primary/5" : ""}`} data-testid={`plan-${l.plan}`}>
                <div className="flex items-center justify-between font-semibold">Plan {l.plan}{l.plan === s.plan && s.home_customers > 0 && <Badge variant="success">you</Badge>}</div>
                <div className="text-xs text-muted-foreground">{l.who}</div>
                <div className="mt-1 font-medium">{l.price}</div>
              </div>
            ))}
          </div>
          <p>• Plus <b>{formatMoney(s.prices.store)}</b> for each store and <b>{formatMoney(s.prices.company)}</b> for each company customer.</p>
          <p>• Every active customer in your list counts. The month you joined is free.</p>
          <p>• Your customers' small Waterdrop app fee is added to their monthly water bill, so they pay you once. You pass it on here as a separate line.</p>
          <p>• Your bill for each month is ready on the 1st of the next month and is due by the 10th.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Bills</CardTitle><CardDescription>"Pay online" (UPI, card, net banking via Cashfree) marks the bill paid automatically. Paying straight to the UPI ID is checked by Waterdrop first.</CardDescription></CardHeader>
        <CardContent>
          {bills.isLoading ? <LoadingState /> : !bills.data?.length ? (
            <EmptyState icon={IndianRupee} title="No bills yet" description="Your first bill appears on the 1st of next month." />
          ) : (
            <Table>
              <THead><TR><TH>Month</TH><TH>Your plan</TH><TH>Stores · Companies</TH><TH>App fees collected</TH><TH className="text-right">Total</TH><TH>Status</TH><TH /></TR></THead>
              <TBody>
                {bills.data.map((b) => (
                  <TR key={b.id}>
                    <TD>{formatDate(b.month, "MMM yyyy")}<div className="text-xs text-muted-foreground">{b.invoice_number}</div></TD>
                    <TD>{b.plan ? `Plan ${b.plan} · ${b.home_customers ?? 0} homes` : "—"}<div className="text-xs text-muted-foreground">{formatMoney(b.subscription_fee)}</div></TD>
                    <TD>{b.stores ?? 0} · {b.companies ?? 0}<div className="text-xs text-muted-foreground">{formatMoney(Number(b.store_fee ?? 0) + Number(b.company_fee ?? 0))}</div></TD>
                    <TD>{formatMoney(b.customer_fees)}</TD>
                    <TD className="text-right font-semibold">{formatMoney(b.total)}</TD>
                    <TD>{b.status === "paid" ? <Badge variant="success">paid</Badge> : b.status === "waived" ? <Badge variant="muted">no charge</Badge> : <Badge variant="danger">due {formatDate(b.due_date, "d MMM")}</Badge>}</TD>
                    <TD>{b.status === "unpaid" && (isPlayBuild && isNativeApp ? (
                      <p className="text-right text-xs text-muted-foreground">Pay on the Waterdrop website</p>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-2">
                        {!onlineOff && <Button size="sm" loading={paying === b.id} onClick={() => payOnline(b)}><CreditCard /> Pay online</Button>}
                        <Button size="sm" variant="outline" onClick={() => pay(b)}><Smartphone /> UPI app</Button>
                      </div>
                    ))}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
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
    </div>
  );
}
