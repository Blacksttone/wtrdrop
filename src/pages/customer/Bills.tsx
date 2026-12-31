import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageTour } from "@/components/tour/PageTour";
import { TOURS } from "@/components/tour/tours";
import { CreditCard, Download, FileText, Share2, Smartphone, Wallet } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import * as React from "react";
import { toast } from "sonner";
import { useCustomer } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { StatusBadge } from "@/components/water/StatusBadge";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatMoney, titleCase } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { isNativeApp } from "@/lib/native";
import { upiPayUrl } from "@/lib/upi";
import { payWithUpiApp } from "@/lib/upiPay";
import { cn } from "@/lib/utils";
import { downloadInvoice, shareInvoice } from "@/lib/pdf/invoice";
import { fetchInvoiceItems, useBillingGroup, useCustomerSummary, useInvoices, usePayments } from "@/lib/queries";
import { rpc, supabase } from "@/lib/supabase";
import type { Invoice, InvoiceItem } from "@/types/db";
import { payOnline, useOnlinePayEnabled } from "./payOnline";
import { groupItemsByBranch } from "@/lib/invoiceBranches";
import { tr } from "@/i18n";

export function InvoiceDetail({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const items = useQuery({ queryKey: ["invoice-items", invoice.id], queryFn: () => fetchInvoiceItems(invoice.id) });
  const [busy, setBusy] = React.useState(false);
  const run = async (fn: (i: Invoice, items: InvoiceItem[]) => Promise<unknown>) => {
    setBusy(true);
    try { await fn(invoice, items.data ?? []); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const outstanding = Math.max(Number(invoice.amount_due) - Number(invoice.amount_paid), 0);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`${formatDate(invoice.billing_period_start, "MMMM yyyy")} water bill`} description={[`Bill no. ${invoice.invoice_number}`, invoice.supplier_snapshot.billing_info?.gstin && `Supplier GSTIN ${invoice.supplier_snapshot.billing_info.gstin}`, invoice.customer_snapshot.gstin && `Your GSTIN ${invoice.customer_snapshot.gstin}`].filter(Boolean).join(" · ")} className="sm:max-w-2xl">
        {/* 1. What to pay, by when */}
        <div className={cn("rounded-2xl p-4 text-center", outstanding > 0 ? (invoice.status === "overdue" ? "bg-red-50 text-red-900" : "bg-sky-50 text-sky-950") : "bg-emerald-50 text-emerald-900")}>
          <p className="text-sm font-medium">{outstanding > 0 ? tr("To pay") : tr("Fully paid")}</p>
          <p className="text-4xl font-extrabold tabular-nums">{formatMoney(outstanding > 0 ? outstanding : invoice.amount_due)}</p>
          <div className="mt-1 flex items-center justify-center gap-2 text-sm">
            <StatusBadge status={invoice.status} />
            {outstanding > 0 && <span>{tr("Pay by")}{" "}<b>{formatDate(invoice.due_date, "d MMM yyyy")}</b></span>}
          </div>
        </div>

        {/* 2. How the amount is made */}
        <div className="mt-4">
          <p className="mb-1 text-sm font-semibold">{tr("How this bill is made")}</p>
          <dl className="divide-y rounded-xl border text-sm">
            {([
              ["+", `Water: ${invoice.total_quantity} cans delivered`, Number(invoice.subtotal)],
              ...(Number(invoice.platform_fee) > 0 ? [["+", "Waterdrop service fee", Number(invoice.platform_fee)]] : []),
              ...(Number(invoice.tax_amount) > 0 ? [["+", `Tax (${invoice.tax_rate}%)`, Number(invoice.tax_amount)]] : []),
              ...(Number(invoice.previous_balance) !== 0 ? [["+", "Last bill still unpaid", Number(invoice.previous_balance)]] : []),
              ...(Number(invoice.payments_received) > 0 ? [["−", "You paid before this bill", Number(invoice.payments_received)]] : []),
              ...(Number(invoice.credits) > 0 ? [["−", "Credits from supplier", Number(invoice.credits)]] : []),
            ] as [string, string, number][]).map(([sign, k, v]) => (
              <div key={k} className="flex items-center gap-2 p-2.5">
                <span className={cn("w-4 text-center font-bold", sign === "−" ? "text-stock-ok" : "text-muted-foreground")}>{sign}</span>
                <dt className="flex-1">{k}</dt><dd className="tabular-nums">{formatMoney(v)}</dd>
              </div>
            ))}
            <div className="flex items-center gap-2 bg-secondary/60 p-2.5 text-base font-bold">
              <span className="w-4 text-center">=</span><dt className="flex-1">{tr("Bill total")}</dt><dd className="tabular-nums">{formatMoney(invoice.amount_due)}</dd>
            </div>
            {Number(invoice.amount_paid) > 0 && (
              <div className="flex items-center gap-2 p-2.5">
                <span className="w-4 text-center font-bold text-stock-ok">−</span><dt className="flex-1">{tr("Paid after the bill")}</dt><dd className="tabular-nums">{formatMoney(invoice.amount_paid)}</dd>
              </div>
            )}
          </dl>
        </div>

        {/* 3. Every delivery on the bill */}
        <p className="mb-1 mt-4 text-sm font-semibold">{tr("Deliveries (")}{formatDate(invoice.billing_period_start, "d MMM")} – {formatDate(invoice.billing_period_end, "d MMM")})</p>
        {items.isLoading ? <LoadingState rows={2} /> : (
          <div className="space-y-3">
            {groupItemsByBranch(invoice, items.data ?? []).map((sec) => (
              <div key={sec.branch ?? "all"}>
                {sec.branch && (
                  <div className="mb-1 flex justify-between px-1 text-sm font-semibold">
                    <span>{sec.branch}</span><span>{sec.quantity}{" "}{tr("cans ·")}{" "}{formatMoney(sec.amount)}</span>
                  </div>
                )}
                <ul className="divide-y rounded-xl border text-sm">
                  {sec.items.map((it) => (
                    <li key={it.id} className="flex items-center justify-between gap-3 p-2.5">
                      <div className="min-w-0"><p className="font-medium">{formatDate(it.item_date, "EEE, d MMM")}</p><p className="truncate text-xs text-muted-foreground">{it.shortDescription}</p></div>
                      <p className="shrink-0 text-right tabular-nums"><span className="text-muted-foreground">{it.quantity} × {formatMoney(it.unit_price)} = </span><b>{formatMoney(it.amount)}</b></p>
                    </li>
                  ))}
                  {!sec.items.length && <li className="p-3 text-muted-foreground">{tr("No deliveries in this period.")}</li>}
                </ul>
              </div>
            ))}
          </div>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="outline" loading={busy} onClick={() => run(downloadInvoice)}><Download />{" "}{tr("Download PDF")}</Button>
          <Button variant="outline" loading={busy} onClick={() => run(shareInvoice)}><Share2 />{" "}{tr("Share")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PayDialog({ outstanding, invoiceId, onClose }: { outstanding: number; invoiceId?: string; onClose: () => void }) {
  const customer = useCustomer();
  const qc = useQueryClient();
  const [amount, setAmount] = React.useState(outstanding > 0 ? outstanding.toFixed(2) : "");
  const [method, setMethod] = React.useState<"upi" | "bank_transfer" | "cash">("upi");
  const [ref, setRef] = React.useState("");
  const [online, setOnline] = React.useState(false);
  const onlinePay = useOnlinePayEnabled(customer.id);
  const submit = useAction(
    () => rpc("submit_payment", { p_customer_id: customer.id, p_amount: Number(amount), p_method: method, p_reference: ref || null, p_invoice_id: invoiceId ?? null }),
    { success: tr("Payment submitted. Your supplier will verify it."), onSuccess: () => { qc.invalidateQueries(); onClose(); } },
  );
  const supplierInfo = useQuery({
    queryKey: ["supplier-public", customer.supplier_id],
    queryFn: async () => (await supabase.from("suppliers").select("business_name, billing_info").eq("id", customer.supplier_id).single()).data,
  });
  const upi = (supplierInfo.data?.billing_info as { upi_id?: string } | undefined)?.upi_id?.trim();
  const [opened, setOpened] = React.useState(false);
  const [paidOther, setPaidOther] = React.useState(false);
  const [upiBusy, setUpiBusy] = React.useState(false);
  const upiUrl = upi && Number(amount) >= 1 ? upiPayUrl(upi, supplierInfo.data?.business_name ?? null, Number(amount), `Water bill ${customer.customer_name}`) : null;
  // Pay in the UPI app; when it reports success with a reference, the payment goes to the supplier for confirmation by itself.
  const payUpi = async () => {
    if (!upiUrl) return;
    setMethod("upi"); setUpiBusy(true);
    try {
      const r = await payWithUpiApp(upiUrl, tr("Pay with"));
      if (r.status === "success") {
        await rpc("submit_payment", { p_customer_id: customer.id, p_amount: Number(amount), p_method: "upi", p_reference: r.ref ?? "UPI app: success", p_invoice_id: invoiceId ?? null });
        toast.success(tr("Paid {amount}. {name} will confirm it.", { amount: formatMoney(Number(amount)), name: supplierInfo.data?.business_name ?? tr("your supplier") }));
        qc.invalidateQueries(); onClose();
      } else if (r.status === "failure") {
        toast.error(tr("Payment failed. No money was taken. Please try again."));
      } else {
        setOpened(true); // the app said nothing: ask for the reference
      }
    } catch (e) { toast.error(errorMessage(e)); } finally { setUpiBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={tr("Pay your water bill")} description={`Outstanding ${formatMoney(outstanding)}`}>
        <Field label={tr("Amount (₹)")} htmlFor="amt"><Input id="amt" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        {onlinePay.data && (
          <>
            <Button className="mt-4 w-full" size="lg" loading={online} disabled={!(Number(amount) >= 1)} onClick={async () => {
              setOnline(true);
              try {
                const r = await payOnline(customer.id, Number(amount));
                if (r === "paid") toast.success(tr("Paid. Thank you!"));
                else if (r === "failed") toast.error(tr("Payment failed. No money was taken. Please try again."));
                else if (r === "pending") toast(tr("Payment is being confirmed. This updates in a few minutes."));
                qc.invalidateQueries();
                if (r === "paid" || r === "pending") onClose();
              } catch (e) { toast.error(errorMessage(e)); } finally { setOnline(false); }
            }}><CreditCard />{" "}{tr("Pay online (UPI, card, net banking)")}</Button>
            <p className="mt-1 text-center text-xs text-muted-foreground">{tr("Water money goes to your supplier and the app fee to Waterdrop, in one payment.")}</p>
          </>
        )}
        {onlinePay.data === false && upi && (
          <div className="mt-4 space-y-2" data-testid="upi-pay">
            <Button className="w-full" size="lg" disabled={!upiUrl} loading={upiBusy} onClick={() => void payUpi()}>
              <Smartphone />{" "}{upiUrl ? tr("Pay {amount} with UPI app", { amount: formatMoney(Number(amount)) }) : tr("Enter the amount to pay")}
            </Button>
            <p className="text-center text-xs text-muted-foreground">{tr("GPay, PhonePe, Paytm… Money goes straight to {name}.", { name: supplierInfo.data?.business_name ?? tr("your supplier") })}</p>
            {opened && <p className="rounded-lg bg-amber-50 p-2 text-center text-xs text-amber-900">{tr("App said \"limit\" or \"security\"? No money was taken. Try PhonePe or Paytm, or copy the UPI ID below and pay to it.")}</p>}
            {!isNativeApp && upiUrl && (
              <div className="hidden flex-col items-center gap-1 pt-2 sm:flex">
                <div className="rounded-xl border bg-white p-2"><QRCodeSVG value={upiUrl} size={150} /></div>
                <p className="text-xs text-muted-foreground">{tr("Or scan with your phone's UPI app")}</p>
              </div>
            )}
          </div>
        )}
        {onlinePay.data === false && !upi && (
          <p className="mt-4 rounded-xl bg-secondary p-3 text-xs text-muted-foreground">{tr("Your supplier has not added a UPI ID yet. Pay them by cash or UPI, then tap \"Already paid\" below.")}</p>
        )}
        {!(opened || paidOther) && (
          <Button variant="outline" className="mt-4 w-full" data-testid="already-paid" onClick={() => setPaidOther(true)}>{tr("✓ Already paid? (cash / UPI)")}</Button>
        )}
        {(opened || paidOther) && <div className={cn("mt-5 rounded-xl border p-4", opened && "border-primary ring-2 ring-primary/30")}>
          <p className="text-sm font-semibold">{opened ? tr("Paid? Enter the UPI reference number") : tr("Already paid another way?")}</p>
          {opened && <p className="mt-1 text-xs text-muted-foreground">{tr("Find the 12-digit UPI ref. no. in your UPI app's payment details. Your supplier checks it and marks the bill paid.")}</p>}
          {upi && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{tr("Supplier UPI:")}{" "}<b className="select-all text-foreground">{upi}</b></span>
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => { void navigator.clipboard?.writeText(upi).then(() => toast.success(tr("UPI ID copied")), () => undefined); }}>{tr("Copy")}</Button>
            </div>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label={tr("Method")} htmlFor="m">
              <Select id="m" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                <option value="upi">{tr("UPI")}</option><option value="bank_transfer">{tr("Bank transfer")}</option><option value="cash">{tr("Cash")}</option>
              </Select>
            </Field>
            <Field label={method === "cash" ? tr("Note (optional)") : tr("Transaction reference")} htmlFor="ref"><Input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
          </div>
          <Button variant="outline" className="mt-3 w-full" loading={submit.isPending} onClick={() => submit.mutate(undefined)}>{tr("Submit for verification")}</Button>
        </div>}
      </DialogContent>
    </Dialog>
  );
}

export default function BillsPage() {
  const customer = useCustomer();
  const summary = useCustomerSummary(customer.id);
  const group = useBillingGroup(customer);
  const { data, isLoading, error, refetch } = useInvoices({ customerIds: group.loaded ? group.ids : [] });
  const [open, setOpen] = React.useState<Invoice | null>(null);
  const [params] = useSearchParams();
  const [paying, setPaying] = React.useState(params.get("pay") === "1");
  const outstanding = Math.max(Number(summary.data?.outstanding_balance ?? 0), 0);
  return (
    <div className="space-y-4">
      <PageHeader title={tr("Bills & payments")} description={group.ids.length > 1
        ? tr("One combined bill for all your branches with this supplier, based only on confirmed deliveries.")
        : tr("Bills are based only on deliveries you confirmed.")} />
      <PageTour id="customer-bills" steps={TOURS["customer-bills"]} />
      <Card className="water-gradient border-0 text-white">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="text-sm text-sky-100">{tr("Outstanding balance")}</p>
            <p className="text-3xl font-extrabold">{formatMoney(outstanding)}</p>
            {summary.data && Number(summary.data.unbilled.amount) > 0 && (
              <p className="text-xs text-sky-100">+ {formatMoney(summary.data.unbilled.amount)}{" "}{tr("for")}{" "}{summary.data.unbilled.quantity}{" "}{tr("cans this month (billed next cycle)")}</p>
            )}
            {Number(summary.data?.outstanding_balance ?? 0) < 0 && <p className="text-xs text-sky-100">{tr("You have")}{" "}{formatMoney(-Number(summary.data?.outstanding_balance))}{" "}{tr("advance credit.")}</p>}
          </div>
          <Button data-tour="pay" className="bg-white text-primary hover:bg-sky-50" size="lg" onClick={() => setPaying(true)}><Wallet />{" "}{tr("Pay now")}</Button>
        </CardContent>
      </Card>
      {isLoading ? <LoadingState /> : error ? <ErrorState error={error} onRetry={refetch} /> : !data?.length ? (
        <EmptyState icon={FileText} title={tr("No bills yet")} description={tr("Your monthly bill appears here at the start of each billing cycle.")} />
      ) : (
        <div className="space-y-2">
          {data.map((inv) => (
            <button key={inv.id} onClick={() => setOpen(inv)} className="w-full text-left">
              <Card className="transition-shadow hover:shadow-md">
                <CardContent className="flex items-center gap-3 p-4">
                  <FileText className="h-8 w-8 rounded-lg bg-secondary p-1.5 text-primary" />
                  <div className="flex-1">
                    <p className="font-semibold">{formatDate(inv.billing_period_start, "MMM yyyy")} · {inv.total_quantity}{" "}{tr("cans")}</p>
                    <p className="text-xs text-muted-foreground">{inv.invoice_number}{" "}{tr("· due")}{" "}{formatDate(inv.due_date)}</p>
                  </div>
                  <div className="text-right"><p className="font-bold">{formatMoney(inv.amount_due)}</p><StatusBadge status={inv.status} /></div>
                </CardContent>
              </Card>
            </button>
          ))}
        </div>
      )}
      <PaymentHistory />
      {open && <InvoiceDetail invoice={open} onClose={() => setOpen(null)} />}
      {paying && <PayDialog outstanding={outstanding} invoiceId={data?.[0]?.id} onClose={() => setPaying(false)} />}
    </div>
  );
}

export function PaymentHistory() {
  const customer = useCustomer();
  const group = useBillingGroup(customer);
  const { data, isLoading } = usePayments({ customerIds: group.loaded ? group.ids : [] });
  return (
    <Card>
      <CardHeader><CardTitle>{tr("Payment history")}</CardTitle></CardHeader>
      <CardContent>
        {isLoading ? <LoadingState rows={2} /> : !data?.length ? <p className="text-sm text-muted-foreground">{tr("No payments yet.")}</p> : (
          <ul className="divide-y">
            {data.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-medium">{formatMoney(p.amount)} <span className="text-xs font-normal text-muted-foreground">· {titleCase(p.payment_method)}</span></p>
                  <p className="text-xs text-muted-foreground">{formatDate(p.payment_date)}{p.reference_number ? ` · Ref ${p.reference_number}` : ""}</p>
                </div>
                <StatusBadge status={p.status} label={p.status === "pending" ? tr("Verifying") : undefined} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
