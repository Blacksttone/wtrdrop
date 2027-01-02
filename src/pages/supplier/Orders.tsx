import { TrialBanner } from "@/components/water/TrialBanner";
import { TodayPlan } from "@/components/water/TodayPlan";
import { SupplierChecklist } from "@/components/water/SupplierChecklist";
import { RecordDeliveryDialog } from "./dialogs";
import { CustomerSearch } from "./CustomerSearch";
import { Avatar } from "@/components/ui/avatar";
import { orderedByText } from "@/lib/orderedBy";
import { SupplierBillPopup } from "@/components/water/BillPopup";
import { useQuery } from "@tanstack/react-query";
import { PageTour } from "@/components/tour/PageTour";
import { TOURS } from "@/components/tour/tours";
import { CalendarDays, ChevronRight, ClipboardList, CreditCard, Navigation, Phone } from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import { useAuth, useCanManage, useSupplier } from "@/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { StatusBadge } from "@/components/water/StatusBadge";
import { canRecordDelivery, nextSupplierStatuses, OPEN_STATUSES, type OrderStatus } from "@/lib/domain/orders";
import { formatDate, timeAgo, titleCase, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import type { Order } from "@/types/db";
import { useCustomerList } from "./dialogs";
import { sortByPriority } from "@/lib/domain/priority";
import { openExternal } from "@/lib/native";
import { directionsUrl } from "@/lib/location";
import { AlertTriangle, CheckCircle2, Droplet, MapPin, ScanLine } from "lucide-react";
import { toast } from "sonner";
import { DutyToggle } from "@/lib/duty";
import { firstWord, useTeam } from "@/lib/team";
import { itemsText, useOrderItems, useProducts } from "@/lib/products";
import { MoreHorizontal, UserRound } from "lucide-react";
import { cansWord, pl, tr } from "@/i18n";

const TABS = [
  { key: "open", label: "Open", statuses: OPEN_STATUSES },
  { key: "pending", label: "Pending", statuses: ["pending"] as OrderStatus[] },
  { key: "done", label: "Completed", statuses: ["delivered", "cancelled", "rejected"] as OrderStatus[] },
];

function StatusDialog({ order, to, onClose }: { order: Order; to: OrderStatus; onClose: () => void }) {
  const [date, setDate] = React.useState(order.scheduled_date ?? order.requested_delivery_date ?? todayISO());
  const [reason, setReason] = React.useState("");
  const needsReason = to === "rejected" || to === "cancelled";
  const save = useAction(() => rpc("update_order_status", { p_order_id: order.id, p_status: to, p_scheduled_date: to === "accepted" ? date : null, p_reason: reason || null }), {
    success: `Order ${titleCase(to).toLowerCase()}`, invalidate: [["orders"], ["supplier-dashboard"]], onSuccess: onClose,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`${titleCase(to)} order`} description={`${order.quantity} cans for ${order.customers?.customer_name}`}>
        <div className="space-y-4">
          {to === "accepted" && <Field label={tr("Scheduled delivery date")} htmlFor="sd"><Input id="sd" type="date" min={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>}
          {needsReason && <Field label={tr("Reason (shared with customer)")} htmlFor="rs"><Textarea id="rs" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
          <Button className="w-full" variant={needsReason ? "destructive" : "default"} disabled={to === "rejected" && reason.trim().length < 3} loading={save.isPending} onClick={() => save.mutate(undefined)}>
            {titleCase(to)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function SupplierOrders() {
  const supplier = useSupplier();
  const { profile, supplierRole } = useAuth();
  const [delivering, setDelivering] = React.useState<Order | null>(null);
  // Customers whose QR sticker has been scanned at least once: from then on, deliveries go through the scan.
  const qrScanned = useQuery({
    queryKey: ["qr-verified", supplier.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("customers").select("id").eq("supplier_id", supplier.id).not("qr_verified_at", "is", null);
      if (error) throw error;
      return (data ?? []).map((r) => r.id as string);  // a plain list: it is kept on the phone for offline use
    },
    select: (ids: string[]) => new Set(Array.isArray(ids) ? ids : []),
  });
  const canManage = useCanManage();
  const team = useTeam();
  const nameOf = (id?: string | null) => team.data?.find((m) => m.user_id === id)?.name;
  const [tab, setTab] = React.useState("open");
  const [mine, setMine] = React.useState(supplierRole === "delivery");
  const [action, setAction] = React.useState<{ order: Order; to: OrderStatus } | null>(null);
  const [moreFor, setMoreFor] = React.useState<string | null>(null);
  const statuses = TABS.find((t) => t.key === tab)!.statuses;
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["orders", "supplier", supplier.id, tab],
    queryFn: async () => {
      const { data, error } = await supabase.from("orders").select("*, customers(customer_name, address, phone, latitude, longitude, branch_name, customer_accounts(name, account_type))").eq("supplier_id", supplier.id).in("status", statuses)
        // Open work: first come, first served. Completed: newest first.
        .order("created_at", { ascending: tab !== "done" }).limit(300);
      if (error) throw error;
      return data as Order[];
    },
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });
  const customers = useCustomerList();
  const levelOf = React.useCallback((id: string) => customers.data?.find((c) => c.id === id)?.level, [customers.data]);
  const shown = React.useMemo(() => {
    const list = mine && tab !== "done" ? (data ?? []).filter((o) => o.assigned_to === profile?.id) : data ?? [];
    return tab === "done" ? list : sortByPriority(list, levelOf);
  }, [data, mine, tab, profile?.id, levelOf]);
  // Almost out of water but no order yet: show them on top so nobody runs dry.
  const runningOut = React.useMemo(() => {
    const open = new Set((data ?? []).map((o) => o.customer_id));
    return tab === "done" ? [] : (customers.data ?? []).filter((c) => c.level === "critical" && c.status === "active" && !c.blocked && !open.has(c.id));
  }, [customers.data, data, tab]);
  // "New order" alert when a new open order shows up for me (or for anyone, if I watch everyone).
  const seen = React.useRef<Set<string> | null>(null);
  React.useEffect(() => {
    if (tab === "done" || !data) return;
    const ids = new Set(shown.map((o) => o.id));
    if (seen.current) {
      const fresh = shown.filter((o) => !seen.current!.has(o.id));
      if (fresh.length) toast.success(fresh.length === 1 ? `New order: ${fresh[0].quantity} cans for ${fresh[0].customers?.customer_name}` : `${fresh.length} new orders`);
    }
    seen.current = ids;
  }, [shown, data, tab]);
  const items = useOrderItems(shown.map((o) => o.id));
  const products = useProducts(supplier.id, false);
  const reassign = useAction((v: { id: string; to: string }) => rpc("assign_order", { p_order_id: v.id, p_user_id: v.to }), {
    success: tr("Order assigned"), invalidate: [["orders"], ["supplier-team"]],
  });
  const quick = useAction((v: { id: string; to: OrderStatus }) => rpc("update_order_status", { p_order_id: v.id, p_status: v.to }), {
    success: tr("Order updated"), invalidate: [["orders"], ["supplier-dashboard"]],
  });

  return (
    <div>
      <SupplierBillPopup />
      <PageHeader title={tr("Orders")} />
      <CustomerSearch qrScanned={qrScanned.data} />
      {(supplierRole === "owner" || supplierRole === "manager") && <div className="mb-4"><TrialBanner role="supplier" /></div>}
      <SupplierChecklist />
      <TodayPlan />
      {supplier.owner_id === profile?.id && !supplier.billing_info?.upi_id?.trim() && (customers.data?.length ?? 0) > 1 && (
        <Link to="/supplier/settings?upi=1" className="mb-4 flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900" data-testid="receive-payments-nudge">
          <CreditCard className="h-4 w-4 shrink-0" />
          <p className="flex-1"><b>{tr("Add your UPI ID")}</b>{" · "}{tr("customers pay you in one tap")}</p>
          <ChevronRight className="h-4 w-4" />
        </Link>
      )}
      <PageTour id="supplier-orders" steps={TOURS["supplier-orders"]} />
      <div className="mb-4" data-tour="duty"><DutyToggle /></div>
      {runningOut.length > 0 && (
        <Card className="mb-4 border-red-200 bg-red-50/70">
          <CardContent className="space-y-2 p-4">
            <p className="flex items-center gap-2 font-semibold text-red-800"><AlertTriangle className="h-5 w-5" />{" "}{tr("Running out, no order yet (")}{runningOut.length})</p>
            <ul className="divide-y divide-red-100">
              {runningOut.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <Link to={`/supplier/customers/${c.id}`} className="font-semibold hover:underline">{c.customer_name}</Link>
                    <p className="text-xs text-red-800">{c.stock_confirmed ? `${c.current_stock} can${pl(c.current_stock)} left` : tr("Stock unknown")} · {c.address}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => openExternal(c.latitude != null && c.longitude != null
                    ? directionsUrl(c.latitude, c.longitude)
                    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}`)}><MapPin />{" "}{tr("Map")}</Button>
                  <Button size="sm" asChild><Link to={`/supplier/scan/${c.id}`}><ScanLine />{" "}{tr("Scan & deliver")}</Link></Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2" data-tour="order-tabs">
      <div className="inline-flex rounded-lg bg-muted p-1" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={cn("whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium", tab === t.key ? "bg-card shadow-sm" : "text-muted-foreground")}>{tr(t.label)}</button>
        ))}
      </div>
      {tab !== "done" && (
        <div className="inline-flex rounded-lg bg-muted p-1" role="tablist" aria-label={tr("Whose orders")}>
          {([[true, "Mine"], [false, "Everyone"]] as const).map(([v, label]) => (
            <button key={label} role="tab" aria-selected={mine === v} onClick={() => setMine(v)}
              className={cn("whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium", mine === v ? "bg-card shadow-sm" : "text-muted-foreground")}>{label}</button>
          ))}
        </div>
      )}
      </div>
      {isLoading ? <LoadingState /> : error ? <ErrorState error={error} onRetry={refetch} /> : !shown.length ? (
        <EmptyState icon={ClipboardList} title={mine && tab !== "done" ? tr("No orders for you right now") : tr("No orders here")} description={tr("New orders show up here by themselves.")} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((o, i) => (
            <Card key={o.id} className={tab === "done" ? undefined : levelOf(o.customer_id) === "critical" ? "ring-2 ring-red-400" : i === 0 ? "ring-2 ring-primary" : undefined}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    {tab !== "done" && (
                      <p className={cn("text-xs font-bold", levelOf(o.customer_id) === "critical" ? "text-stock-critical" : "text-primary")}>
                        #{i + 1}{levelOf(o.customer_id) === "critical" ? tr(" · Critical stock") : levelOf(o.customer_id) === "low" ? tr(" · Low stock") : ""}{i === 0 ? tr(" · do this first") : ""}
                      </p>
                    )}
                    <Link to={`/supplier/customers/${o.customer_id}`} className="mt-1 flex items-center gap-3" data-testid="order-customer">
                      <Avatar name={o.customers?.customer_name ?? "?"} src={customers.data?.find((x) => x.id === o.customer_id)?.avatar_url} className="h-9 w-9 shrink-0 text-xs" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold hover:underline">{o.customers?.customer_name}</p>
                        {(o.customers?.branch_name || o.customers?.customer_accounts?.name) && (
                          <p className="truncate text-xs text-muted-foreground">{[o.customers?.customer_accounts?.name, o.customers?.branch_name].filter(Boolean).join(" · ")}</p>
                        )}
                      </div>
                    </Link>
                    {orderedByText(o) && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-primary" data-testid="ordered-by"><UserRound className="h-3.5 w-3.5" />{orderedByText(o)}</p>}
                  </div>
                  <StatusBadge status={o.status} />
                </div>
                <div className="mt-2 flex items-start gap-2 text-sm" data-testid="order-address">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <p className="min-w-0 flex-1 break-words">{o.customers?.address || tr("No address added")}</p>
                  <div className="flex shrink-0 gap-1">
                    {o.customers?.phone && (
                      <Button size="icon" variant="outline" className="h-8 w-8" aria-label={tr("Call")} onClick={() => openExternal(`tel:${o.customers!.phone!.replace(/[^\d+]/g, "")}`)}><Phone className="h-4 w-4" /></Button>
                    )}
                    {o.customers?.latitude != null && o.customers?.longitude != null && (
                      <Button size="icon" variant="outline" className="h-8 w-8" aria-label={tr("Directions")}
                        onClick={() => openExternal(`https://www.google.com/maps/dir/?api=1&destination=${o.customers!.latitude},${o.customers!.longitude}`)}><Navigation className="h-4 w-4" /></Button>
                    )}
                  </div>
                </div>
                {tab !== "done" && (() => {
                  const c = customers.data?.find((x) => x.id === o.customer_id);
                  if (!c) return null;
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="order-stock">
                      <span className={cn("inline-flex items-center gap-1 font-semibold",
                        !c.stock_confirmed ? "text-muted-foreground" : c.level === "critical" ? "text-stock-critical" : c.level === "low" ? "text-stock-low" : "text-stock-ok")}>
                        <Droplet className="h-4 w-4" />
                        {c.stock_confirmed ? tr("Has {n} {cans} now", { n: c.current_stock, cans: cansWord(c.current_stock) }) : tr("Stock unknown")}
                      </span>
                      {c.stock_confirmed && c.predicted_empty_date && (
                        <span className="text-xs text-muted-foreground">{tr("Runs out {date}", { date: formatDate(c.predicted_empty_date, "EEE d MMM") })}</span>
                      )}
                      {c.cans_out > 0 && (
                        <span className="text-xs text-muted-foreground">{tr("{n} of your {cans} with them", { n: c.cans_out, cans: cansWord(c.cans_out) })}</span>
                      )}
                    </div>
                  );
                })()}
                <p className="mt-3 text-xl font-bold">{o.quantity}{" "}{tr("cans")}{" "}{o.is_bulk && <Badge>{tr("Bulk")}</Badge>}</p>
                {(() => { const its = items.data?.filter((i) => i.order_id === o.id) ?? []; return its.length ? <p className="text-sm font-semibold text-primary">+ {itemsText(its, products.data)}</p> : null; })()}
                <div className="mt-1 space-y-0.5 text-xs text-muted-foreground" data-testid="order-time">
                  <p className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />
                    {o.scheduled_date ? `Scheduled ${formatDate(o.scheduled_date, "EEE d MMM")}` : o.requested_delivery_date ? `Wants ${formatDate(o.requested_delivery_date, "EEE d MMM")}` : tr("Any day")}</p>
                  <p>{tr("Ordered")}{" "}{formatDate(o.created_at, "d MMM, h:mm a")}{" · "}{timeAgo(o.created_at)}</p>
                </div>
                {o.event_name && (
                  <div className="mt-2 space-y-0.5 rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-950">
                    <p className="font-semibold">🎉 {o.event_name}</p>
                    {o.event_address && <p className="text-xs">{tr("Deliver at:")}{" "}{o.event_address}</p>}
                    {o.contact_phone && (
                      <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline" onClick={() => openExternal(`tel:${o.contact_phone!.replace(/[^\d+]/g, "")}`)}>
                        <Phone className="h-3 w-3" />{" "}{tr("Call")}{" "}{o.contact_phone}
                      </button>
                    )}
                  </div>
                )}
                {o.delivery_instructions && <p className="mt-2 rounded-md bg-muted p-2 text-xs">{o.delivery_instructions}</p>}
                {tab !== "done" && (
                  <div className="mt-2 flex items-center gap-2 text-sm">
                    <UserRound className="h-4 w-4 text-muted-foreground" />
                    {canManage && team.data ? (
                      <Select aria-label={tr("Assigned to")} className="h-8 max-w-[12rem] py-0 text-sm" value={o.assigned_to ?? ""}
                        onChange={(e) => e.target.value && reassign.mutate({ id: o.id, to: e.target.value })}>
                        {!o.assigned_to && <option value="">{tr("Nobody yet")}</option>}
                        {team.data.map((m) => <option key={m.user_id} value={m.user_id}>{m.user_id === profile?.id ? tr("Me") : firstWord(m.name)}{m.on_duty ? tr(" · on duty") : ""}</option>)}
                      </Select>
                    ) : (
                      <span className={o.assigned_to === profile?.id ? "font-semibold text-primary" : "text-muted-foreground"}>
                        {o.assigned_to === profile?.id ? tr("Yours") : nameOf(o.assigned_to) ?? tr("Not assigned")}
                      </span>
                    )}
                  </div>
                )}
                {/* Buttons line by line: main action on its own row, then equal halves; other steps under "More". */}
                {(() => {
                  const canDeliver = canRecordDelivery(o.status) || o.status === "pending";
                  const noQr = canDeliver && qrScanned.data && !qrScanned.data.has(o.customer_id);
                  const accept = nextSupplierStatuses(o.status).includes("accepted");
                  const others = nextSupplierStatuses(o.status).filter((to) => to !== "accepted");
                  const statusBtn = (to: OrderStatus) => to === "rejected" || to === "cancelled"
                    ? <Button key={to} size="sm" variant="outline" className="w-full" onClick={() => setAction({ order: o, to })}>{titleCase(to)}</Button>
                    : <Button key={to} size="sm" variant="secondary" className="w-full" loading={quick.isPending && quick.variables?.id === o.id} onClick={() => quick.mutate({ id: o.id, to })}>{titleCase(to)}</Button>;
                  return (
                    <div className="mt-3 space-y-2">
                      {canDeliver && <Button variant="success" className="w-full" asChild><Link to={`/supplier/scan/${o.customer_id}`}><ScanLine />{" "}{tr("Scan & deliver")}</Link></Button>}
                      {(accept || noQr) && (
                        <div className="grid grid-cols-2 gap-2">
                          {accept && <Button size="sm" className={cn("w-full", !noQr && "col-span-2")} onClick={() => setAction({ order: o, to: "accepted" })}>{titleCase("accepted")}</Button>}
                          {noQr && <Button size="sm" variant="outline" className={cn("w-full", !accept && "col-span-2")} data-testid="delivered-no-qr" onClick={() => setDelivering(o)}><CheckCircle2 />{" "}{tr("Delivered")}</Button>}
                        </div>
                      )}
                      {others.length > 0 && (moreFor === o.id ? (
                        <div className="grid grid-cols-2 gap-2">{others.map(statusBtn)}</div>
                      ) : (
                        <button type="button" className="flex w-full items-center justify-center gap-1 py-1 text-xs text-muted-foreground" aria-label={tr("More actions")} aria-expanded={false} onClick={() => setMoreFor(o.id)}>
                          {tr("More")}<MoreHorizontal className="h-4 w-4" />
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {action && <StatusDialog order={action.order} to={action.to} onClose={() => setAction(null)} />}
      {delivering && <RecordDeliveryDialog order={{ id: delivering.id, customer_id: delivering.customer_id, quantity: delivering.quantity }} onClose={() => setDelivering(null)} />}
    </div>
  );
}
