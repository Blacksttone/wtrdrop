import { MapPin, MessageCircle, Navigation, Phone, Recycle } from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { directionsUrl } from "@/lib/location";
import { openExternal } from "@/lib/native";
import { waNumber } from "@/lib/reminder";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";
import type { CustomerListRow } from "@/types/db";
import { useCustomerList } from "./dialogs";

/** Your empty cans sitting at a customer's place = your cans there minus the full ones they still have. */
export const emptiesAt = (c: Pick<CustomerListRow, "cans_out" | "current_stock">) => Math.max(0, (c.cans_out ?? 0) - Math.max(0, c.current_stock ?? 0));

/** Customers holding your empty cans, most first, so drivers know where to collect. */
export default function Empties() {
  const list = useCustomerList();
  const [min, setMin] = React.useState(1);
  const rows = React.useMemo(() => (list.data ?? []).filter((c) => !c.blocked && emptiesAt(c) >= min)
    .sort((a, b) => emptiesAt(b) - emptiesAt(a)), [list.data, min]);
  const total = rows.reduce((n, c) => n + emptiesAt(c), 0);
  return (
    <div className="space-y-4">
      <PageHeader title={tr("Empty cans to collect")} description={tr("Customers holding your empty cans, most first.")} />
      <div className="flex items-center gap-2 text-sm">
        <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800" data-testid="empties-total">{total} {tr("empty cans at")} {rows.length} {rows.length === 1 ? tr("place") : tr("places")}</span>
        <select aria-label={tr("Show")} className="ml-auto h-9 rounded-lg border bg-card px-2" value={min} onChange={(e) => setMin(Number(e.target.value))}>
          {[1, 3, 5, 10].map((n) => <option key={n} value={n}>{n === 1 ? tr("All") : `${n}+ ${tr("cans")}`}</option>)}
        </select>
      </div>
      {list.isLoading ? <LoadingState rows={4} /> : list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !rows.length ? (
        <EmptyState icon={Recycle} title={tr("No empty cans waiting")} description={tr("Every customer has given back their empty cans.")} />
      ) : (
        <ol className="space-y-2" data-testid="empties-list">
          {rows.map((c) => {
            const n = emptiesAt(c);
            return (
              <li key={c.id}>
                <Card><CardContent className="flex items-center gap-3 p-3">
                  <Avatar name={c.customer_name} src={c.avatar_url} className="h-11 w-11" />
                  <Link to={`/supplier/customers/${c.id}`} className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.customer_name}{c.branch_name ? <span className="font-normal text-muted-foreground"> · {c.branch_name}</span> : null}</span>
                    <span className="flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{c.address}</span>
                  </Link>
                  <span className={cn("flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl font-extrabold leading-none", n >= 10 ? "bg-red-50 text-red-700" : n >= 5 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800")}>
                    {n}<span className="mt-0.5 text-[9px] font-semibold">{tr("empty")}</span>
                  </span>
                  <span className="flex shrink-0 flex-col gap-1">
                    {c.phone && <button type="button" aria-label={tr("Call")} onClick={() => openExternal(`tel:${c.phone}`)} className="rounded-full p-1.5 text-primary hover:bg-primary/10"><Phone className="h-4 w-4" /></button>}
                    {c.phone && <button type="button" aria-label="WhatsApp" onClick={() => openExternal(`https://wa.me/${waNumber(c.phone!)}?text=${encodeURIComponent(`Hello ${c.customer_name}, we will come to collect ${n} empty water cans. Please keep them ready. Thank you!`)}`)} className="rounded-full p-1.5 text-emerald-700 hover:bg-emerald-50"><MessageCircle className="h-4 w-4" /></button>}
                    {c.latitude != null && c.longitude != null && <button type="button" aria-label={tr("Directions")} onClick={() => openExternal(directionsUrl(c.latitude!, c.longitude!))} className="rounded-full p-1.5 text-primary hover:bg-primary/10"><Navigation className="h-4 w-4" /></button>}
                  </span>
                </CardContent></Card>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
