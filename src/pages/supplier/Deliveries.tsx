import { useQuery } from "@tanstack/react-query";
import { Clock, Pencil, Truck, XCircle } from "lucide-react";
import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { useCanManage, useSupplier } from "@/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/ui/states";
import { EditEmptyCans } from "@/components/water/CanControls";
import { StatusBadge } from "@/components/water/StatusBadge";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import type { Delivery } from "@/types/db";
import { AdjustDeliveryDialog, RecordDeliveryDialog } from "./dialogs";

export default function SupplierDeliveries() {
  const supplier = useSupplier();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = React.useState("all");
  const [adjusting, setAdjusting] = React.useState<Delivery | null>(null);
  const creating = params.get("new") === "1";
  const canManage = useCanManage();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["deliveries", "supplier", supplier.id, status],
    queryFn: async () => {
      let q = supabase.from("deliveries").select("*, customers(customer_name)").eq("supplier_id", supplier.id).order("delivery_date", { ascending: false }).order("created_at", { ascending: false }).limit(300);
      if (status !== "all") q = q.eq("status", status);
      const { data, error } = await q;
      if (error) throw error;
      return data as Delivery[];
    },
  });
  const cancel = useAction((id: string) => rpc("cancel_delivery", { p_delivery_id: id, p_reason: "Recorded by mistake" }), { success: "Delivery cancelled", invalidate: [["deliveries"]] });
  const confirmed = (data ?? []).filter((d) => d.status === "confirmed");
  const exact = confirmed.filter((d) => d.discrepancy === 0).length;
  const short = confirmed.reduce((s, d) => s + Math.max(-(d.discrepancy ?? 0), 0), 0);

  return (
    <div>
      <PageHeader title="Deliveries" description="Customer-confirmed quantities drive stock and billing." actions={<Button onClick={() => setParams({ new: "1" })}><Truck /> Record delivery</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Awaiting confirmation" value={(data ?? []).filter((d) => d.status === "awaiting_confirmation").length} tone="low" />
        <StatCard label="Confirmed" value={confirmed.length} tone="ok" />
        <StatCard label="Delivery accuracy" value={confirmed.length ? `${Math.round((exact / confirmed.length) * 100)}%` : "—"} hint="Confirmed = expected" />
        <StatCard label="Cans short" value={short} tone={short ? "critical" : "default"} />
      </div>
      <div className="mb-3 max-w-xs">
        <Select aria-label="Filter status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All statuses</option><option value="awaiting_confirmation">Awaiting confirmation</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option>
        </Select>
      </div>
      {isLoading ? <LoadingState /> : error ? <ErrorState error={error} onRetry={refetch} /> : !data?.length ? (
        <EmptyState icon={Truck} title="No deliveries" description="Record a delivery after dropping off cans." />
      ) : (
        <div className="space-y-3">
          {data.map((d) => (
            <Card key={d.id} className="p-4" data-testid="delivery-card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{d.customers?.customer_name}{d.order_id && <Badge variant="muted" className="ml-1">order</Badge>}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(d.delivery_date, "EEE, d MMM")}</p>
                </div>
                <StatusBadge status={d.status} />
              </div>
              {d.status === "awaiting_confirmation" && <WaitingTime since={d.created_at} />}
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-lg bg-secondary p-2"><p className="text-xs text-muted-foreground">Delivered</p><p className="font-bold">{d.actual_quantity}</p><p className="text-[11px] text-muted-foreground">expected {d.expected_quantity}</p></div>
                <div className="rounded-lg bg-secondary p-2"><p className="text-xs text-muted-foreground">Empty back</p><div className="font-bold"><EditEmptyCans delivery={d} /></div></div>
                <div className="rounded-lg bg-secondary p-2">
                  <p className="text-xs text-muted-foreground">Confirmed</p>
                  <p className="font-bold">{d.confirmed_quantity ?? "—"}{d.adjusted_quantity ? <span className="text-xs font-normal text-muted-foreground"> ({d.adjusted_quantity > 0 ? "+" : ""}{d.adjusted_quantity})</span> : null}</p>
                  <p className="text-[11px]">{d.discrepancy == null ? <span className="text-muted-foreground">waiting</span> : d.discrepancy === 0 ? <span className="text-stock-ok">exact</span> : <span className={d.discrepancy < 0 ? "font-semibold text-stock-critical" : "text-primary"}>{d.discrepancy > 0 ? "+" : ""}{d.discrepancy}</span>}{d.confirmed_by_supplier && <span className="text-muted-foreground"> · by you</span>}</p>
                </div>
              </div>
              {(canManage && d.status === "confirmed") || d.status === "awaiting_confirmation" ? (
                <div className="mt-3 grid gap-2">
                  {canManage && d.status === "confirmed" && <Button variant="outline" className="w-full" onClick={() => setAdjusting(d)}><Pencil /> Adjust</Button>}
                  {d.status === "awaiting_confirmation" && <Button variant="outline" className="w-full text-destructive" onClick={() => { if (confirm("Cancel this unconfirmed delivery?")) cancel.mutate(d.id); }}><XCircle /> Cancel delivery</Button>}
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
      {creating && <RecordDeliveryDialog onClose={() => setParams({})} />}
      {adjusting && <AdjustDeliveryDialog delivery={adjusting} onClose={() => setAdjusting(null)} />}
    </div>
  );
}

/** "Waiting 2 h 15 min for the customer to confirm" — updates every minute, turns red after 6 hours. */
function WaitingTime({ since }: { since: string }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const mins = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  const text = d > 0 ? `${d} day${d === 1 ? "" : "s"} ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min`;
  const late = mins >= 360;
  return (
    <p className={`mt-2 flex items-center gap-1.5 text-sm ${late ? "font-semibold text-red-700" : "text-amber-800"}`} data-testid="waiting-time">
      <Clock className="h-4 w-4" /> Waiting {text} for the customer to confirm
    </p>
  );
}
