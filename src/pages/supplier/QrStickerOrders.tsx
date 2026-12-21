import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Check, MapPin, Package, Phone, QrCode } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth, useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { QrProgress } from "@/components/water/QrOrderButton";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { openExternal } from "@/lib/native";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

export type QrOrderStatus = "requested" | "accepted" | "preparing" | "printing" | "shipped" | "delivered" | "cancelled";
export type QrStickerOrder = {
  id: string; kind: "customer" | "supplier"; customer_id: string | null; status: QrOrderStatus; note: string | null;
  due_on: string | null; created_at: string; delivered_at: string | null;
  customers?: { customer_name: string; branch_name: string | null; address: string; phone: string | null } | null;
};
export const OPEN_QR: QrOrderStatus[] = ["requested", "accepted", "preparing", "printing", "shipped"];

export const QR_STATUS: Record<QrOrderStatus, { label: string; tone: string }> = {
  requested: { label: "Ordered", tone: "bg-amber-100 text-amber-900" },
  accepted: { label: "Accepted", tone: "bg-lime-100 text-lime-900" },
  preparing: { label: "Preparing", tone: "bg-cyan-100 text-cyan-900" },
  printing: { label: "Printing", tone: "bg-sky-100 text-sky-900" },
  shipped: { label: "Sent to supplier", tone: "bg-violet-100 text-violet-900" },
  delivered: { label: "Delivered", tone: "bg-emerald-100 text-emerald-800" },
  cancelled: { label: "Cancelled", tone: "bg-slate-100 text-slate-600" },
};
export const QrStatusPill = ({ status }: { status: QrOrderStatus }) => (
  <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", QR_STATUS[status].tone)}>{tr(QR_STATUS[status].label)}</span>
);

/** "Due 23 Jan", red when late or within 3 days. */
export function DueTag({ due, open }: { due: string | null; open: boolean }) {
  if (!due || !open) return null;
  const days = Math.round((new Date(due).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold", days < 0 ? "text-red-700" : days <= 3 ? "text-amber-700" : "text-muted-foreground")}>
      <CalendarClock className="h-3 w-3" />{days < 0 ? `${tr("Late")} · ${formatDate(due, "d MMM")}` : `${tr("Due")} ${formatDate(due, "d MMM")}`}
    </span>
  );
}

/** The supplier's QR orders (their board + their customers' stickers), open ones first. */
export function useQrStickerOrders() {
  const supplier = useSupplier();
  return useQuery({
    queryKey: ["qr-sticker-orders", supplier.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("qr_sticker_orders")
        .select("id, kind, customer_id, status, note, due_on, created_at, delivered_at, customers(customer_name, branch_name, address, phone)")
        .eq("supplier_id", supplier.id).order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      const rank = (s: QrOrderStatus) => (s === "shipped" ? 0 : s === "requested" || s === "accepted" || s === "preparing" || s === "printing" ? 1 : 2);
      return ((data ?? []) as unknown as QrStickerOrder[]).sort((a, b) => rank(a.status) - rank(b.status) || (a.due_on ?? "").localeCompare(b.due_on ?? ""));
    },
    refetchInterval: 60_000,
  });
}

/**
 * Supplier: Waterdrop prints every QR sticker and sends it to you; you paste customers' stickers at their homes.
 * Your own QR board's progress is on top. Waterdrop updates the status; you mark a sticker "Pasted at home"
 * (the first scan of the sticker does that too).
 */
export function QrStickerOrders() {
  const q = useQrStickerOrders();
  const { supplierRole } = useAuth();
  const pasted = useAction((id: string) => rpc("set_qr_sticker_status", { p_order_id: id, p_status: "delivered" }), {
    success: tr("Marked as pasted — the customer is told"), invalidate: [["qr-sticker-orders"]],
  });
  const reorderBoard = useAction(() => rpc("request_qr_board", { p_note: null }), { success: tr("QR board ordered"), invalidate: [["qr-sticker-orders"]] });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const board = q.data?.find((o) => o.kind === "supplier");
  const stickers = (q.data ?? []).filter((o) => o.kind === "customer");
  return (
    <div className="space-y-4" data-testid="qr-orders">
      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary" />
            <p className="flex-1 font-bold">{tr("Your QR board")}</p>
            {board && <DueTag due={board.due_on} open={OPEN_QR.includes(board.status)} />}
          </div>
          {board && board.status !== "cancelled" ? <QrProgress status={board.status} shippedLabel={tr("On the way")} doneLabel={tr("Delivered")} /> : <p className="text-sm text-muted-foreground">{tr("No QR board ordered.")}</p>}
          {supplierRole === "owner" && (!board || !OPEN_QR.includes(board.status)) && (
            <Button size="sm" variant="outline" loading={reorderBoard.isPending} onClick={() => reorderBoard.mutate(undefined)}><Package /> {tr("Order a new QR board")}</Button>
          )}
        </CardContent>
      </Card>
      <div>
        <p className="mb-1 font-bold">{tr("Customers' QR stickers")}</p>
        <p className="mb-3 text-sm text-muted-foreground">{tr("Waterdrop sends each sticker to you. Paste it where the customer keeps cans, then tap “Pasted”.")}</p>
        {!stickers.length ? <EmptyState icon={QrCode} title={tr("No QR stickers yet")} description={tr("A sticker is ordered for every new customer automatically.")} /> : (
          <div className="grid gap-3 md:grid-cols-2">
            {stickers.map((o) => {
              const c = o.customers;
              const open = OPEN_QR.includes(o.status);
              return (
                <Card key={o.id} className={cn(!open && "opacity-70")}>
                  <CardContent className="space-y-2 p-4">
                    <div className="flex items-start gap-2">
                      <Link to={`/supplier/customers/${o.customer_id}`} className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{c?.customer_name}{c?.branch_name ? <span className="font-normal text-muted-foreground"> · {c.branch_name}</span> : null}</p>
                        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{c?.address}</p>
                      </Link>
                      <QrStatusPill status={o.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      <span>{tr("Ordered")} {formatDate(o.created_at, "d MMM")}</span>
                      <DueTag due={o.due_on} open={open} />
                      {o.delivered_at && <span>{tr("Delivered")} {formatDate(o.delivered_at, "d MMM")}</span>}
                    </div>
                    {o.note && <p className="rounded-lg bg-secondary px-2 py-1 text-sm">“{o.note}”</p>}
                    {open && (
                      <div className="flex gap-2">
                        <Button size="sm" variant={o.status === "shipped" ? "default" : "outline"} loading={pasted.isPending && pasted.variables === o.id}
                          onClick={() => window.confirm(tr("Pasted this QR sticker at the customer's place?")) && pasted.mutate(o.id)}><Check /> {tr("Pasted at home")}</Button>
                        {c?.phone && <Button size="sm" variant="outline" aria-label={tr("Call")} onClick={() => openExternal(`tel:${c.phone}`)}><Phone /></Button>}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
