import { useQuery } from "@tanstack/react-query";
import { CalendarRange, IndianRupee, Lightbulb, MapPin, Package, Phone, TrendingDown, TrendingUp, UserMinus } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingState, PageHeader, StatCard } from "@/components/ui/states";
import { formatDate, formatMoney } from "@/lib/format";
import { openExternal } from "@/lib/native";
import { rpc } from "@/lib/supabase";

interface Insights {
  today: string;
  inactive: { customer_id: string; customer_name: string; phone: string | null; last_delivery: string; days: number }[];
  month: { cans: number; revenue: number; last_cans: number; last_revenue: number };
  areas: { area: string; customers: number; cans: number }[];
  weekdays: { dow: number; cans: number }[];
  next_week_cans: number;
  bottle_cases_month: number;
  advances: { pending: number; received: number };
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Change vs last month, as "+12%" / "−5%" (null when there is nothing to compare). */
export function change(now: number, before: number): string | null {
  if (!before) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct >= 0 ? "+" : "−"}${Math.abs(pct)}%`;
}

function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-2 text-sm">
          <span className="truncate text-muted-foreground">{r.label}</span>
          <span className="h-3 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="text-right font-semibold tabular-nums">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Supplier insights: who stopped ordering, areas, busy days, next week's demand. */
export default function SupplierInsights() {
  const q = useQuery({ queryKey: ["insights"], queryFn: () => rpc<Insights>("supplier_insights") });
  if (q.isLoading) return <LoadingState rows={4} />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const cansChange = change(d.month.cans, d.month.last_cans);
  const revChange = change(Number(d.month.revenue), Number(d.month.last_revenue));
  const busiest = [...d.weekdays].sort((a, b) => b.cans - a.cans)[0];
  return (
    <div className="space-y-4">
      <PageHeader title="Insights" description="How your business is doing and who needs a call." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Cans this month" value={d.month.cans} hint={cansChange ? `${cansChange} vs last month (same days)` : "First month of data"} icon={cansChange?.startsWith("−") ? TrendingDown : TrendingUp} tone={cansChange?.startsWith("−") ? "low" : "ok"} />
        <StatCard label="Revenue this month" value={formatMoney(d.month.revenue)} hint={revChange ? `${revChange} vs last month` : undefined} icon={IndianRupee} />
        <StatCard label="Next 7 days (forecast)" value={`${d.next_week_cans} cans`} hint="From weekly needs and recent use" icon={CalendarRange} />
        <StatCard label="Bottle cases this month" value={d.bottle_cases_month} hint={d.advances.received ? `Advances received ${formatMoney(d.advances.received)}` : undefined} icon={Package} />
      </div>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><UserMinus className="h-5 w-5 text-amber-600" /> Stopped ordering ({d.inactive.length})</CardTitle></CardHeader>
        <CardContent>
          {!d.inactive.length ? <p className="text-sm text-muted-foreground">Everyone is ordering regularly. 👍</p> : (
            <ul className="divide-y text-sm">
              {d.inactive.map((c) => (
                <li key={c.customer_id} className="flex items-center gap-3 py-2">
                  <div className="flex-1">
                    <Link to={`/supplier/customers/${c.customer_id}`} className="font-semibold text-primary hover:underline">{c.customer_name}</Link>
                    <p className="text-xs text-muted-foreground">Last delivery {formatDate(c.last_delivery)} · {c.days} days ago</p>
                  </div>
                  {c.phone && <button type="button" className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold text-primary" onClick={() => openExternal(`tel:${c.phone}`)}><Phone className="h-3 w-3" /> Call</button>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><MapPin className="h-5 w-5 text-primary" /> Areas (last 30 days)</CardTitle></CardHeader>
          <CardContent>{d.areas.length ? <Bars rows={d.areas.map((a) => ({ label: `${a.area} (${a.customers})`, value: a.cans }))} /> : <p className="text-sm text-muted-foreground">No data yet.</p>}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Lightbulb className="h-5 w-5 text-primary" /> Busy days (last 8 weeks)</CardTitle></CardHeader>
          <CardContent>
            <Bars rows={d.weekdays.map((w) => ({ label: DAYS[w.dow], value: w.cans }))} />
            {busiest?.cans > 0 && <p className="mt-3 text-sm text-muted-foreground"><b className="text-foreground">{DAYS[busiest.dow]}</b> is your busiest day. Keep extra cans ready.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
