import { useQuery } from "@tanstack/react-query";
import { MapPin, Phone, QrCode, Search, Smartphone, Users } from "lucide-react";
import * as React from "react";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { openExternal } from "@/lib/native";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { DueTag, OPEN_QR, QrStatusPill, type QrOrderStatus } from "../supplier/QrStickerOrders";

type Row = {
  id: string; customer_name: string; branch_name: string | null; phone: string | null; address: string; status: string; blocked: boolean;
  has_app: boolean; has_qr: boolean; qr_scanned_at: string | null; qr_order_status: QrOrderStatus | null; qr_order_at: string | null; qr_delivered_at: string | null;
};
type Show = "all" | "has" | "no" | "ordered";

/** Admin: one supplier's customers — who has a QR sticker, who doesn't, who ordered one and where it stands. */
export function SupplierQr({ supplierId, name }: { supplierId: string; name: string }) {
  const q = useQuery({ queryKey: ["admin-supplier-qr", supplierId], queryFn: () => rpc<Row[]>("admin_supplier_customers_qr", { p_supplier_id: supplierId }) });
  const board = useQuery({
    queryKey: ["admin-supplier-board", supplierId],
    queryFn: async () => (await supabase.from("qr_sticker_orders").select("status, due_on, created_at").eq("supplier_id", supplierId).eq("kind", "supplier")
      .order("created_at", { ascending: false }).limit(1).maybeSingle()).data as { status: QrOrderStatus; due_on: string | null } | null,
  });
  const [show, setShow] = React.useState<Show>("all");
  const [text, setText] = React.useState("");
  const rows = q.data ?? [];
  const ordered = (r: Row) => !!r.qr_order_status && OPEN_QR.includes(r.qr_order_status);
  const counts = { all: rows.length, has: rows.filter((r) => r.has_qr).length, no: rows.filter((r) => !r.has_qr).length, ordered: rows.filter(ordered).length };
  const list = rows.filter((r) => (show === "all" || (show === "has" ? r.has_qr : show === "no" ? !r.has_qr : ordered(r)))
    && `${r.customer_name} ${r.branch_name ?? ""} ${r.phone ?? ""} ${r.address}`.toLowerCase().includes(text.toLowerCase()));
  const tiles: { k: Show; label: string; tone: string }[] = [
    { k: "all", label: "Customers", tone: "bg-sky-50 text-sky-900 ring-sky-300" },
    { k: "has", label: "Have QR", tone: "bg-emerald-50 text-emerald-900 ring-emerald-300" },
    { k: "no", label: "No QR", tone: "bg-red-50 text-red-800 ring-red-300" },
    { k: "ordered", label: "QR ordered", tone: "bg-amber-50 text-amber-900 ring-amber-300" },
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={name} description="Customers and QR stickers" />
      <Card><CardContent className="flex flex-wrap items-center gap-2 p-3 text-sm">
        <QrCode className="h-5 w-5 text-primary" /><span className="flex-1 font-semibold">Supplier QR board</span>
        {board.data ? <><QrStatusPill status={board.data.status} /><DueTag due={board.data.due_on} open={OPEN_QR.includes(board.data.status)} /></> : <span className="text-muted-foreground">not ordered</span>}
      </CardContent></Card>
      {q.isLoading ? <LoadingState rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="qr-tiles">
            {tiles.map((t) => (
              <button key={t.k} type="button" onClick={() => setShow(t.k)} aria-pressed={show === t.k}
                className={cn("rounded-2xl p-3 text-left", t.tone, show === t.k && "ring-2")}>
                <p className="text-2xl font-extrabold tabular-nums">{counts[t.k]}</p>
                <p className="text-sm font-medium">{t.label}</p>
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search customers" placeholder="Search name, phone, address" className="pl-9" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          {!list.length ? <EmptyState icon={Users} title="No customers here" /> : (
            <div className="space-y-2" data-testid="qr-rows">
              {list.map((r) => (
                <Card key={r.id} className={cn(r.blocked && "opacity-60")}>
                  <CardContent className="flex items-center gap-3 p-3">
                    <Avatar name={r.customer_name} className="h-10 w-10 text-sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{r.customer_name}{r.branch_name ? <span className="font-normal text-muted-foreground"> · {r.branch_name}</span> : null}</p>
                      <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{r.address}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        {r.has_qr
                          ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800"><QrCode className="h-3 w-3" />Has QR{r.qr_scanned_at ? ` · scanned ${formatDate(r.qr_scanned_at, "d MMM")}` : ""}</span>
                          : <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700"><QrCode className="h-3 w-3" />No QR</span>}
                        {r.qr_order_status && <><QrStatusPill status={r.qr_order_status} />{r.qr_order_at && <span className="text-muted-foreground">{formatDate(r.qr_order_at, "d MMM")}</span>}</>}
                        {r.has_app ? <span className="inline-flex items-center gap-1 text-muted-foreground"><Smartphone className="h-3 w-3" />app</span> : <span className="text-muted-foreground">offline</span>}
                        {r.blocked && <span className="font-semibold text-red-600">blocked</span>}
                      </div>
                    </div>
                    {r.phone && <button type="button" aria-label="Call" onClick={() => openExternal(`tel:${r.phone}`)} className="rounded-full p-2 text-primary hover:bg-primary/10"><Phone className="h-4 w-4" /></button>}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
