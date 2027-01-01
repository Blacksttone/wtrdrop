import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Package, PartyPopper, Truck } from "lucide-react";
import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { branchLabel, useAuth, useCustomer } from "@/auth/AuthProvider";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { Customer } from "@/types/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { CallSupplierButton } from "@/components/water/SupplierContact";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { StatusBadge } from "@/components/water/StatusBadge";
import { AdvanceBanner, CustomerBillBanner } from "@/components/water/BillHold";
import { useProducts } from "@/lib/products";
import { Minus, Plus } from "lucide-react";
import { PageTour } from "@/components/tour/PageTour";
import { TOURS } from "@/components/tour/tours";
import { AutoRefillCard } from "./AutoRefill";
import { canCustomerCancel, ORDER_STEPS, type OrderStatus } from "@/lib/domain/orders";
import { formatDate, titleCase, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { useCustomerOrders, useCustomerSummary } from "@/lib/queries";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { pl, tr } from "@/i18n";
import { PhoneHintButton, useAutoPhoneHint } from "@/lib/phoneHint";

/** Cans sent with a refill request: the customer's weekly required cans (else last order, else 2), so they never pick a number. */
export function usualRefill(weeklyCans: number | null | undefined, lastOrderQty?: number | null, recommended?: number | null): number {
  return Math.max(1, Math.min(1000, weeklyCans || lastOrderQty || recommended || 2));
}

/** One-tap refill request. The supplier brings the usual cans; billing uses what is actually delivered. */
export function NewOrder() {
  const active = useCustomer();
  const { customers, accounts } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const bulk = params.get("bulk") === "1";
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
  const missing = useMissingDetails(customer);
  const products = useProducts(customer.supplier_id);
  const [cases, setCases] = React.useState<Record<string, number>>({});
  const qty = usualRefill(customer.weekly_required_cans || (customer.daily_consumption > 0 ? customer.daily_consumption * 7 : null), summary.data?.latest_order?.quantity, p?.recommended_order_quantity);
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
    { success: tr("Refill request sent! Your supplier has been notified."), onSuccess: () => { setConfirming(false); qc.invalidateQueries(); navigate("/app/orders"); } },
  );

  const picker = branches.length > 1 && (
    <div className="space-y-2" data-tour="order-branch">
      <p className="text-sm font-medium">{tr("Which branch needs water?")}</p>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={tr("Branch")}>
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
    return <div className="space-y-4"><PageHeader title={tr("Request water")} />{picker}<AdvanceBanner amount={Number(customer.advance_due)} /></div>;
  }
  if (customer.payment_hold_at) {
    return (
      <div className="space-y-4">
        <PageHeader title={tr("Request water")} />
        {picker}
        <CustomerBillBanner onHold amount={Math.max(Number(summary.data?.outstanding_balance ?? 0), 0)} />
      </div>
    );
  }

  const modeSwitch = (
    <div className="mb-4 grid grid-cols-2 rounded-xl bg-muted p-1" role="tablist" aria-label={tr("Order type")}>
      {([[false, "Refill"], [true, "Bulk for a function"]] as const).map(([b, text]) => (
        <button key={tr(text)} type="button" role="tab" aria-selected={bulk === b}
          onClick={() => { const n = new URLSearchParams(params); if (b) n.set("bulk", "1"); else n.delete("bulk"); setParams(n, { replace: true }); }}
          className={cn("rounded-lg px-3 py-2 text-sm font-semibold transition-colors", bulk === b ? "bg-card text-primary shadow-sm" : "text-muted-foreground")}>
          {text}
        </button>
      ))}
    </div>
  );

  if (bulk) {
    return (
      <div>
        <PageHeader title={tr("Bulk order")} description={tr("Many cans for a wedding, function, party or office event.")} />
        {modeSwitch}
        <BulkOrderForm customer={customer} picker={picker} placeName={branches.length > 1 ? label(customer) : null} today={today} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={tr("Request water")} description={tr("Your supplier will bring your water cans and confirm the delivery.")} />
      <PageTour id="customer-order" steps={TOURS["customer-order"]} />
      {modeSwitch}
      <Card>
        <CardContent className="space-y-6 p-5">
          {picker}
          <div data-tour="order-qty" className="flex flex-col items-center gap-2 rounded-2xl bg-secondary p-5 text-center">
            <Truck className="h-10 w-10 text-primary" />
            <p className="text-lg font-bold">{tr("Refill request")}{branches.length > 1 ? ` · ${label(customer)}` : ""}</p>
            <p className="text-sm text-muted-foreground">
              {p?.stock_confirmed ? <>{tr("You have")}{" "}<b className="text-foreground">{p.current_stock}</b>{" "}{tr("full can")}{pl(p.current_stock)}{" "}{tr("now.")}{" "}</> : null}
            </p>
            <p className="text-3xl font-extrabold tabular-nums" data-testid="refill-qty">{qty}{" "}<span className="text-base font-semibold text-muted-foreground">{qty === 1 ? tr("can") : tr("cans")}</span></p>
            <p className="text-xs text-muted-foreground">{customer.weekly_required_cans ? tr("Your weekly need. Change it in Settings.") : tr("Your usual cans. Set your weekly need in Settings.")}</p>
          </div>

          <div className="rounded-xl border p-3 text-sm">
            <p className="text-xs font-medium text-muted-foreground">{tr("Delivery address")}</p>
            <p className="font-medium">{customer.address}</p>
            <Link to="/app/settings" className="text-xs text-primary underline">{tr("Change address in Settings")}</Link>
          </div>

          {!!products.data?.length && (
            <div className="space-y-2">
              <p className="text-sm font-medium">{tr("Bottle cases (optional)")}</p>
              {products.data.map((pr) => (
                <div key={pr.id} className="flex items-center gap-3 rounded-xl border p-3">
                  <div className="flex-1 text-sm"><p className="font-semibold">{pr.name}</p><p className="text-xs text-muted-foreground">{pr.bottles_per_case}{" "}{tr("bottles · ₹")}{pr.price}{" "}{tr("a case")}</p></div>
                  <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-full" aria-label={`Fewer ${pr.name}`} onClick={() => setCases({ ...cases, [pr.id]: Math.max(0, (cases[pr.id] ?? 0) - 1) })}><Minus /></Button>
                  <span className="w-6 text-center font-bold tabular-nums" aria-live="polite">{cases[pr.id] ?? 0}</span>
                  <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-full" aria-label={`More ${pr.name}`} onClick={() => setCases({ ...cases, [pr.id]: Math.min(1000, (cases[pr.id] ?? 0) + 1) })}><Plus /></Button>
                </div>
              ))}
            </div>
          )}

          <div data-tour="order-date" className="grid gap-4 sm:grid-cols-2">
            <Field label={tr("Delivery date")} htmlFor="date" hint={when === today ? tr("Today") : formatDate(when, "EEE, d MMM")}>
              <Input id="date" type="date" min={today} value={when} onChange={(e) => setDate(e.target.value || today)} />
            </Field>
            <Field label={tr("Delivery instructions")} htmlFor="notes">
              <Input id="notes" maxLength={500} value={instructions} onChange={(e) => setNotes(e.target.value)} placeholder={tr("e.g. Leave at the gate")} />
            </Field>
          </div>

          <Button data-tour="order-send" size="xl" className="w-full" disabled={summary.isLoading} onClick={() => setConfirming(true)}>
            <Truck />{" "}{tr("Send refill request")}
          </Button>
          <p className="text-center text-xs text-muted-foreground">{tr("You pay only for the cans actually delivered.")}</p>
        </CardContent>
      </Card>
      {confirming && (
        <Dialog open onOpenChange={(o) => !o && setConfirming(false)}>
          <DialogContent title={missing.length ? tr("Complete your details") : tr("Send this refill request?")} description={missing.length ? undefined : tr("Please check where the water should go.")}>
            {missing.length ? <CompleteDetails customer={customer} /> : <div className="space-y-3 text-sm">
              <div className="rounded-xl bg-secondary p-3">
                {branches.length > 1 && <p className="text-xs font-medium text-muted-foreground">{tr("Branch")}</p>}
                <p className="text-base font-bold">{label(customer)}</p>
                <p>{customer.address}</p>
              </div>
              <p className="text-base"><b>{qty}{" "}{qty === 1 ? tr("can") : tr("cans")}</b></p>
              <p>{tr("Delivery:")}{" "}<b>{when === today ? tr("Today") : formatDate(when, "EEE, d MMM")}</b>{instructions ? <> · {instructions}</> : null}</p>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setConfirming(false)}>{branches.length > 1 ? tr("Change branch") : tr("Back")}</Button>
                <Button className="flex-1" loading={place.isPending} onClick={() => place.mutate(undefined)}><Check />{" "}{tr("Yes, send")}</Button>
              </div>
            </div>}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

const OCCASIONS = ["Wedding", "Function / party", "Office event", "Religious event", "Construction work", "Other"];
const QUICK = [10, 20, 50, 100];

/** Bulk order for an event: number of cans, what it is for, the day, where and whom to call. */
function BulkOrderForm({ customer, picker, placeName, today }: { customer: Customer; picker: React.ReactNode; placeName: string | null; today: string }) {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [qty, setQty] = React.useState(20);
  const [occasion, setOccasion] = React.useState(OCCASIONS[0]);
  const [other, setOther] = React.useState("");
  const [picked, setDate] = React.useState<string | null>(null);
  // The supplier's "today" (India time) can be a day ahead of the phone's clock around midnight.
  const date = picked && picked >= today ? picked : today;
  const [address, setAddress] = React.useState<string | null>(null);
  const [phone, setPhone] = React.useState(profile?.phone ?? customer.phone ?? "");
  const [notes, setNotes] = React.useState("");
  const missing = useMissingDetails(customer, false);
  const [confirming, setConfirming] = React.useState(false);
  const where = address ?? customer.address;
  const eventName = occasion === "Other" ? other.trim() : occasion;
  const price = customer.can_price ? Number(customer.can_price) : null;
  const place = useAction(() => rpc("place_bulk_order", {
    p_customer_id: customer.id, p_quantity: qty, p_date: date, p_event_name: eventName,
    p_event_address: where.trim(), p_contact_phone: phone.trim() || null, p_instructions: notes.trim() || null,
  }), { success: tr("Bulk order sent! Your supplier will call you to confirm."), onSuccess: () => { setConfirming(false); qc.invalidateQueries(); navigate("/app/orders"); } });
  const valid = qty >= 2 && qty <= 1000 && eventName.length > 0 && where.trim().length >= 5;

  return (
    <Card>
      <CardContent className="space-y-6 p-5">
        {picker}
        <div className="space-y-3 text-center">
          <p className="text-sm font-medium">{tr("How many cans?")}</p>
          <div className="flex items-center justify-center gap-4">
            <Button type="button" variant="outline" size="icon" className="h-12 w-12 rounded-full" aria-label={tr("Fewer cans")} onClick={() => setQty(Math.max(2, qty - 5))}><Minus /></Button>
            <Input aria-label={tr("Number of cans")} type="number" inputMode="numeric" min={2} max={1000} value={qty}
              onChange={(e) => setQty(Math.max(0, Math.min(1000, Number(e.target.value) || 0)))} className="h-14 w-28 text-center text-3xl font-extrabold" />
            <Button type="button" variant="outline" size="icon" className="h-12 w-12 rounded-full" aria-label={tr("More cans")} onClick={() => setQty(Math.min(1000, qty + 5))}><Plus /></Button>
          </div>
          <div className="flex justify-center gap-2">
            {QUICK.map((n) => (
              <button key={n} type="button" onClick={() => setQty(n)}
                className={cn("rounded-full border px-3 py-1 text-sm font-semibold", qty === n ? "border-primary bg-primary text-white" : "hover:border-primary/50")}>{n}</button>
            ))}
          </div>
          {price != null && qty >= 2 && <p className="text-xs text-muted-foreground">{tr("About ₹")}{(qty * price).toLocaleString("en-IN")}{" "}{tr("at ₹")}{price}{" "}{tr("a can. You pay only for cans delivered.")}</p>}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{tr("What is it for?")}</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tr("Occasion")}>
            {OCCASIONS.map((o) => (
              <button key={o} type="button" role="radio" aria-checked={occasion === o} onClick={() => setOccasion(o)}
                className={cn("rounded-full border-2 px-3 py-1.5 text-sm", occasion === o ? "border-primary bg-primary/5 font-semibold text-primary" : "border-border")}>{tr(o)}</button>
            ))}
          </div>
          {occasion === "Other" && <Input aria-label={tr("Occasion name")} maxLength={80} placeholder={tr("e.g. Temple festival")} value={other} onChange={(e) => setOther(e.target.value)} />}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Delivery day")} htmlFor="bdate" hint={date === today ? tr("Today") : formatDate(date, "EEE, d MMM")}>
            <Input id="bdate" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value || today)} />
          </Field>
          <Field label={tr("Contact number on the day")} htmlFor="bphone">
            <Input id="bphone" type="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
        </div>
        <Field label={tr("Where to deliver")} htmlFor="baddr" hint={tr("Change it if the function is at a hall or another place")}>
          <Textarea id="baddr" maxLength={300} value={where} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Field label={tr("Anything else? (optional)")} htmlFor="bnotes">
          <Input id="bnotes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tr("e.g. Deliver before 7 am, 2nd floor")} />
        </Field>

        <Button size="xl" className="w-full" disabled={!valid} onClick={() => setConfirming(true)}><Truck />{" "}{tr("Send bulk order")}</Button>
        <p className="text-center text-xs text-muted-foreground">{tr("Your supplier confirms availability and may call you.")}</p>
      </CardContent>
      {confirming && (
        <Dialog open onOpenChange={(o) => !o && setConfirming(false)}>
          <DialogContent title={missing.length ? tr("Complete your details") : tr("Send this bulk order?")} description={missing.length ? undefined : tr("Please check the details.")}>
            {missing.length ? <CompleteDetails customer={customer} needAddress={false} /> : <div className="space-y-3 text-sm">
              <div className="space-y-1 rounded-xl bg-secondary p-3">
                <p className="text-2xl font-extrabold">{qty}{" "}{tr("cans")}</p>
                <p><b>{eventName}</b> · {date === today ? tr("Today") : formatDate(date, "EEE, d MMM")}</p>
                {placeName && <p className="text-xs text-muted-foreground">{tr("For")}{" "}{placeName}</p>}
                <p>{where}</p>
                {phone && <p>{tr("Contact:")}{" "}{phone}</p>}
                {notes && <p className="text-muted-foreground">{notes}</p>}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setConfirming(false)}>{tr("Change")}</Button>
                <Button className="flex-1" loading={place.isPending} onClick={() => place.mutate(undefined)}><Check />{" "}{tr("Yes, send")}</Button>
              </div>
            </div>}
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}

function Tracker({ status }: { status: OrderStatus }) {
  if (status === "cancelled" || status === "rejected") return null;
  const idx = ORDER_STEPS.indexOf(status);
  return (
    <ol className="mt-3 grid grid-cols-5 gap-1" aria-label={tr("Order progress")}>
      {ORDER_STEPS.map((s, i) => (
        <li key={s} className="flex flex-col items-center gap-1 text-center">
          <span className={cn("flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold", i <= idx ? "bg-primary text-white" : "bg-muted text-muted-foreground")}>
            {i < idx ? <Check className="h-3 w-3" /> : i + 1}
          </span>
          <span className={cn("text-[10px] leading-tight", i <= idx ? "font-semibold text-foreground" : "text-muted-foreground")}>{tr(titleCase(s))}</span>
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
    success: tr("Order cancelled"), onSuccess: () => qc.invalidateQueries(),
  });
  return (
    <div>
      <PageHeader title={tr("My orders")} actions={<Button asChild><Link to="/app/order"><Truck />{" "}{tr("Order Water")}</Link></Button>} />
      <div className="mb-3 flex gap-2 text-sm">
        <Link to="/app/order?bulk=1" className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border bg-card py-2 font-medium"><PartyPopper className="h-4 w-4 text-muted-foreground" />{tr("Bulk order")}</Link>
        <Link to="/app/deliveries" className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border bg-card py-2 font-medium"><Package className="h-4 w-4 text-muted-foreground" />{tr("Delivery history")}</Link>
      </div>
      <div className="mb-4"><AutoRefillCard customerId={customer.id} defaultQty={usualRefill(customer.weekly_required_cans, data?.[0]?.quantity)} /></div>
      {isLoading ? <LoadingState /> : error ? <ErrorState error={error} onRetry={refetch} /> : !data?.length ? (
        <EmptyState icon={Truck} title={tr("No orders yet")} description={tr("Place your first order and track it here.")} action={<Button asChild><Link to="/app/order">{tr("Order Water")}</Link></Button>} />
      ) : (() => {
        const done = (st: OrderStatus) => ["delivered", "cancelled", "rejected"].includes(st);
        const active = data.filter((o) => !done(o.status));
        const past = data.filter((o) => done(o.status));
        return (
          <div className="space-y-3">
            {active.map((o) => (
              <Card key={o.id}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-bold">{o.quantity}{" "}{tr("cans")}{" "}{o.is_bulk && <span className="ml-1 rounded bg-secondary px-1.5 py-0.5 text-xs text-primary">{tr("Bulk")}</span>}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(o.created_at, "d MMM, h:mm a")}{o.ordered_by_name ? ` · ${o.ordered_by_name}` : !o.created_by ? ` · ${tr("automatic")}` : ""}</p>
                    </div>
                    <StatusBadge status={o.status} />
                  </div>
                  {(o.scheduled_date || o.requested_delivery_date) && (
                    <p className="mt-2 flex items-center gap-1 text-sm"><CalendarDays className="h-4 w-4 text-primary" />
                      {o.scheduled_date ? `Scheduled for ${formatDate(o.scheduled_date, "EEE, d MMM")}` : `Requested for ${formatDate(o.requested_delivery_date, "EEE, d MMM")}`}
                    </p>
                  )}
                  {o.event_name && (
                    <div className="mt-2 rounded-lg bg-secondary p-2 text-sm">
                      <p className="font-semibold">{o.event_name}</p>
                      {o.event_address && <p className="text-xs text-muted-foreground">{o.event_address}</p>}
                      {o.contact_phone && <p className="text-xs text-muted-foreground">{tr("Contact")}{" "}{o.contact_phone}</p>}
                    </div>
                  )}
                  <Tracker status={o.status} />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <CallSupplierButton supplierId={o.supplier_id} />
                    {canCustomerCancel(o.status) && (
                      <Button variant="ghost" size="sm" className="text-destructive" loading={cancel.isPending && cancel.variables === o.id}
                        onClick={() => { if (confirm(tr("Cancel this order?"))) cancel.mutate(o.id); }}>{tr("Cancel order")}</Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
            {past.length > 0 && (
              <div>
                <p className="mb-2 mt-5 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr("Past orders")}</p>
                <Card className="divide-y overflow-hidden">
                  {past.map((o) => (
                    <div key={o.id} className="flex items-center gap-3 p-3 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{o.quantity}{" "}{tr("cans")}{o.event_name ? <span className="font-normal text-muted-foreground"> · {o.event_name}</span> : null}</p>
                        <p className="truncate text-xs text-muted-foreground">{formatDate(o.scheduled_date ?? o.created_at, "d MMM")}
                          {o.status_reason && o.status !== "delivered" ? ` · ${o.status_reason}` : ""}</p>
                      </div>
                      <StatusBadge status={o.status} />
                    </div>
                  ))}
                </Card>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

/** A real place: at least 12 characters and two words, not a GST/PAN-like code. */
export function looksLikeAddress(a: string | null | undefined): boolean {
  const t = (a ?? "").trim();
  if (t.length < 12 || !/[\s,]/.test(t)) return false;
  return !/^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/i.test(t.replace(/\s+/g, ""));
}

/** Signed in with Google or skipped details: name, mobile and a full address are needed before ordering. */
export function useMissingDetails(customer: Customer, needAddress = true) {
  const { profile } = useAuth();
  const name = (profile?.full_name ?? "").trim();
  const missing: string[] = [];
  if (name.length < 2 || name.includes("@")) missing.push("name");
  if (!/^\+?[0-9 ]{7,16}$/.test((profile?.phone ?? customer.phone ?? "").trim())) missing.push("phone");
  if (needAddress && !looksLikeAddress(customer.address)) missing.push("address");
  return missing;
}

function CompleteDetails({ customer, needAddress = true }: { customer: Customer; needAddress?: boolean }) {
  const { profile, refresh } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = React.useState((profile?.full_name ?? "").includes("@") ? "" : profile?.full_name ?? "");
  const [phone, setPhone] = React.useState(profile?.phone ?? customer.phone ?? "");
  const [address, setAddress] = React.useState(customer.address ?? "");
  useAutoPhoneHint(phone, setPhone);
  const save = useAction(async () => {
    if (name.trim().length < 2) throw new Error(tr("Enter your name"));
    if (!/^\+?[0-9 ]{7,16}$/.test(phone.trim())) throw new Error(tr("Enter a valid mobile number"));
    if (needAddress && !looksLikeAddress(address)) throw new Error(tr("Enter your full address: door number, street and area"));
    const { error } = await supabase.from("profiles").update({ full_name: name.trim(), phone: phone.trim() }).eq("id", profile!.id);
    if (error) throw error;
    if ((needAddress && address.trim() !== (customer.address ?? "").trim()) || phone.trim() !== (customer.phone ?? "").trim()) {
      await rpc("update_my_customer_settings", { p_customer_id: customer.id, p_address: needAddress ? address.trim() : null, p_phone: phone.trim() });
    }
  }, { success: tr("Details saved"), onSuccess: async () => { await refresh(); qc.invalidateQueries(); } });
  return (
    <div className="space-y-3 text-sm" data-testid="complete-details">
      <p className="rounded-xl bg-amber-50 p-3 text-amber-900">{tr("Before your first order, please complete your details so the supplier can reach you and find your place.")}</p>
      <Field label={tr("Your name")} htmlFor="cd-name"><Input id="cd-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={tr("Mobile number")} htmlFor="cd-phone"><Input id="cd-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} /><PhoneHintButton onPick={setPhone} /></Field>
      {needAddress && (
        <Field label={tr("Full delivery address")} htmlFor="cd-addr" hint={tr("Door number, street, area, landmark")}>
          <Textarea id="cd-addr" autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
      )}
      <Button className="w-full" size="lg" loading={save.isPending} onClick={() => save.mutate(undefined)}><Check />{" "}{tr("Save and continue")}</Button>
    </div>
  );
}
