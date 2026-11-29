import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, CalendarClock, Clock } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { addDaysISO, formatDate, formatMoney } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import type { Invoice } from "@/types/db";

/** Ordering pauses this many days after the due date (due 10th → paused on the 13th). */
export const HOLD_AFTER_DAYS = 3;

/** Customer: banner when the bill is overdue or ordering is paused. */
export function CustomerBillBanner({ onHold, amount, dueDate, status }: {
  onHold: boolean; amount: number; dueDate?: string | null; status?: string | null;
}) {
  if (onHold) {
    return (
      <Link to="/app/bills" className="flex items-start gap-3 rounded-2xl bg-red-50 p-4 text-red-900 ring-1 ring-red-200">
        <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-stock-critical" />
        <div className="flex-1 text-sm">
          <p className="font-semibold">Ordering paused: water bill unpaid</p>
          <p>Pay {formatMoney(amount)} to order water again. It opens as soon as the payment is done.</p>
          <span className="mt-2 inline-block rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white">Pay bill</span>
        </div>
      </Link>
    );
  }
  if (status === "overdue" && dueDate && amount > 0) {
    return (
      <Link to="/app/bills" className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-200">
        <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="text-sm">
          <p className="font-semibold">Water bill overdue: {formatMoney(amount)}</p>
          <p>It was due on {formatDate(dueDate, "d MMM")}. Pay before {formatDate(addDaysISO(dueDate, HOLD_AFTER_DAYS), "d MMM")} to keep ordering.</p>
        </div>
      </Link>
    );
  }
  return null;
}

/** Latest open bill of a customer (supplier side). */
export function useOpenInvoice(customerId: string) {
  return useQuery({
    queryKey: ["open-invoice", customerId],
    queryFn: async () => {
      const { data, error } = await supabase.from("invoices").select("*").eq("customer_id", customerId)
        .is("superseded_by", null).neq("status", "paid").order("generated_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data as Invoice | null;
    },
  });
}

/** Supplier: unpaid-bill status with a "Pay later" button. */
export function SupplierBillHold({ customerId, onHold, canManage }: { customerId: string; onHold: boolean; canManage: boolean }) {
  const qc = useQueryClient();
  const inv = useOpenInvoice(customerId);
  const payLater = useAction(() => rpc("grant_pay_later", { p_customer_id: customerId }), {
    success: "Done. They can order again; the amount goes to next month's bill.", onSuccess: () => qc.invalidateQueries(),
  });
  const i = inv.data;
  if (!i || (i.status !== "overdue" && !onHold)) return null;
  const left = Number(i.amount_due) - Number(i.amount_paid);
  if (i.pay_later_at) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
        <CalendarClock className="h-4 w-4" /> <span><b>Pay later</b> given on {formatDate(i.pay_later_at)}: {formatMoney(left)} will be added to next month's bill.</span>
      </p>
    );
  }
  return (
    <div className={`space-y-2 rounded-lg border p-3 text-sm ${onHold ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
      <p>
        <b>{onHold ? "Blocked: bill unpaid." : "Bill overdue."}</b> {formatMoney(left)} was due on {formatDate(i.due_date)}.{" "}
        {onHold ? "They cannot order until they pay." : `Ordering pauses on ${formatDate(addDaysISO(i.due_date, HOLD_AFTER_DAYS))}.`} Call them to pay.
      </p>
      {canManage && (
        <Button size="sm" variant="outline" loading={payLater.isPending} onClick={() => payLater.mutate(undefined)}>
          <CalendarClock /> Pay later: add to next month's bill
        </Button>
      )}
    </div>
  );
}

/** Customer: joining advance still to be paid to the supplier. */
export function AdvanceBanner({ amount }: { amount: number }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-sky-50 p-4 text-sky-900 ring-1 ring-sky-200">
      <Clock className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
      <div className="text-sm">
        <p className="font-semibold">Pay the joining advance to start ordering</p>
        <p>Your supplier asks new customers for a one-time advance of <b>{formatMoney(amount)}</b> (not refundable). Pay them in cash or UPI; they will mark it received and ordering opens.</p>
      </div>
    </div>
  );
}

/** Supplier: join advance pending → mark received or waive. */
export function SupplierAdvance({ customerId, amount, canManage }: { customerId: string; amount: number; canManage: boolean }) {
  const qc = useQueryClient();
  const settle = useAction((waive: boolean) => rpc("settle_join_advance", { p_customer_id: customerId, p_waive: waive }), {
    success: (_: unknown) => "Done. The customer can order now.", onSuccess: () => qc.invalidateQueries(),
  });
  return (
    <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
      <p><b>Join advance pending:</b> {formatMoney(amount)}. They cannot order until you mark it received.</p>
      {canManage && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={settle.isPending && settle.variables === false} onClick={() => settle.mutate(false)}>Advance received</Button>
          <Button size="sm" variant="outline" loading={settle.isPending && settle.variables === true} onClick={() => settle.mutate(true)}>Waive</Button>
        </div>
      )}
    </div>
  );
}
