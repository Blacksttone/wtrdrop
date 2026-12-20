import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MapPin, Phone, ScanLine, Search, Truck, X } from "lucide-react";
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useSupplier } from "@/auth/AuthProvider";
import { Avatar } from "@/components/ui/avatar";
import { OPEN_STATUSES } from "@/lib/domain/orders";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { cansWord, tr } from "@/i18n";
import type { CustomerListRow, Order } from "@/types/db";
import { RecordDeliveryDialog, useCustomerList } from "./dialogs";
import { RemindButton } from "@/components/water/RemindButton";
import { formatMoney } from "@/lib/format";
import { VoiceButton } from "@/components/water/VoiceButton";

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Best matches first: name starts with the text, then a word in the name, then the rest. */
export function searchCustomers(list: CustomerListRow[], text: string, max = 8): CustomerListRow[] {
  const q = norm(text);
  if (!q) return [];
  const qd = digits(text);
  const score = (c: CustomerListRow) => {
    const name = norm(c.customer_name);
    if (name.startsWith(q)) return 0;
    if (name.split(" ").some((w) => w.startsWith(q))) return 1;
    if (name.includes(q) || norm(c.account_name).includes(q) || norm(c.branch_name).includes(q)) return 2;
    if (qd.length >= 3 && digits(c.phone).includes(qd)) return 3;
    if (norm(c.address).includes(q)) return 4;
    return -1;
  };
  return list.map((c) => ({ c, s: score(c) })).filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || a.c.customer_name.localeCompare(b.c.customer_name)).slice(0, max).map((x) => x.c);
}

/** Customers whose QR sticker has been scanned once: from then on, deliveries go through the scan. */
export function useQrScanned() {
  const supplier = useSupplier();
  return useQuery({
    queryKey: ["qr-verified", supplier.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("customers").select("id").eq("supplier_id", supplier.id).not("qr_verified_at", "is", null);
      if (error) throw error;
      return (data ?? []).map((r) => r.id as string);  // a plain list: it is kept on the phone for offline use
    },
    select: (ids: string[]) => new Set(Array.isArray(ids) ? ids : []),
  });
}

const LEVEL_DOT: Record<string, string> = { ok: "bg-stock-ok", low: "bg-amber-500", critical: "bg-red-500" };

/**
 * Search bar on the supplier's Orders screen: type a name, phone, area or branch, tap the
 * customer and deliver cans to them. Customers whose QR sticker is in use go through the scan
 * (same rule as the order cards); the others open the delivery form straight away.
 */
export function CustomerSearch({ qrScanned }: { qrScanned?: Set<string> }) {
  const supplier = useSupplier();
  const navigate = useNavigate();
  const list = useCustomerList();
  const [text, setText] = React.useState("");
  const [focus, setFocus] = React.useState(false);
  const [deliver, setDeliver] = React.useState<{ customerId: string; order?: Order | null } | null>(null);
  const results = React.useMemo(() => searchCustomers(list.data ?? [], text), [list.data, text]);
  // Open orders, so a result shows "Order: N cans" and delivering fills that order.
  const open = useQuery({
    queryKey: ["orders", "open-by-customer", supplier.id],
    enabled: results.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("orders").select("*").eq("supplier_id", supplier.id).in("status", OPEN_STATUSES).order("created_at");
      if (error) throw error;
      const m = new Map<string, Order>();
      for (const o of (data ?? []) as Order[]) if (!m.has(o.customer_id)) m.set(o.customer_id, o);
      return m;
    },
  });

  const pick = (c: CustomerListRow) => {
    if (c.blocked) return;
    if (qrScanned?.has(c.id)) { navigate(`/supplier/scan/${c.id}`); return; }
    setDeliver({ customerId: c.id, order: open.data?.get(c.id) ?? null });
  };
  const showList = focus && text.trim().length > 0;

  return (
    <div className="relative z-20 mb-4" data-tour="customer-search">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <input type="text" inputMode="search" autoComplete="off" enterKeyHint="search" value={text} data-testid="customer-search"
          onChange={(e) => setText(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => window.setTimeout(() => setFocus(false), 150)}
          placeholder={tr("Search name, phone or area")}
          className="h-12 w-full rounded-full border bg-card pl-12 pr-20 text-base shadow-sm outline-none ring-primary/30 placeholder:text-muted-foreground focus:border-primary focus:ring-4" />
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">
          {text && (
            <button type="button" aria-label={tr("Clear")} onMouseDown={(e) => e.preventDefault()} onClick={() => setText("")}
              className="rounded-full p-1.5 text-muted-foreground hover:bg-secondary"><X className="h-4 w-4" /></button>
          )}
          <VoiceButton onText={(t) => { setText(t); setFocus(true); }} />
        </div>
      </div>
      {showList && (
        <div className="absolute inset-x-0 top-[calc(100%+6px)] max-h-[60vh] overflow-y-auto rounded-2xl border bg-card p-1.5 shadow-xl" role="listbox" data-testid="customer-search-results">
          {list.isLoading ? <p className="p-4 text-sm text-muted-foreground">{tr("Loading…")}</p>
            : results.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{tr("No customer found")}</p>
            : results.map((c) => {
              const o = open.data?.get(c.id);
              const scan = qrScanned?.has(c.id);
              return (
                <button key={c.id} type="button" role="option" aria-selected={false} disabled={c.blocked}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}
                  className={cn("flex w-full items-center gap-3 rounded-xl p-2.5 text-left hover:bg-secondary active:bg-secondary", c.blocked && "opacity-50")}>
                  <span className="relative shrink-0">
                    <Avatar name={c.customer_name} src={c.avatar_url} className="h-11 w-11" />
                    <span className={cn("absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full ring-2 ring-card", LEVEL_DOT[c.level] ?? "bg-slate-300")} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.customer_name}{c.branch_name ? <span className="font-normal text-muted-foreground"> · {c.branch_name}</span> : null}</span>
                    <span className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{c.address || "—"}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                      {c.phone && <span className="flex items-center gap-1 text-muted-foreground"><Phone className="h-3 w-3" />{c.phone}</span>}
                      <span className="text-muted-foreground">{tr("Has")} {c.current_stock} {cansWord(c.current_stock)}</span>
                      {o && <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">{tr("Order")}: {o.quantity} {cansWord(o.quantity)}</span>}
                      {c.blocked && <span className="font-semibold text-red-600">{tr("Blocked")}</span>}
                      {Number(c.balance) > 0 && <span className="font-semibold text-amber-700">{tr("Due")} {formatMoney(c.balance)}</span>}
                      <RemindButton compact customer={c} due={c.balance} />
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-center text-[11px] font-semibold text-primary">
                    {scan ? <ScanLine className="h-5 w-5" /> : <Truck className="h-5 w-5" />}
                    {tr("Deliver")}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              );
            })}
        </div>
      )}
      {deliver && (
        <RecordDeliveryDialog customerId={deliver.customerId}
          order={deliver.order ? { id: deliver.order.id, customer_id: deliver.order.customer_id, quantity: deliver.order.quantity, status: deliver.order.status } : undefined}
          onClose={() => { setDeliver(null); setText(""); }} />
      )}
    </div>
  );
}
