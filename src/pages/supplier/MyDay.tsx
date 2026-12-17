import { useQuery } from "@tanstack/react-query";
import { CalendarDays, IndianRupee, Recycle, Share2, Truck, Droplet } from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { formatDate, formatMoney, todayISO } from "@/lib/format";
import { openExternal } from "@/lib/native";
import { rpc } from "@/lib/supabase";
import { firstWord, useTeam } from "@/lib/team";
import { cansWord, tr } from "@/i18n";

type DayRow = { id: string; customer_id: string; customer_name: string; address?: string; full?: number; empty?: number; amount?: number; at: string };
export type DayReport = { date: string; deliveries: number; full_cans: number; empty_cans: number; cash: number; delivery_list: DayRow[]; cash_list: DayRow[] };

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** WhatsApp-ready summary, e.g. to send to the owner at night. */
export function dayReportText(r: DayReport, who: string): string {
  return [
    `Waterdrop · ${who} · ${formatDate(r.date)}`,
    `Deliveries: ${r.deliveries}`,
    `Full cans given: ${r.full_cans}`,
    `Empty cans taken back: ${r.empty_cans}`,
    `Cash collected: ₹${Math.round(r.cash).toLocaleString("en-IN")}`,
  ].join("\n");
}

/**
 * Each person's day: deliveries, full cans given, empty cans collected and cash taken.
 * Delivery staff see their own; owner / manager can pick anyone on the team.
 */
export default function MyDay() {
  const { profile, supplierRole } = useAuth();
  const team = useTeam();
  const canPick = supplierRole === "owner" || supplierRole === "manager";
  const [date, setDate] = React.useState(todayISO());
  const [who, setWho] = React.useState<string>("");
  const user = who || profile?.id || "";
  const report = useQuery({
    queryKey: ["my-day", date, user],
    enabled: Boolean(user),
    queryFn: () => rpc<DayReport>("my_day_report", { p_date: date, p_user_id: who || null }),
    refetchInterval: 30_000,
  });
  const name = who ? firstWord(team.data?.find((m) => m.user_id === who)?.name ?? "") : firstWord(profile?.full_name ?? tr("Me"));
  const r = report.data;
  const stats = r ? [
    { label: tr("Deliveries"), value: String(r.deliveries), icon: Truck, tone: "bg-sky-50 text-sky-900" },
    { label: tr("Full cans given"), value: String(r.full_cans), icon: Droplet, tone: "bg-blue-50 text-blue-900" },
    { label: tr("Empty cans back"), value: String(r.empty_cans), icon: Recycle, tone: "bg-emerald-50 text-emerald-900" },
    { label: tr("Cash collected"), value: formatMoney(r.cash), icon: IndianRupee, tone: "bg-amber-50 text-amber-900" },
  ] : [];

  return (
    <div className="space-y-4">
      <PageHeader title={tr("My day")} description={tr("What you delivered, collected and the cash you took today.")} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-10 items-center gap-2 rounded-lg border bg-card px-3 text-sm">
          <CalendarDays className="h-4 w-4 text-muted-foreground" />
          <input type="date" aria-label={tr("Date")} max={todayISO()} value={date} onChange={(e) => setDate(e.target.value || todayISO())} className="bg-transparent outline-none" />
        </label>
        {canPick && team.data && team.data.length > 1 && (
          <select aria-label={tr("Team member")} data-testid="day-who" className="h-10 rounded-lg border bg-card px-2 text-sm" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{tr("Me")}</option>
            {team.data.filter((m) => m.user_id !== profile?.id).map((m) => <option key={m.user_id} value={m.user_id}>{firstWord(m.name)}</option>)}
          </select>
        )}
        {r && (
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => openExternal(`https://wa.me/?text=${encodeURIComponent(dayReportText(r, name))}`)}>
            <Share2 /> {tr("Share on WhatsApp")}
          </Button>
        )}
      </div>
      {report.isLoading ? <LoadingState rows={3} /> : report.error ? <ErrorState error={report.error} onRetry={report.refetch} /> : r && (
        <>
          <div className="grid grid-cols-2 gap-3" data-testid="day-stats">
            {stats.map((s) => (
              <div key={s.label} className={`rounded-2xl p-4 ${s.tone}`}>
                <s.icon className="h-5 w-5 opacity-70" />
                <p className="mt-1 text-2xl font-extrabold tabular-nums">{s.value}</p>
                <p className="text-sm font-medium opacity-80">{s.label}</p>
              </div>
            ))}
          </div>
          {r.deliveries === 0 && r.cash_list.length === 0 ? (
            <EmptyState icon={Truck} title={tr("Nothing yet for this day")} description={tr("Deliveries and cash you record show up here.")} />
          ) : (
            <Card><CardContent className="divide-y p-0">
              {[...r.delivery_list.map((d) => ({ ...d, kind: "d" as const })), ...r.cash_list.map((c) => ({ ...c, kind: "c" as const }))]
                .sort((a, b) => a.at.localeCompare(b.at)).map((x) => (
                  <Link key={`${x.kind}${x.id}`} to={`/supplier/customers/${x.customer_id}`} className="flex items-center gap-3 p-3 hover:bg-secondary/60">
                    <span className="w-16 shrink-0 text-xs text-muted-foreground">{time(x.at)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{x.customer_name}</span>
                      {x.kind === "d" && x.address && <span className="block truncate text-xs text-muted-foreground">{x.address}</span>}
                    </span>
                    {x.kind === "d"
                      ? <span className="text-right text-sm"><b>{x.full}</b> {cansWord(x.full ?? 0)}{(x.empty ?? 0) > 0 && <span className="block text-xs text-emerald-700">{x.empty} {tr("empty back")}</span>}</span>
                      : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-sm font-bold text-amber-900">{formatMoney(x.amount)}</span>}
                  </Link>
                ))}
            </CardContent></Card>
          )}
        </>
      )}
    </div>
  );
}
