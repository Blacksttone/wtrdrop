import { useQuery } from "@tanstack/react-query";
import { Check, MapPin, Phone, Printer, QrCode, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { openExternal } from "@/lib/native";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

export type QrOrderStatus = "requested" | "printing" | "delivered" | "cancelled";
export type QrStickerOrder = {
  id: string; customer_id: string; status: QrOrderStatus; note: string | null; created_at: string; delivered_at: string | null;
  customers?: { customer_name: string; branch_name: string | null; address: string; phone: string | null } | null;
};

export const QR_STATUS: Record<QrOrderStatus, { label: string; tone: string }> = {
  requested: { label: "Ordered", tone: "bg-amber-100 text-amber-900" },
  printing: { label: "Printing", tone: "bg-sky-100 text-sky-900" },
  delivered: { label: "Delivered", tone: "bg-emerald-100 text-emerald-800" },
  cancelled: { label: "Cancelled", tone: "bg-slate-100 text-slate-600" },
};
export const QrStatusPill = ({ status }: { status: QrOrderStatus }) => (
  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", QR_STATUS[status].tone)}>{tr(QR_STATUS[status].label)}</span>
);

/** The supplier's QR sticker orders, open ones first. */
export function useQrStickerOrders() {
  const supplier = useSupplier();
  return useQuery({
    queryKey: ["qr-sticker-orders", supplier.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("qr_sticker_orders")
        .select("id, customer_id, status, note, created_at, delivered_at, customers(customer_name, branch_name, address, phone)")
        .eq("supplier_id", supplier.id).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      const rank = (s: QrOrderStatus) => (s === "requested" ? 0 : s === "printing" ? 1 : 2);
      return ((data ?? []) as unknown as QrStickerOrder[]).sort((a, b) => rank(a.status) - rank(b.status));
    },
    refetchInterval: 60_000,
  });
}

/** Supplier: customers who ordered a printed QR sticker. Print it, take it with the next delivery, mark delivered. */
export function QrStickerOrders() {
  const q = useQrStickerOrders();
  const move = useAction((v: { id: string; to: QrOrderStatus }) => rpc("set_qr_sticker_status", { p_order_id: v.id, p_status: v.to }), {
    success: tr("Updated — the customer is told"), invalidate: [["qr-sticker-orders"]],
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!q.data?.length) return <EmptyState icon={QrCode} title={tr("No QR sticker orders")} description={tr("When a customer taps “Order my QR sticker”, it shows here.")} />;
  return (
    <div className="grid gap-3 md:grid-cols-2" data-testid="qr-orders">
      {q.data.map((o) => {
        const c = o.customers;
        const open = o.status === "requested" || o.status === "printing";
        return (
          <Card key={o.id} className={cn(!open && "opacity-75")}>
            <CardContent className="space-y-2 p-4">
              <div className="flex items-start gap-2">
                <Link to={`/supplier/customers/${o.customer_id}`} className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c?.customer_name}{c?.branch_name ? <span className="font-normal text-muted-foreground"> · {c.branch_name}</span> : null}</p>
                  <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{c?.address}</p>
                </Link>
                <QrStatusPill status={o.status} />
              </div>
              <p className="text-xs text-muted-foreground">{tr("Ordered")} {formatDate(o.created_at, "d MMM, h:mm a")}{o.delivered_at ? ` · ${tr("Delivered")} ${formatDate(o.delivered_at, "d MMM")}` : ""}</p>
              {o.note && <p className="rounded-lg bg-secondary px-2 py-1 text-sm">“{o.note}”</p>}
              {open && (
                <div className="flex flex-wrap gap-2">
                  {o.status === "requested" && <Button size="sm" variant="outline" loading={move.isPending && move.variables?.id === o.id && move.variables.to === "printing"} onClick={() => move.mutate({ id: o.id, to: "printing" })}><Printer /> {tr("Printing")}</Button>}
                  <Button size="sm" loading={move.isPending && move.variables?.id === o.id && move.variables.to === "delivered"} onClick={() => move.mutate({ id: o.id, to: "delivered" })}><Check /> {tr("Delivered")}</Button>
                  {c?.phone && <Button size="sm" variant="outline" aria-label={tr("Call")} onClick={() => openExternal(`tel:${c.phone}`)}><Phone /></Button>}
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => window.confirm(tr("Cancel this QR sticker order?")) && move.mutate({ id: o.id, to: "cancelled" })}><X /> {tr("Cancel")}</Button>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
