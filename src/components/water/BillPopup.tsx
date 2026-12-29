import { useQuery } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatDate, formatMoney } from "@/lib/format";
import { gstRows } from "@/lib/gst";
import { supabase } from "@/lib/supabase";
import { tr } from "@/i18n";
import { useOverlaysFree } from "@/lib/overlayBus";
import type { Invoice, PlatformInvoice } from "@/types/db";

/** Shows once a day per bill until it is paid. Storage may be blocked: then it shows each visit. */
function useOncePerDay(key: string | null): [boolean, () => void] {
  const today = new Date().toISOString().slice(0, 10);
  const [open, setOpen] = React.useState(false);
  const free = useOverlaysFree();
  React.useEffect(() => {
    if (!key) return;
    let seen: string | null = null;
    try { seen = localStorage.getItem(key); } catch { /* storage blocked */ }
    setOpen(seen !== today);
  }, [key, today]);
  const close = () => {
    setOpen(false);
    try { if (key) localStorage.setItem(key, today); } catch { /* storage blocked */ }
  };
  return [open && free, close];
}

const Row = ({ k, v, bold }: { k: string; v: string; bold?: boolean }) => (
  <div className={`flex justify-between py-2 ${bold ? "text-base font-bold" : "text-sm"}`}><span className={bold ? "" : "text-muted-foreground"}>{k}</span><span>{v}</span></div>
);

/** Customer: "Your bill is ready" popup with cans, app fee and the amount to pay. */
export function CustomerBillPopup({ invoiceId }: { invoiceId: string | null | undefined }) {
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ["bill-popup", invoiceId],
    enabled: Boolean(invoiceId),
    queryFn: async () => {
      const { data, error } = await supabase.from("invoices")
        .select("id, invoice_number, billing_period_start, total_quantity, current_charges, platform_fee, previous_balance, amount_due, amount_paid, due_date, status")
        .eq("id", invoiceId!).maybeSingle();
      if (error) throw error;
      return data as Pick<Invoice, "id" | "invoice_number" | "billing_period_start" | "total_quantity" | "current_charges" | "platform_fee" | "previous_balance" | "amount_due" | "amount_paid" | "due_date" | "status"> | null;
    },
  });
  const b = q.data;
  const left = b ? Number(b.amount_due) - Number(b.amount_paid) : 0;
  const pending = Boolean(b && b.status !== "paid" && left > 0);
  const [open, close] = useOncePerDay(pending && b ? `wd-bill-popup:${b.id}` : null);
  if (!b || !pending || !open) return null;
  const fee = Number(b.platform_fee);
  const water = Number(b.current_charges) - fee;
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent title={tr("Your bill is ready")} description={tr("{month} bill · {no}", { month: formatDate(b.billing_period_start, "MMM yyyy"), no: b.invoice_number })}>
        <div data-testid="bill-popup" className="divide-y">
          <Row k={tr("Water ({n} cans)", { n: b.total_quantity })} v={formatMoney(water)} />
          {fee > 0 && <Row k={tr("Waterdrop app fee")} v={formatMoney(fee)} />}
          {Number(b.previous_balance) > 0 && <Row k={tr("Earlier balance")} v={formatMoney(b.previous_balance)} />}
          {Number(b.amount_paid) > 0 && <Row k={tr("Already paid")} v={`− ${formatMoney(b.amount_paid)}`} />}
          <Row k={tr("To pay")} v={formatMoney(left)} bold />
        </div>
        <p className={`mt-2 flex items-center gap-1.5 text-sm ${b.status === "overdue" ? "font-semibold text-red-700" : "text-muted-foreground"}`}>
          <CalendarClock className="h-4 w-4" />
          {b.status === "overdue" ? tr("Overdue since {date}", { date: formatDate(b.due_date, "d MMM") }) : tr("Pay by {date}", { date: formatDate(b.due_date, "d MMM") })}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={close}>{tr("Later")}</Button>
          <Button onClick={() => { close(); nav("/app/bills?pay=1"); }}>{tr("Pay now")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Supplier owner/manager: popup when their Waterdrop bill is unpaid. */
export function SupplierBillPopup() {
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ["platform-invoices", "popup"],
    queryFn: async () => {
      const { data, error } = await supabase.from("platform_invoices").select("*").eq("status", "unpaid").order("month", { ascending: false }).limit(1);
      if (error) throw error;
      return (data?.[0] ?? null) as PlatformInvoice | null;
    },
  });
  const b = q.data;
  const [open, close] = useOncePerDay(b ? `wd-platform-popup:${b.id}` : null);
  if (!b || !open) return null;
  const today = new Date().toISOString().slice(0, 10);
  const late = b.due_date < today;
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent title="Your Waterdrop bill is ready" description={`${formatDate(b.month, "MMM yyyy")} · ${b.invoice_number}`}>
        <div data-testid="platform-bill-popup" className="divide-y">
          <Row k={b.plan ? `Your plan (Plan ${b.plan}, ${b.customers ?? 0} customers)` : "Your plan"} v={formatMoney(b.subscription_fee)} />
          {Number(b.store_fee ?? 0) + Number(b.company_fee ?? 0) > 0 && <Row k={`Stores & companies (${(b.stores ?? 0) + (b.companies ?? 0)})`} v={formatMoney(Number(b.store_fee ?? 0) + Number(b.company_fee ?? 0))} />}
          {Number(b.customer_fees) > 0 && <Row k="Customer app fees collected" v={formatMoney(b.customer_fees)} />}
          {Number(b.carried_forward ?? 0) > 0 && <Row k="Unpaid from earlier bills" v={formatMoney(Number(b.carried_forward))} />}
          {gstRows(b).map(([k, v]) => <Row key={k} k={k} v={formatMoney(v)} />)}
          <Row k="To pay" v={formatMoney(b.total)} bold />
        </div>
        <p className={`mt-2 flex items-center gap-1.5 text-sm ${late ? "font-semibold text-red-700" : "text-muted-foreground"}`}>
          <CalendarClock className="h-4 w-4" />{late ? `Overdue since ${formatDate(b.due_date, "d MMM")} · last date ${formatDate(lastDate(b.due_date), "d MMM")}` : `Pay by ${formatDate(b.due_date, "d MMM")} · last date ${formatDate(lastDate(b.due_date), "d MMM")}`}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={close}>Later</Button>
          <Button onClick={() => { close(); nav("/supplier/waterdrop-bill"); }}>Pay now</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const lastDate = (d: string) => { const t = new Date(`${d.slice(0, 10)}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + 5); return t.toISOString().slice(0, 10); };
