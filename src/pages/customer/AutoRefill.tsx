import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarSync, Minus, Plus } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDate, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

interface Schedule { customer_id: string; weekdays: number[]; quantity: number; active: boolean; skip_until: string | null }

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const describeDays = (d: number[]) => (d.length === 7 ? "every day" : `every ${[...d].sort().map((x) => DAYS[x]).join(", ")}`);

/** "Every Mon & Thu, 4 cans" — orders placed automatically at 6 AM on those days. */
export function AutoRefillCard({ customerId, defaultQty = 2 }: { customerId: string; defaultQty?: number }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["refill-schedule", customerId],
    queryFn: async () => {
      const { data, error } = await supabase.from("refill_schedules").select("*").eq("customer_id", customerId).maybeSingle();
      if (error) throw error;
      return data as Schedule | null;
    },
  });
  const s = q.data;
  const [editing, setEditing] = React.useState(false);
  const [days, setDays] = React.useState<number[]>([1, 4]);
  const [qty, setQty] = React.useState(defaultQty);
  const [skip, setSkip] = React.useState("");
  const open = () => { setDays(s?.weekdays ?? [1, 4]); setQty(s?.quantity ?? defaultQty); setSkip(""); setEditing(true); };
  const save = useAction((v: { active: boolean; skip?: string | null }) => rpc("set_refill_schedule", {
    p_customer_id: customerId, p_weekdays: editing ? days : s!.weekdays, p_quantity: editing ? qty : s!.quantity,
    p_active: v.active, p_skip_until: v.skip ?? null,
  }), { success: tr("Auto refill saved"), onSuccess: () => { setEditing(false); qc.invalidateQueries({ queryKey: ["refill-schedule"] }); } });
  const skipped = s?.skip_until && s.skip_until > todayISO();

  return (
    <Card>
      <CardContent className="space-y-3 p-3">
        <div className="flex items-center gap-3">
          <CalendarSync className="h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1 text-sm">
            <span className="font-semibold">{tr("Auto refill")}</span>{" "}
            {s?.active ? (
              <span className="text-muted-foreground">· {s.quantity}{" "}{tr("cans")}{" "}{describeDays(s.weekdays)}
                {skipped ? ` · ${tr("Paused till")} ${formatDate(s.skip_until, "d MMM")}` : ""}</span>
            ) : <span className="text-muted-foreground">· {tr("Off")}</span>}
          </div>
          {!editing && <Button size="sm" variant="ghost" className="text-primary" onClick={open}>{s?.active ? tr("Change") : tr("Set up")}</Button>}
        </div>
        {editing && !s?.active && <p className="text-xs text-muted-foreground">{tr("Set your days once. On those days, if your cans are low, the order goes to your supplier by itself.")}</p>}
        {s?.active && editing && (
          <div className="flex flex-wrap gap-2">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">{tr("Pause till")}
              <Input type="date" className="h-8 w-40" min={todayISO()} value={skip} onChange={(e) => setSkip(e.target.value)} aria-label={tr("Pause till")} />
            </label>
            <Button size="sm" variant="outline" disabled={!skip} loading={save.isPending} onClick={() => save.mutate({ active: true, skip })}>{tr("Pause")}</Button>
            {skipped && <Button size="sm" variant="outline" onClick={() => save.mutate({ active: true, skip: null })}>{tr("Resume now")}</Button>}
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => save.mutate({ active: false })}>{tr("Turn off")}</Button>
          </div>
        )}
        {editing && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr("Days")}>
              {DAYS.map((d, i) => (
                <button key={d} type="button" aria-pressed={days.includes(i)}
                  onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}
                  className={cn("h-10 w-11 rounded-lg border text-sm font-semibold", days.includes(i) ? "border-primary bg-primary text-white" : "hover:bg-secondary")}>{d}</button>
              ))}
            </div>
            <div className="flex items-center justify-center gap-5">
              <Button variant="outline" size="icon" className="h-11 w-11 rounded-full" aria-label={tr("Fewer cans")} onClick={() => setQty(Math.max(1, qty - 1))}><Minus /></Button>
              <span className="w-24 text-center"><span className="text-3xl font-extrabold tabular-nums">{qty}</span> <span className="text-sm text-muted-foreground">{tr("cans")}</span></span>
              <Button variant="outline" size="icon" className="h-11 w-11 rounded-full" aria-label={tr("More cans")} onClick={() => setQty(Math.min(1000, qty + 1))}><Plus /></Button>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setEditing(false)}>{tr("Cancel")}</Button>
              <Button className="flex-1" disabled={!days.length} loading={save.isPending} onClick={() => save.mutate({ active: true })}>{tr("Save")}</Button>
            </div>
            <p className="text-center text-xs text-muted-foreground">{tr("No order is placed if you still have cans, or are still waiting for water.")}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
