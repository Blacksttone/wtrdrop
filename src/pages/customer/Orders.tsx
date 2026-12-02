import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Package, Truck } from "lucide-react";
import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { branchLabel, useAuth, useCustomer } from "@/auth/AuthProvider";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { Customer } from "@/types/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { StatusBadge } from "@/components/water/StatusBadge";
import { AdvanceBanner, CustomerBillBanner } from "@/components/water/BillHold";
import { useProducts } from "@/lib/products";
import { Minus, Plus } from "lucide-react";
import { PageTour } from "@/components/tour/PageTour";
import { TOURS } from "@/components/tour/tours";
import { AutoRefillCard } from "./AutoRefill";
import { canCustomerCancel, ORDER_STEPS, type OrderStatus } from "@/lib/domain/orders";
import { formatDate, timeAgo, titleCase, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { useCustomerOrders, useCustomerSummary } from "@/lib/queries";
import { rpc } from "@/lib/supabase";
import { cn } from "@/lib/utils";

/** Cans sent with a refill request: the customer's usual order, so they never have to pick a number. */
export function usualRefill(lastOrderQty: number | null | undefined, recommended: number | null | undefined): number {
  return Math.max(1, Math.min(1000, lastOrderQty || recommended || 2));
}

/** One-tap refill request. The supplier brings the usual cans; billing uses what is actually delivered. */
export function NewOrder() {
  const active = useCustomer();
  const { customers, accounts } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  // Every branch / home the person may order for (all accounts).
  const branches = React.useMemo(() => {
    const list = customers.filter((c) => c.status === "active" && !c.blocked_at);
    return list.length ? list : [active];
  }, [customers, active]);
  const [branchId, setBranchId] = React.useState(() => params.get("branch") ?? active.id);
  const customer = branches.find((b) => b.id === branchId) ?? active;
  const summary = useCustomerSummary(customer.id);
  const p = summary.data?.prediction;
  const today = p?.today ?? todayISO();
  const [date, setDate] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const products = useProducts(customer.supplier_id);
  const [cases, setCases] = React.useState<Record<string, number>>({});
  const qty = usualRefill(summary.data?.latest_order?.quantity, p?.recommended_order_quantity);
  const when = date ?? today;
  const instructions = notes ?? customer.delivery_instructions ?? "";
  const label = (c: Customer) => branchLabel(c, accounts.length > 1 ? accounts.find((a) => a.id === c.account_id) : null);

  const place = useAction(
    async () => {
      const o = await rpc<{ id: string }>("place_order", { p_customer_id: customer.id, p_quantity: qty, p_requested_delivery_date: when, p_delivery_instructions: instructions || null, p_is_bulk: false });
      const items = Object.entries(cases).filter(([, n]) => n > 0).map(([product_id, quantity]) => ({ product_id, quantity }));
      if (items.length) await rpc("set_order_items", { p_order_id: o.id, p_items: items });
      return o;
    },
    { success: "Refill request sent! Your supplier has been notified.", onSuccess: () => { setConfirming(false); qc.invalidateQueries(); navigate("/app/orders"); } },
  );

  const picker = branches.length > 1 && (
    <div className="space-y-2" data-tour="order-branch">
      <p className="text-sm font-medium">Which branch needs water?</p>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Branch">
        {branches.map((b) => (
          <button key={b.id} type="button" role="radio" aria-checked={b.id === customer.id} onClick={() => { setBranchId(b.id); setNotes(null); setCases({}); }}
            className={cn("rounded-xl border-2 p-3 text-left text-sm", b.id === customer.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
            <p className="font-semibold">{label(b)}</p>
            <p className="line-clamp-2 text-xs text-muted-foreground">{b.address}</p>
          </button>
        ))}
      </div>
    </div>
  );

  if (customer.advance_due && !customer.advance_paid_at && !customer.advance_waived) {
    return <div className="space-y-4"><PageHeader title="Request water" />{picker}<AdvanceBanner amount={Number(customer.advance_due)} /></div>;
  }
  if (customer.payment_hold_at) {
    return (
      <div className="space-y-4">
        <PageHeader title="Request water" />
        {picker}
        <CustomerBillBanner onHold amount={Math.max(Number(summary.data?.outstanding_balance ?? 0), 0)} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Request water" description="Your supplier will bring your water cans and confirm the delivery." />
      <PageTour id="customer-order" steps={TOURS["customer-order"]} />
      <Card>
        <CardContent className="space-y-6 p-5">
          {picker}
          <div data-tour="order-qty" className="flex flex-col items-center gap-2 rounded-2xl bg-secondary p-5 text-center">
            <Truck className="h-10 w-10 text-primary" />
            <p className="text-lg font-bold">Refill request{branches.length > 1 ? ` · ${label(customer)}` : ""}</p>
            <p className="text-sm text-muted-foreground">
              {p?.stock_confirmed ? <>You have <b className="text-foreground">{p.current_stock}</b> full can{p.current_stock === 1 ? "" : "s"} now. </> : null}
              No need to choose a number. Your supplier brings your usual cans.
            </p>
          </div>

          <div className="rounded-xl border p-3 text-sm">
            <p className="text-xs font-medium text-muted-foreground">Delivery address</p>
            <p className="font-medium">{customer.address}</p>
            <Link to="/app/settings" className="text-xs text-primary underline">Change address in Settings</Link>
          </div>

          {!!products.data?.length && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Bottle cases (optional)</p>
              {products.data.map((pr) => (
                <div key={pr.id} className="flex items-center gap-3 rounded-xl border p-3">
                  <div className="flex-1 text-sm"><p className="font-semibold">{pr.name}</p><p className="text-xs text-muted-foreground">{pr.bottles_per_case} bottles · ₹{pr.price} a case</p></div>
                  <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-full" aria-label={`Fewer ${pr.name}`} onClick={() => setCases({ ...cases, [pr.id]: Math.max(0, (cases[pr.id] ?? 0) - 1) })}><Minus /></Button>
                  <span className="w-6 text-center font-bold tabular-nums" aria-live="polite">{cases[pr.id] ?? 0}</span>
                  <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-full" aria-label={`More ${pr.name}`} onClick={() => setCases({ ...cases, [pr.id]: Math.min(1000, (cases[pr.id] ?? 0) + 1) })}><Plus /></Button>
                </div>
              ))}
            </div>
          )}

          <div data-tour="order-date" className="grid gap-4 sm:grid-cols-2">
            <Field label="Delivery date" htmlFor="date" hint={when === today ? "Today" : formatDate(when, "EEE, d MMM")}>
              <Input id="date" type="date" min={today} value={when} onChange={(e) => setDate(e.target.value || today)} />
            </Field>
            <Field label="Delivery instructions" htmlFor="notes">
              <Input id="notes" maxLength={500} value={instructions} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Leave at the gate" />
            </Field>
          </div>

          <Button data-tour="order-send" size="xl" className="w-full" disabled={summary.isLoading} onClick={() => setConfirming(true)}>
            <Truck /> Send refill request
          </Button>
          <p className="text-center text-xs text-muted-foreground">You pay only for the cans actually delivered.</p>
        </CardContent>
      </Card>
      {confirming && (
        <Dialog open onOpenChange={(o) => !o && setConfirming(false)}>
          <DialogContent title="Send this refill request?" description="Please check where the water should go.">
            <div className="space-y-3 text-sm">
              <div className="rounded-xl bg-secondary p-3">
                {branches.length > 1 && <p className="text-xs font-medium text-muted-foreground">Branch</p>}
                <p className="text-base font-bold">{label(customer)}</p>
                <p>{customer.address}</p>
              </div>
              <p>Delivery: <b>{when === today ? "Today" : formatDate(when, "EEE, d MMM")}</b>{instructions ? <> · {instructions}</> : null}</p>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setConfirming(false)}>{branches.length > 1 ? "Change branch" : "Back"}</Button>
                <Button className="flex-1" loading={place.isPending} onClick={() => place.mutate(undefined)}><Check /> Yes, send</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function Tracker({ status }: { status: OrderStatus }) {
  if (status === "cancelled" || status === "rejected") return null;
  const idx = ORDER_STEPS.indexOf(status);
  return (
    <ol className="mt-3 grid grid-cols-5 gap-1" aria-label="Order progress">
      {ORDER_STEPS.map((s, i) => (
        <li key={s} className="flex flex-col items-center gap-1 text-center">
          <span className={cn("flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold", i <= idx ? "bg-primary text-white" : "bg-muted text-muted-foreground")}>
            {i < idx ? <Check className="h-3 w-3" /> : i + 1}
          </span>
          <span className={cn("text-[10px] leading-tight", i <= idx ? "font-semibold text-foreground" : "text-muted-foreground")}>{titleCase(s)}</span>
        </li>
      ))}
    </ol>
  );
}

export function OrdersList() {
  const customer = useCustomer();
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useCustomerOrders(customer.id);
  const cancel = useAction((id: string) => rpc("cancel_order", { p_order_id: id, p_reason: "Cancelled by customer" }), {
    success: "Order cancelled", onSuccess: () => qc.invalidateQueries(),
  });
  return (
    <div>
      <PageHeader title="My orders" actions={<Button asChild><Link to="/app/order"><Truck /> Order Water</Link></Button>} />
      <div className="mb-4 flex gap-2"><Button variant="outline" size="sm" asChild><Link to="/app/deliveries"><Package /> Delivery history</Link></Button></div>
      <div className="mb-4"><AutoRefillCard customerId={customer.id} defaultQty={usualRefill(data?.[0]?.quantity, null)} /></div>
      {isLoading ? <LoadingState /> : error ? <ErrorState error={error} onRetry={refetch} /> : !data?.length ? (
        <EmptyState icon={Truck} title="No orders yet" description="Place your first order and track it here." action={<Button asChild><Link to="/app/order">Order Water</Link></Button>} />
      ) : (
        <div className="space-y-3">
          {data.map((o) => (
            <Card key={o.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-bold">{o.quantity} cans {o.is_bulk && <span className="ml-1 rounded bg-secondary px-1.5 py-0.5 text-xs text-primary">Bulk</span>}</p>
                    <p className="text-xs text-muted-foreground">Ordered {timeAgo(o.created_at)}</p>
                  </div>
                  <StatusBadge status={o.status} />
                </div>
                {(o.scheduled_date || o.requested_delivery_date) && (
                  <p className="mt-2 flex items-center gap-1 text-sm"><CalendarDays className="h-4 w-4 text-primary" />
                    {o.scheduled_date ? `Scheduled for ${formatDate(o.scheduled_date, "EEE, d MMM")}` : `Requested for ${formatDate(o.requested_delivery_date, "EEE, d MMM")}`}
                  </p>
                )}
                {o.status_reason && (o.status === "rejected" || o.status === "cancelled") && <p className="mt-2 text-sm text-muted-foreground">Reason: {o.status_reason}</p>}
                <Tracker status={o.status} />
                {o.status === "delivered" && <p className="mt-3 text-sm"><Link to="/app/deliveries" className="font-semibold text-primary">Confirm received cans →</Link></p>}
                {canCustomerCancel(o.status) && (
                  <Button variant="outline" size="sm" className="mt-3" loading={cancel.isPending && cancel.variables === o.id}
                    onClick={() => { if (confirm("Cancel this order?")) cancel.mutate(o.id); }}>Cancel order</Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

