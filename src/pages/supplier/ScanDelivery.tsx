import { avgFromPrediction, DeliveryCanSummary } from "@/components/water/DeliveryCanSummary";
import { useCustomerList } from "./dialogs";
import type { CustomerListRow } from "@/types/db";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, MapPin, Minus, Plus, QrCode, ScanLine, UserRound } from "lucide-react";
import * as React from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { useCansWithCustomer } from "@/components/water/CanControls";
import { errorMessage } from "@/lib/errors";
import { formatMoney, todayISO } from "@/lib/format";
import { useOrderItems, useProducts } from "@/lib/products";
import { rpc, supabase } from "@/lib/supabase";
import type { Customer, Delivery, Order } from "@/types/db";
import { ScanCustomer } from "./Profile";
import { CashField, saveCash } from "@/components/water/CashField";
import { isNetworkError, queueDelivery } from "@/lib/offline";
import { pl, tr } from "@/i18n";

const OPEN = ["pending", "accepted", "preparing", "out_for_delivery"];

/** − n + stepper with big touch targets (used at the customer's door). */
function Counter({ label, hint, value, onChange }: { label: string; hint?: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="rounded-2xl border p-4">
      <p className="text-sm font-semibold">{label}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-3 flex items-center justify-center gap-6">
        <Button type="button" variant="outline" size="icon" className="h-14 w-14 rounded-full" aria-label={`${label}: one less`} onClick={() => onChange(Math.max(0, value - 1))}><Minus /></Button>
        <span className="w-16 text-center text-5xl font-extrabold tabular-nums" aria-live="polite">{value}</span>
        <Button type="button" variant="outline" size="icon" className="h-14 w-14 rounded-full" aria-label={`${label}: one more`} onClick={() => onChange(Math.min(1000, value + 1))}><Plus /></Button>
      </div>
    </div>
  );
}

/** Opened by scanning the QR sticker at a customer's place: record full cans given and empty cans taken back. */
export default function ScanDelivery() {
  const { id = "" } = useParams();
  const location = useLocation();
  // Proof that this customer's QR was scanned (scanner or phone camera), not just a link tap.
  const [verified, setVerified] = React.useState((location.state as { scannedId?: string } | null)?.scannedId === id);
  React.useEffect(() => { setVerified((location.state as { scannedId?: string } | null)?.scannedId === id); }, [id, location.state]);
  const supplier = useSupplier();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const customer = useQuery({
    queryKey: ["customer", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("customers").select("*").eq("id", id).eq("supplier_id", supplier.id).maybeSingle();
      if (error) throw error;
      return data as Customer | null;
    },
  });
  const order = useQuery({
    queryKey: ["orders", "scan", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("orders").select("*").eq("customer_id", id).in("status", OPEN).order("created_at").limit(1).maybeSingle();
      if (error) throw error;
      return data as Order | null;
    },
  });
  const last = useQuery({
    queryKey: ["deliveries", "last", id],
    queryFn: async () => {
      const { data } = await supabase.from("deliveries").select("actual_quantity").eq("customer_id", id).neq("status", "cancelled").order("created_at", { ascending: false }).limit(1).maybeSingle();
      return (data as Pick<Delivery, "actual_quantity"> | null)?.actual_quantity ?? null;
    },
  });
  const cansOut = useCansWithCustomer(id);
  // First scan with the customer's sticker still to paste: ask "QR pasted?" once.
  const pasteQ = useQuery({
    queryKey: ["qr-paste-question", id],
    enabled: verified,
    queryFn: async () => {
      const r = await rpc<{ id: string | null } | null>("qr_paste_question", { p_customer_id: id }).catch(() => null);
      return r?.id ? r : null;
    },
  });
  const [pasteDone, setPasteDone] = React.useState(false);
  const [pasteBusy, setPasteBusy] = React.useState<"yes" | "no" | null>(null);
  const answerPaste = async (pasted: boolean) => {
    setPasteBusy(pasted ? "yes" : "no");
    try {
      await rpc("answer_qr_pasted", { p_customer_id: id, p_pasted: pasted });
      toast.success(pasted ? tr("QR sticker pasted — the customer is told") : tr("Saved: QR sticker still to paste"));
      qc.invalidateQueries({ queryKey: ["qr-sticker-orders"] });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPasteBusy(null);
      setPasteDone(true);
    }
  };
  const list = useCustomerList();
  const products = useProducts(supplier.id);
  const asked = useOrderItems(order.data ? [order.data.id] : []);
  const [full, setFull] = React.useState<number | null>(null);
  const [empty, setEmpty] = React.useState<number | null>(null);
  const [cases, setCases] = React.useState<Record<string, number>>({});
  const [busy, setBusy] = React.useState(false);
  const [cash, setCash] = React.useState("");
  const [done, setDone] = React.useState<{ full: number; empty: number; cash?: number } | null>(null);

  // Offline: the customer comes from the list kept on the phone.
  const offlineRow = !customer.data && !customer.isLoading ? list.data?.find((x: CustomerListRow) => x.id === id) : undefined;
  const c = React.useMemo(() => customer.data ?? (offlineRow ? ({
    id: offlineRow.id, customer_name: offlineRow.customer_name, address: offlineRow.address, branch_name: offlineRow.branch_name,
    phone: offlineRow.phone, weekly_required_cans: offlineRow.weekly_required_cans, user_id: offlineRow.has_app ? "app" : null,
    account_id: null, blocked_at: offlineRow.blocked ? "blocked" : null, payment_hold_at: offlineRow.payment_hold ? "hold" : null,
  } as unknown as Customer) : undefined), [customer.data, offlineRow]);
  // First real scan of this customer's sticker: from now on, deliveries for them go through the scan.
  const markedRef = React.useRef(false);
  React.useEffect(() => {
    if (!verified || !c || markedRef.current) return;
    markedRef.current = true;
    rpc("mark_customer_qr_verified", { p_customer_id: c.id }).then(() => qc.invalidateQueries({ queryKey: ["qr-verified"] })).catch(() => {});
  }, [verified, c, qc]);
  const suggested = order.data?.quantity ?? last.data ?? (c?.weekly_required_cans ? Math.max(1, Math.round(c.weekly_required_cans / 2)) : 2);
  const fullN = full ?? suggested;
  const emptyN = empty ?? Math.min(fullN, Math.max(cansOut.data ?? fullN, 0));
  const caseN = (pid: string) => cases[pid] ?? asked.data?.find((i) => i.product_id === pid)?.quantity ?? 0;

  const save = async () => {
    if (!c) return;
    setBusy(true);
    const o = order.data;
    const keepOffline = () => {
      queueDelivery({ customerId: c.id, customerName: c.customer_name, orderId: o?.id ?? null, expected: o?.quantity ?? fullN, full: fullN, empty: emptyN, cash: Number(cash) || 0, date: todayISO() });
      toast.success(tr("Saved on this phone — it is sent when the network is back"));
      setDone({ full: fullN, empty: emptyN, cash: Number(cash) || 0 });
    };
    if (!navigator.onLine) { keepOffline(); setBusy(false); return; }
    try {
      if (o?.status === "pending") {
        await rpc("update_order_status", { p_order_id: o.id, p_status: "accepted", p_scheduled_date: todayISO(), p_reason: null });
      }
      await rpc<Delivery>("record_delivery", {
        p_customer_id: c.id, p_expected_quantity: o?.quantity ?? fullN, p_actual_quantity: fullN, p_delivery_date: todayISO(),
        p_order_id: o?.id ?? null, p_notes: "Recorded by scanning the customer's QR", p_empty_cans: emptyN,
      });
      for (const p of products.data ?? []) {
        const n = caseN(p.id);
        if (n > 0) await rpc("record_product_sale", { p_customer_id: c.id, p_product_id: p.id, p_quantity: n, p_order_id: o?.id ?? null, p_date: todayISO() });
      }
      // The delivery is saved; a cash problem must not lose it.
      let paid = 0;
      try { paid = await saveCash(c.id, cash); } catch (e) { toast.error(`${tr("Delivery saved, but the cash was not:")} ${errorMessage(e)}`); }
      qc.invalidateQueries();
      setDone({ full: fullN, empty: emptyN, cash: paid });
    } catch (e) {
      if (isNetworkError(e)) keepOffline(); else toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (customer.isLoading || order.isLoading) return <LoadingState rows={3} />;
  if (customer.error && !c) return <ErrorState error={customer.error} onRetry={customer.refetch} />;
  if (!c) {
    return (
      <Card className="mx-auto max-w-md"><CardContent className="space-y-3 p-5 text-center">
        <p className="font-semibold">{tr("This QR is not one of your customers.")}</p>
        <ScanCustomer onOpen={(cid) => navigate(`/supplier/scan/${cid}`, { replace: true, state: { scannedId: cid } })} />
      </CardContent></Card>
    );
  }

  if (!verified && !done) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <Card><CardContent className="space-y-3 p-5 text-center">
          <ScanLine className="mx-auto h-12 w-12 text-primary" />
          <p className="text-lg font-bold">{tr("Scan")}{" "}{c.customer_name}{tr("'s QR sticker")}</p>
          <p className="flex items-start justify-center gap-1 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{c.address}</p>
          <p className="text-sm text-muted-foreground">{tr("At their place, scan the Waterdrop QR sticker to confirm the delivery. Then enter the full and empty cans.")}</p>
          <ScanCustomer label={tr("Scan QR to deliver")} size="xl" variant="default" className="w-full"
            onOpen={(cid) => (cid === c.id ? setVerified(true) : toast.error(tr("This QR belongs to another customer. Scan the sticker at this customer's place.")))} />
          <Button variant="ghost" className="w-full" onClick={() => navigate(-1)}>{tr("Back")}</Button>
        </CardContent></Card>
      </div>
    );
  }

  if (verified && !done && !pasteDone && pasteQ.isLoading) return <LoadingState rows={2} />;
  if (verified && !done && !pasteDone && pasteQ.data) {
    return (
      <div className="mx-auto max-w-md space-y-4" data-testid="qr-paste-confirm">
        <Card><CardContent className="space-y-4 p-6 text-center">
          <span className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-primary/10 text-primary">
            <QrCode className="h-11 w-11" />
            <CheckCircle2 className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-white text-stock-ok" />
          </span>
          <div>
            <p className="text-2xl font-extrabold">{c.customer_name}{c.branch_name ? ` · ${c.branch_name}` : ""}</p>
            <p className="mt-1 flex items-start justify-center gap-1 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{c.address}</p>
          </div>
          <p className="text-lg font-bold text-primary">{tr("QR sticker pasted successfully?")}</p>
          <p className="text-sm text-muted-foreground">{tr("Confirm that you pasted this customer's Waterdrop QR sticker where they keep their cans. We will tell them.")}</p>
          <Button size="xl" className="w-full" loading={pasteBusy === "yes"} disabled={pasteBusy !== null} onClick={() => answerPaste(true)} data-testid="qr-pasted-yes">
            <CheckCircle2 />{" "}{tr("Yes, pasted")}
          </Button>
          <Button variant="outline" className="w-full" loading={pasteBusy === "no"} disabled={pasteBusy !== null} onClick={() => answerPaste(false)} data-testid="qr-pasted-later">
            {tr("Not now — paste later")}
          </Button>
        </CardContent></Card>
      </div>
    );
  }

  if (done) {
    return (
      <div className="mx-auto max-w-md space-y-4 text-center">
        <CheckCircle2 className="mx-auto h-16 w-16 text-stock-ok" />
        <h1 className="text-2xl font-extrabold">{tr("Saved for")}{" "}{c.customer_name}</h1>
        <p className="text-muted-foreground"><b className="text-foreground">{done.full}</b>{" "}{tr("full can")}{pl(done.full)}{" "}{tr("given ·")}{" "}<b className="text-foreground">{done.empty}</b>{" "}{tr("empty taken back.")}{done.cash ? <> · <b className="text-foreground">₹{done.cash}</b>{" "}{tr("cash")}</> : null}
          {c.user_id || c.account_id ? tr(" The customer is asked to confirm in their app.") : ""}</p>
        <ScanCustomer onOpen={(cid) => navigate(`/supplier/scan/${cid}`, { replace: true, state: { scannedId: cid } })} label={tr("Scan next customer")} size="xl" variant="default" className="w-full" />
        <Button variant="outline" className="w-full" asChild><Link to="/supplier/orders"><ClipboardList />{" "}{tr("Back to orders")}</Link></Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <Card><CardContent className="space-y-1 p-4">
        <div className="flex items-start gap-2">
          <UserRound className="mt-0.5 h-5 w-5 text-primary" />
          <div className="flex-1">
            <p className="text-lg font-bold">{c.customer_name}{c.branch_name ? ` · ${c.branch_name}` : ""}</p>
            <p className="flex items-start gap-1 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{c.address}</p>
          </div>
          <Link to={`/supplier/customers/${c.id}`} className="text-sm font-semibold text-primary underline">{tr("Open")}</Link>
        </div>
        <p className="pt-1 text-sm">
          {order.data ? <>{tr("Order:")}{" "}<b>{order.data.quantity}{" "}{tr("cans")}</b>{order.data.status === "pending" ? tr(" (will be accepted now)") : ""}</> : tr("No open order. This is recorded as a direct delivery.")}
          {cansOut.data != null && <> · <b>{cansOut.data}</b>{" "}{tr("of your cans are there now")}</>}
        </p>
        {c.blocked_at && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{tr("This customer is blocked.")}</p>}
        {c.payment_hold_at && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{tr("Bill unpaid: ordering is paused for this customer.")}</p>}
      </CardContent></Card>

      <Counter label={tr("Full cans given")} hint={tr("Refilled cans you handed over")} value={fullN} onChange={(n) => { setFull(n); if (empty == null) setEmpty(null); }} />
      <Counter label={tr("Empty cans taken back")} hint={tr("Empty cans you collected for refilling")} value={emptyN} onChange={setEmpty} />
      {(() => {
        const row = list.data?.find((x: CustomerListRow) => x.id === c.id);
        return row ? (
          <DeliveryCanSummary fullNow={row.current_stock} stockConfirmed={row.stock_confirmed} cansOut={cansOut.data ?? row.cans_out}
            given={fullN} takenBack={emptyN} avgDaily={avgFromPrediction(row.current_stock, row.predicted_empty_date)} />
        ) : null;
      })()}
      {products.data?.map((p) => (
        <div key={p.id} className="flex items-center gap-3 rounded-2xl border p-3">
          <div className="flex-1 text-sm"><p className="font-semibold">{p.name}</p><p className="text-xs text-muted-foreground">{formatMoney(p.price)}{" "}{tr("a case")}</p></div>
          <Button type="button" variant="outline" size="icon" className="h-10 w-10 rounded-full" aria-label={`Fewer ${p.name}`} onClick={() => setCases({ ...cases, [p.id]: Math.max(0, caseN(p.id) - 1) })}><Minus /></Button>
          <span className="w-6 text-center font-bold tabular-nums">{caseN(p.id)}</span>
          <Button type="button" variant="outline" size="icon" className="h-10 w-10 rounded-full" aria-label={`More ${p.name}`} onClick={() => setCases({ ...cases, [p.id]: Math.min(1000, caseN(p.id) + 1) })}><Plus /></Button>
        </div>
      ))}

      <CashField value={cash} onChange={setCash} due={list.data?.find((x: CustomerListRow) => x.id === c.id)?.balance} />
      <Button size="xl" className="w-full" loading={busy} disabled={fullN === 0 && emptyN === 0} onClick={save}><CheckCircle2 />{" "}{tr("Save delivery")}</Button>
      <Button variant="ghost" className="w-full" onClick={() => navigate(-1)}><ScanLine />{" "}{tr("Cancel")}</Button>
    </div>
  );
}
