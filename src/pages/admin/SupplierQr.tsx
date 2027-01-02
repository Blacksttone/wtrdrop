import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Download, MapPin, Phone, QrCode, Search, Smartphone, Users } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { savedDesign } from "@/components/water/QrSticker";
import { SupplierKitButtons } from "@/components/water/SupplierKitButtons";
import { errorMessage } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { openExternal, saveOrShareFile, siteUrl } from "@/lib/native";
import { customerQrUrl, parseCustomerQr } from "@/lib/qr";
import { QrScanButton } from "@/components/water/QrScanButton";
import { stickersPdf } from "@/lib/stickerPdf";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { DueTag, OPEN_QR, QrStatusPill, type QrOrderStatus } from "../supplier/QrStickerOrders";
import { NEXT } from "./QrOrders";

type Row = {
  id: string; customer_no: number | null; customer_name: string; branch_name: string | null; phone: string | null; address: string; status: string; blocked: boolean;
  account_name: string | null; account_type: string | null; created_at: string;
  has_app: boolean; has_qr: boolean; qr_scanned_at: string | null; qr_order_id: string | null; qr_order_status: QrOrderStatus | null;
  qr_order_at: string | null; qr_delivered_at: string | null; qr_due_on: string | null;
};
export type SupplierProfile = {
  id: string; business_name: string; business_code: string; owner_name: string; phone: string; email?: string | null;
  status: string; customers: number; created_at: string; verified_at: string | null;
};
type Tab = "waiting" | "accepted" | "preparing" | "printing" | "shipped" | "delivered" | "noqr" | "all";

const TABS: { k: Tab; label: string; tone: string }[] = [
  { k: "waiting", label: "Waiting list", tone: "bg-amber-50 text-amber-900 ring-amber-300" },
  { k: "accepted", label: "Accepted", tone: "bg-lime-50 text-lime-900 ring-lime-300" },
  { k: "preparing", label: "Preparing", tone: "bg-cyan-50 text-cyan-900 ring-cyan-300" },
  { k: "printing", label: "Printing", tone: "bg-sky-50 text-sky-900 ring-sky-300" },
  { k: "shipped", label: "Sent to supplier", tone: "bg-violet-50 text-violet-900 ring-violet-300" },
  { k: "delivered", label: "Delivered (pasted)", tone: "bg-emerald-50 text-emerald-900 ring-emerald-300" },
  { k: "noqr", label: "No QR order", tone: "bg-red-50 text-red-800 ring-red-300" },
  { k: "all", label: "All customers", tone: "bg-slate-50 text-slate-900 ring-slate-300" },
];

const stickerName = (r: Row) => `${r.customer_no ? `#${r.customer_no} ` : ""}${baseName(r)}`;
const baseName = (r: Row) => (r.account_name && r.account_type && r.account_type !== "home" ? `${r.account_name}${r.branch_name ? ` · ${r.branch_name}` : ""}` : r.customer_name);
const inTab = (r: Row, t: Tab) => {
  const s = r.qr_order_status;
  if (t === "all") return true;
  if (t === "waiting") return s === "requested";
  if (t === "noqr") return !r.has_qr && (!s || s === "cancelled");
  if (t === "delivered") return s === "delivered" || (r.has_qr && !OPEN_QR.includes(s as QrOrderStatus));
  return s === t;
};

/**
 * Admin: one supplier — profile, every customer's QR sticker through
 * Waiting list → Accepted → Preparing → Printing → Sent to supplier → Delivered (pasted at the customer's place),
 * and one PDF with all their stickers to print.
 */
export function SupplierQr({ supplier }: { supplier: SupplierProfile }) {
  const supplierId = supplier.id;
  const q = useQuery({ queryKey: ["admin-supplier-qr", supplierId], queryFn: () => rpc<Row[]>("admin_supplier_customers_qr", { p_supplier_id: supplierId }) });
  const board = useQuery({
    queryKey: ["admin-supplier-board", supplierId],
    queryFn: async () => (await supabase.from("qr_sticker_orders").select("id, status, due_on, created_at").eq("supplier_id", supplierId).eq("kind", "supplier")
      .order("created_at", { ascending: false }).limit(1).maybeSingle()).data as { id: string; status: QrOrderStatus; due_on: string | null } | null,
  });
  const [tab, setTab] = React.useState<Tab>("waiting");
  const [text, setText] = React.useState("");
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [pdf, setPdf] = React.useState<{ done: number; total: number } | null>(null);
  const move = useAction((v: { ids: string[]; to: QrOrderStatus }) => rpc<number>("admin_set_qr_status", { p_order_ids: v.ids, p_status: v.to }), {
    success: (n) => `${n} updated — each customer is told`, invalidate: [["admin-supplier-qr", supplierId], ["admin-supplier-board", supplierId], ["admin-qr"]],
    onSuccess: () => setPicked(new Set()),
  });
  React.useEffect(() => setPicked(new Set()), [tab]);

  const rows = (q.data ?? []).filter((r) => r.status === "active" || r.qr_order_status);
  const count = (t: Tab) => rows.filter((r) => inTab(r, t)).length;
  const list = rows.filter((r) => inTab(r, tab) && `#${r.customer_no ?? ""} ${r.customer_name} ${r.account_name ?? ""} ${r.branch_name ?? ""} ${r.phone ?? ""} ${r.address}`.toLowerCase().includes(text.toLowerCase()));
  const step = (["waiting", "accepted", "preparing", "printing", "shipped"] as Tab[]).includes(tab) ? (tab === "waiting" ? "requested" : tab) as QrOrderStatus : null;
  const next = step ? NEXT[step] : undefined;
  const ids = (rs: Row[]) => rs.map((r) => r.qr_order_id).filter((x): x is string => !!x);
  const chosen = list.filter((r) => picked.has(r.id));

  const download = async (rs: Row[], label: string) => {
    if (!rs.length) return;
    setPdf({ done: 0, total: rs.length });
    try {
      const blob = await stickersPdf(rs.map((r) => ({ url: customerQrUrl(siteUrl(), r.id), name: stickerName(r), line: r.address })), savedDesign(),
        (done, total) => setPdf({ done, total }));
      await saveOrShareFile(blob, `qr-stickers-${supplier.business_name.replace(/[^\w]+/g, "-").toLowerCase()}-${label}.pdf`, "Waterdrop QR stickers");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPdf(null);
    }
  };
  const allActive = rows.filter((r) => r.status === "active" && !r.blocked);
  // Scan a printed sticker: shows whose it is and moves its order one step on with one tap.
  const [scanned, setScanned] = React.useState<Row | null>(null);
  const onScan = (raw: string) => {
    const id = parseCustomerQr(raw);
    const r = id ? (q.data ?? []).find((x) => x.id === id) : undefined;
    if (!id) { toast.error("This is not a Waterdrop customer sticker"); return; }
    if (!r) { toast.error(`This sticker is not for a ${supplier.business_name} customer`); return; }
    setScanned(r);
  };
  const scannedNow = scanned ? (q.data ?? []).find((x) => x.id === scanned.id) ?? scanned : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card data-testid="supplier-profile">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Avatar name={supplier.business_name} className="h-14 w-14 text-lg" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold">{supplier.business_name}{supplier.verified_at && <BadgeCheck className="ml-1 inline h-5 w-5 text-primary" aria-label="Verified" />}</p>
            <p className="text-sm text-muted-foreground">{supplier.owner_name} · {supplier.phone} · code <span className="font-mono">{supplier.business_code}</span></p>
            <p className="text-xs text-muted-foreground">{supplier.customers} customers · joined {formatDate(supplier.created_at)}{supplier.status !== "active" ? " · suspended" : ""}</p>
          </div>
          {supplier.phone && <Button size="sm" variant="outline" aria-label="Call supplier" onClick={() => openExternal(`tel:${supplier.phone}`)}><Phone /></Button>}
        </CardContent>
        <CardContent className="flex flex-wrap items-center gap-2 border-t p-3 text-sm">
          <QrCode className="h-5 w-5 text-primary" /><span className="flex-1 font-semibold">Supplier QR board</span>
          {board.data ? <><QrStatusPill status={board.data.status} /><DueTag due={board.data.due_on} open={OPEN_QR.includes(board.data.status)} />
            {NEXT[board.data.status] && <Button size="sm" variant="outline" loading={move.isPending} onClick={() => move.mutate({ ids: [board.data!.id], to: NEXT[board.data!.status]!.to })}>→ {NEXT[board.data.status]!.label}</Button>}</>
            : <span className="text-muted-foreground">not ordered</span>}
        </CardContent>
        <CardContent className="space-y-2 border-t p-3 text-sm">
          <p className="font-semibold">Signboard & vehicle sticker (print-ready PDF)</p>
          <SupplierKitButtons supplier={supplier} />
        </CardContent>
      </Card>

      <Button className="w-full" size="lg" disabled={!allActive.length || !!pdf} loading={!!pdf} onClick={() => download(allActive, "all")} data-testid="download-all">
        <Download /> {pdf ? `Making PDF… ${pdf.done}/${pdf.total}` : `Download all QR stickers (${allActive.length}) — PDF`}
      </Button>

      <Card data-testid="qr-scan-card">
        <CardContent className="space-y-3 p-3">
          <QrScanButton label="Scan printed sticker" onResult={onScan} scanTitle="Scan a customer QR sticker" scanHint="Each scan moves that sticker to its next step after you confirm." />
          {scannedNow && (() => {
            const st = scannedNow.qr_order_status;
            const nx = st ? NEXT[st] : undefined;
            return (
              <div className="rounded-lg border p-3 text-sm" data-testid="qr-scan-result">
                <p className="font-semibold">{stickerName(scannedNow)}</p>
                <p className="truncate text-xs text-muted-foreground">{scannedNow.address}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {st ? <QrStatusPill status={st} /> : <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">No QR order</span>}
                  {!nx && st && <span className="text-xs text-muted-foreground">Nothing more to do here</span>}
                </div>
                {nx && scannedNow.qr_order_id && (
                  <Button className="mt-3 w-full" loading={move.isPending} data-testid="qr-scan-next"
                    onClick={() => move.mutate({ ids: [scannedNow.qr_order_id!], to: nx.to }, { onSuccess: () => setScanned(null) })}>
                    {st === "printing" ? "Printing done → Sent to supplier" : `→ ${nx.label}`}
                  </Button>
                )}
              </div>
            );
          })()}
        </CardContent>
      </Card>

      {q.isLoading ? <LoadingState rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="qr-tiles">
            {TABS.map((t) => (
              <button key={t.k} type="button" onClick={() => setTab(t.k)} aria-pressed={tab === t.k} data-testid={`qr-tab-${t.k}`}
                className={cn("rounded-2xl p-3 text-left", t.tone, tab === t.k && "ring-2")}>
                <p className="text-2xl font-extrabold tabular-nums">{count(t.k)}</p>
                <p className="text-sm font-medium">{t.label}</p>
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search customers" placeholder="Search name, phone, address" className="pl-9" value={text} onChange={(e) => setText(e.target.value)} />
          </div>

          {next && list.length > 0 && (
            <Card className="sticky top-2 z-10 border-primary/40 shadow-md">
              <CardContent className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <label className="flex items-center gap-2 font-medium">
                  <input type="checkbox" className="h-4 w-4" checked={chosen.length === list.length}
                    onChange={(e) => setPicked(e.target.checked ? new Set(list.map((r) => r.id)) : new Set())} />
                  {chosen.length ? `${chosen.length} selected` : "Select all"}
                </label>
                <span className="flex-1" />
                <Button size="sm" variant="outline" disabled={!chosen.length || !!pdf} onClick={() => download(chosen, tab)}><Download /> PDF</Button>
                <Button size="sm" disabled={!chosen.length} loading={move.isPending} onClick={() => move.mutate({ ids: ids(chosen), to: next.to })} data-testid="move-selected">
                  <next.icon /> {tab === "waiting" ? "Accept" : `→ ${next.label}`} {chosen.length || ""}
                </Button>
              </CardContent>
            </Card>
          )}

          {!list.length ? <EmptyState icon={Users} title="No customers here" /> : (
            <div className="space-y-2" data-testid="qr-rows">
              {list.map((r) => (
                <Card key={r.id} className={cn(r.blocked && "opacity-60", picked.has(r.id) && "ring-2 ring-primary")}>
                  <CardContent className="flex items-center gap-3 p-3">
                    {next && <input type="checkbox" aria-label={`Select ${r.customer_name}`} className="h-5 w-5 shrink-0" checked={picked.has(r.id)}
                      onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} />}
                    <Avatar name={r.customer_name} className="h-10 w-10 text-sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{stickerName(r)}</p>
                      <p className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{r.address}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        {r.qr_order_status ? <QrStatusPill status={r.qr_order_status} /> : <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">No QR order</span>}
                        <DueTag due={r.qr_due_on} open={!!r.qr_order_status && OPEN_QR.includes(r.qr_order_status)} />
                        {r.qr_order_status === "delivered" && r.qr_delivered_at && <span className="text-muted-foreground">pasted {formatDate(r.qr_delivered_at, "d MMM")}</span>}
                        {r.qr_scanned_at && <span className="text-muted-foreground">scanned {formatDate(r.qr_scanned_at, "d MMM")}</span>}
                        <span className="text-muted-foreground">joined {formatDate(r.created_at, "d MMM")}</span>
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
