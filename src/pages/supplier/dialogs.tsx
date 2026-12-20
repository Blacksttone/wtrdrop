import { avgFromPrediction, DeliveryCanSummary } from "@/components/water/DeliveryCanSummary";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { formatDate, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc } from "@/lib/supabase";
import type { CustomerListRow, Delivery } from "@/types/db";
import { useSupplier } from "@/auth/AuthProvider";
import { useOrderItems, useProducts } from "@/lib/products";
import { CashField, saveCash } from "@/components/water/CashField";
import { isNetworkError, queueDelivery } from "@/lib/offline";
import { tr } from "@/i18n";
import { toast } from "sonner";

export const useCustomerList = () =>
  useQuery({ queryKey: ["supplier-customers"], queryFn: () => rpc<CustomerListRow[]>("list_supplier_customers") });

const useInvalidateAll = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
};

export function RecordDeliveryDialog({ onClose, customerId, order }: {
  onClose: () => void;
  customerId?: string;
  order?: { id: string; customer_id: string; quantity: number; status?: string };
}) {
  const customers = useCustomerList();
  const invalidate = useInvalidateAll();
  const [cid, setCid] = React.useState(order?.customer_id ?? customerId ?? "");
  const [expected, setExpected] = React.useState(String(order?.quantity ?? ""));
  const [actual, setActual] = React.useState(String(order?.quantity ?? ""));
  const [date, setDate] = React.useState(todayISO());
  const [notes, setNotes] = React.useState("");
  const [empty, setEmpty] = React.useState<string | null>(null); // null = same as delivered
  const [cash, setCash] = React.useState("");
  const emptyValue = empty ?? actual;
  const selected = customers.data?.find((c) => c.id === cid);
  const supplier = useSupplier();
  const products = useProducts(supplier.id);
  const asked = useOrderItems(order ? [order.id] : []);
  const [cases, setCases] = React.useState<Record<string, string>>({});
  const caseValue = (pid: string) => cases[pid] ?? String(asked.data?.find((i) => i.product_id === pid)?.quantity ?? "");
  const saveOffline = (): Delivery => {
    queueDelivery({
      customerId: cid, customerName: selected?.customer_name ?? "Customer", orderId: order?.id ?? null,
      expected: Number(expected), full: Number(actual), empty: Number(emptyValue) || 0, cash: Number(cash) || 0, date,
    });
    return { status: "offline" } as unknown as Delivery;
  };
  const save = useAction(
    async () => {
      if (!navigator.onLine) return saveOffline();
      const args = {
        p_customer_id: cid, p_expected_quantity: Number(expected), p_actual_quantity: Number(actual),
        p_delivery_date: date, p_order_id: order?.id ?? null, p_notes: notes || null,
      };
      let d: Delivery;
      try {
        // Delivering a still-pending order (from search or the route): accept it first, like the QR scan does.
        if (order?.status === "pending") {
          await rpc("update_order_status", { p_order_id: order.id, p_status: "accepted", p_scheduled_date: todayISO(), p_reason: null });
        }
        try {
          d = await rpc<Delivery>("record_delivery", { ...args, p_empty_cans: Number(emptyValue) || 0 });
        } catch (e) {
          // Server not yet updated with empty-can tracking: save the delivery without it.
          if ((e as { code?: string }).code !== "PGRST202") throw e;
          d = await rpc<Delivery>("record_delivery", args);
        }
      } catch (e) {
        if (isNetworkError(e)) return saveOffline();  // network dropped: keep it on the phone
        throw e;
      }
      for (const p of products.data ?? []) {
        const n = Number(caseValue(p.id));
        if (n > 0) await rpc("record_product_sale", { p_customer_id: cid, p_product_id: p.id, p_quantity: n, p_order_id: order?.id ?? null, p_date: date });
      }
      // The delivery is saved; a cash problem must not lose it.
      if ((d.status as string) === "offline") return d;
      try { const paid = await saveCash(cid, cash); if (paid) toast.success(`₹${paid} cash saved`); }
      catch (e) { toast.error(`Delivery saved, but the cash was not: ${(e as Error).message}`); }
      return d;
    },
    {
      success: (d) => ((d.status as string) === "offline" ? tr("Saved on this phone — it is sent when the network is back") : d.status === "confirmed" ? "Delivery recorded and confirmed (offline customer)" : "Delivery recorded — customer asked to confirm"),
      onSuccess: () => { invalidate(); onClose(); },
    },
  );
  const valid = cid && expected !== "" && actual !== "" && Number(expected) >= 0 && Number(actual) >= 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Record delivery" description="Stock updates only when the customer confirms the quantity they received.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(undefined); }}>
          <Field label="Customer" htmlFor="cust">
            <Select id="cust" required value={cid} disabled={Boolean(order)} onChange={(e) => setCid(e.target.value)}>
              <option value="">Select customer…</option>
              {customers.data?.filter((c) => c.status === "active").map((c) => (
                <option key={c.id} value={c.id}>{c.customer_name} — {c.address.slice(0, 30)} ({c.current_stock} in stock)</option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Expected quantity" htmlFor="exp" hint="What was ordered / planned"><Input id="exp" type="number" min={0} max={1000} required value={expected} onChange={(e) => setExpected(e.target.value)} /></Field>
            <Field label="Actually delivered" htmlFor="act" hint="Full cans handed over"><Input id="act" type="number" min={0} max={1000} required value={actual} onChange={(e) => setActual(e.target.value)} /></Field>
          </div>
          <Field label="Empty cans taken back" htmlFor="emp" hint={selected ? `${selected.cans_out} of your cans are with this customer now` : "Empty cans collected for refilling"}>
            <Input id="emp" type="number" inputMode="numeric" min={0} max={1000} value={emptyValue} onChange={(e) => setEmpty(e.target.value)} />
          </Field>
          {selected && Number(actual) >= 0 && (
            <DeliveryCanSummary fullNow={selected.current_stock} stockConfirmed={selected.stock_confirmed} cansOut={selected.cans_out}
              given={Number(actual) || 0} takenBack={Number(emptyValue) || 0} avgDaily={avgFromPrediction(selected.current_stock, selected.predicted_empty_date)} />
          )}
          {!!products.data?.length && (
            <div className="grid grid-cols-2 gap-3">
              {products.data.map((p) => (
                <Field key={p.id} label={p.name} htmlFor={`case-${p.code}`} hint={`₹${p.price} a case · ${p.bottles_per_case} bottles`}>
                  <Input id={`case-${p.code}`} type="number" inputMode="numeric" min={0} max={1000} placeholder="0" value={caseValue(p.id)}
                    onChange={(e) => setCases({ ...cases, [p.id]: e.target.value })} />
                </Field>
              ))}
            </div>
          )}
          {date === todayISO() && <CashField value={cash} onChange={setCash} due={selected?.balance} />}
          <Field label="Delivery date" htmlFor="dd"><Input id="dd" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Notes (optional)" htmlFor="nt"><Input id="nt" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          {selected && !selected.has_app && <p className="rounded-lg bg-secondary p-3 text-xs">{selected.customer_name} has no app account, so this delivery will be confirmed on their behalf and flagged as supplier-confirmed.</p>}
          {Number(actual) < Number(expected) && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Delivering {Number(expected) - Number(actual)} fewer than expected — this will appear in your accuracy report.</p>}
          <Button type="submit" className="w-full" disabled={!valid} loading={save.isPending}>Save delivery</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AdjustDeliveryDialog({ delivery, onClose }: { delivery: Delivery; onClose: () => void }) {
  const invalidate = useInvalidateAll();
  const current = (delivery.confirmed_quantity ?? 0) + delivery.adjusted_quantity;
  const [qty, setQty] = React.useState(String(current));
  const [reason, setReason] = React.useState("");
  const save = useAction(() => rpc("adjust_delivery", { p_delivery_id: delivery.id, p_new_quantity: Number(qty), p_reason: reason }), {
    success: "Adjustment recorded", onSuccess: () => { invalidate(); onClose(); },
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Correct confirmed delivery" description={`${formatDate(delivery.delivery_date)} · currently ${current} cans. The original record is kept; an adjustment entry is added and billed in the next cycle.`}>
        <div className="space-y-4">
          <Field label="Correct quantity" htmlFor="q"><Input id="q" type="number" min={0} max={1000} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label="Reason (required)" htmlFor="r"><Textarea id="r" required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Button className="w-full" disabled={reason.trim().length < 3 || Number(qty) === current} loading={save.isPending} onClick={() => save.mutate(undefined)}>Save adjustment</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RecordPaymentDialog({ onClose, customerId }: { onClose: () => void; customerId?: string }) {
  const customers = useCustomerList();
  const invalidate = useInvalidateAll();
  const [cid, setCid] = React.useState(customerId ?? "");
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState("cash");
  const [ref, setRef] = React.useState("");
  const [date, setDate] = React.useState(todayISO());
  const balance = customers.data?.find((c) => c.id === cid)?.balance;
  const save = useAction(
    () => rpc("record_payment", { p_customer_id: cid, p_amount: Number(amount), p_method: method, p_reference: ref || null, p_payment_date: date }),
    { success: "Payment recorded", onSuccess: () => { invalidate(); onClose(); } },
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Record payment received">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
          <Field label="Customer" htmlFor="pc">
            <Select id="pc" required value={cid} onChange={(e) => setCid(e.target.value)}>
              <option value="">Select customer…</option>
              {customers.data?.map((c) => <option key={c.id} value={c.id}>{c.customer_name} (balance ₹{Number(c.balance).toFixed(2)})</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)" htmlFor="pa" hint={balance != null ? `Outstanding ₹${Number(balance).toFixed(2)}` : undefined}>
              <Input id="pa" type="number" min={0.01} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Field label="Method" htmlFor="pm">
              <Select id="pm" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option>
              </Select>
            </Field>
            <Field label="Reference" htmlFor="pr"><Input id="pr" value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
            <Field label="Date" htmlFor="pd"><Input id="pd" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          <Button type="submit" className="w-full" disabled={!cid || !(Number(amount) > 0)} loading={save.isPending}>Save payment</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function StockMovementDialog({ customerId, onClose }: { customerId: string; onClose: () => void }) {
  const invalidate = useInvalidateAll();
  const [type, setType] = React.useState<"return" | "damage" | "adjustment">("return");
  const [qty, setQty] = React.useState("");
  const [reason, setReason] = React.useState("");
  const save = useAction(() => rpc("record_stock_movement", { p_customer_id: customerId, p_type: type, p_quantity: Number(qty), p_reason: reason }), {
    success: "Stock movement recorded", onSuccess: () => { invalidate(); onClose(); },
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Record stock movement" description="Returned full cans, damaged cans, or a manual correction. Every movement is logged with your reason.">
        <div className="space-y-4">
          <Field label="Type" htmlFor="t">
            <Select id="t" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              <option value="return">Return (full cans taken back)</option>
              <option value="damage">Damaged / unusable cans</option>
              <option value="adjustment">Manual adjustment (+/−)</option>
            </Select>
          </Field>
          <Field label={type === "adjustment" ? "Change in cans (use − to reduce)" : "Cans"} htmlFor="q"><Input id="q" type="number" min={type === "adjustment" ? -1000 : 1} max={1000} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label="Reason" htmlFor="r"><Textarea id="r" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Button className="w-full" disabled={!Number(qty) || reason.trim().length < 3} loading={save.isPending} onClick={() => save.mutate(undefined)}>Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CreditNoteDialog({ customerId, onClose }: { customerId: string; onClose: () => void }) {
  const invalidate = useInvalidateAll();
  const [amount, setAmount] = React.useState("");
  const [reason, setReason] = React.useState("");
  const save = useAction(() => rpc("issue_credit_note", { p_customer_id: customerId, p_amount: Number(amount), p_reason: reason }), {
    success: "Credit note issued", onSuccess: () => { invalidate(); onClose(); },
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Issue credit note" description="Finalized bills are never edited. A credit reduces the customer's balance and appears on the next bill.">
        <div className="space-y-4">
          <Field label="Amount (₹)" htmlFor="ca"><Input id="ca" type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Reason" htmlFor="cr"><Textarea id="cr" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Button className="w-full" disabled={!(Number(amount) > 0) || reason.trim().length < 3} loading={save.isPending} onClick={() => save.mutate(undefined)}>Issue credit</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
