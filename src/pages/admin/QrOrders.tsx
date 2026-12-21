import { useQuery } from "@tanstack/react-query";
import { Building2, Check, Home, MapPin, Phone, Printer, QrCode, Search, Truck, Wrench, X } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { openExternal } from "@/lib/native";
import { rpc } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { DueTag, OPEN_QR, QrStatusPill, type QrOrderStatus } from "../supplier/QrStickerOrders";

type Row = {
  id: string; kind: "customer" | "supplier"; status: QrOrderStatus; due_on: string | null; auto: boolean; note: string | null;
  created_at: string; delivered_at: string | null;
  supplier_id: string; business_name: string; supplier_phone: string | null; supplier_address: string | null;
  customer_id: string | null; customer_name: string | null; branch_name: string | null; address: string | null; phone: string | null;
};
export const NEXT: Partial<Record<QrOrderStatus, { to: QrOrderStatus; label: string; icon: typeof Printer }>> = {
  requested: { to: "accepted", label: "Accept", icon: Check },
  accepted: { to: "preparing", label: "Preparing", icon: Wrench },
  preparing: { to: "printing", label: "Printing", icon: Printer },
  printing: { to: "shipped", label: "Sent to supplier", icon: Truck },
  shipped: { to: "delivered", label: "Delivered", icon: Home },
};

/**
 * Waterdrop admin: every QR board and sticker to print and send, grouped by supplier, oldest due first.
 * Status updates tell the supplier only about their board and each customer only about their sticker.
 */
export function AdminQrOrders() {
  const [all, setAll] = React.useState(false);
  const [text, setText] = React.useState("");
  const q = useQuery({ queryKey: ["admin-qr", all], queryFn: () => rpc<Row[]>("admin_qr_orders", { p_open_only: !all }) });
  const move = useAction((v: { ids: string[]; to: QrOrderStatus }) => rpc<number>("admin_set_qr_status", { p_order_ids: v.ids, p_status: v.to }), {
    success: (n) => `${n} updated — the right people are told`, invalidate: [["admin-qr"]],
  });
  const rows = (q.data ?? []).filter((r) => `${r.business_name} ${r.customer_name ?? ""} ${r.address ?? ""} ${r.phone ?? ""}`.toLowerCase().includes(text.toLowerCase()));
  const groups = React.useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) m.set(r.supplier_id, [...(m.get(r.supplier_id) ?? []), r]);
    return [...m.values()];
  }, [rows]);
  const count = (s: QrOrderStatus) => (q.data ?? []).filter((r) => r.status === s).length;
  const late = (q.data ?? []).filter((r) => OPEN_QR.includes(r.status) && r.due_on && r.due_on < new Date().toISOString().slice(0, 10)).length;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="QR stickers" description="Print, send to the supplier, update the status. Every new supplier and customer is ordered automatically." />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="admin-qr-tiles">
        {([["requested", "Waiting list", "bg-amber-50 text-amber-900"], ["accepted", "Accepted", "bg-lime-50 text-lime-900"], ["preparing", "Preparing", "bg-cyan-50 text-cyan-900"], ["printing", "Printing", "bg-sky-50 text-sky-900"], ["shipped", "Sent to supplier", "bg-violet-50 text-violet-900"]] as const).map(([s, label, tone]) => (
          <div key={s} className={cn("rounded-2xl p-3", tone)}><p className="text-2xl font-extrabold tabular-nums">{count(s)}</p><p className="text-sm font-medium">{label}</p></div>
        ))}
        <div className={cn("rounded-2xl p-3", late ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-900")}><p className="text-2xl font-extrabold tabular-nums">{late}</p><p className="text-sm font-medium">Late (past trial end)</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search" placeholder="Search supplier, customer, address" className="pl-9" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show delivered too</label>
      </div>
      {q.isLoading ? <LoadingState rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : !groups.length ? (
        <EmptyState icon={QrCode} title="Nothing to print" description="New suppliers and customers show up here automatically." />
      ) : groups.map((g) => {
        const s = g[0];
        const openIds = (st: QrOrderStatus) => g.filter((r) => r.status === st).map((r) => r.id);
        return (
          <Card key={s.supplier_id} data-testid="admin-qr-group">
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-start gap-2">
                <Building2 className="mt-0.5 h-5 w-5 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{s.business_name}</p>
                  <p className="truncate text-xs text-muted-foreground">Send all stickers here · {s.supplier_address}</p>
                </div>
                {s.supplier_phone && <Button size="sm" variant="outline" aria-label="Call supplier" onClick={() => openExternal(`tel:${s.supplier_phone}`)}><Phone /></Button>}
              </div>
              <div className="flex flex-wrap gap-2">
                {(["requested", "accepted", "preparing", "printing"] as const).map((st) => openIds(st).length > 0 && (
                  <Button key={st} size="sm" variant={st === "printing" ? "default" : "outline"} loading={move.isPending} onClick={() => move.mutate({ ids: openIds(st), to: NEXT[st]!.to })}>
                    All {openIds(st).length} → {NEXT[st]!.label}
                  </Button>
                ))}
              </div>
              <ul className="divide-y">
                {g.map((r) => {
                  const next = NEXT[r.status];
                  const open = OPEN_QR.includes(r.status);
                  return (
                    <li key={r.id} className="flex items-center gap-2 py-2.5">
                      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", r.kind === "supplier" ? "bg-primary text-white" : "bg-secondary text-primary")}>
                        {r.kind === "supplier" ? <Building2 className="h-4 w-4" /> : <QrCode className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{r.kind === "supplier" ? "Supplier QR board" : r.customer_name}{r.branch_name ? <span className="font-normal text-muted-foreground"> · {r.branch_name}</span> : null}</p>
                        {r.kind === "customer" && <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{r.address}</p>}
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <QrStatusPill status={r.status} />
                          <DueTag due={r.due_on} open={open} />
                          <span className="text-xs text-muted-foreground">{r.auto ? "auto" : "re-order"} · {formatDate(r.created_at, "d MMM")}</span>
                        </div>
                        {r.note && <p className="mt-1 text-xs italic text-muted-foreground">“{r.note}”</p>}
                      </div>
                      {next && (
                        <Button size="sm" variant="outline" className="shrink-0" loading={move.isPending && move.variables?.ids[0] === r.id} onClick={() => move.mutate({ ids: [r.id], to: next.to })}>
                          <next.icon /> {next.label}
                        </Button>
                      )}
                      {open && <button type="button" aria-label="Cancel" className="shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-secondary" onClick={() => window.confirm("Cancel this QR order?") && move.mutate({ ids: [r.id], to: "cancelled" })}><X className="h-4 w-4" /></button>}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
