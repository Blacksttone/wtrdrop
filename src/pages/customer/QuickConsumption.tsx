import { useQueryClient } from "@tanstack/react-query";
import { Check, Droplet } from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAction } from "@/lib/hooks";
import { useConsumption } from "@/lib/queries";
import { rpc } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

/** "How many cans did we use (or sell, for a store) today?" — pick a number, then confirm. */
export function QuickConsumption({ customerId, today, isStore = false }: { customerId: string; today: string; isStore?: boolean }) {
  const qc = useQueryClient();
  const { data } = useConsumption(customerId, 7);
  const todayRec = data?.find((r) => r.consumption_date === today);
  const current = todayRec ? todayRec.quantity + todayRec.unmet_quantity : null;
  const [picked, setPicked] = React.useState<number | null>(null);
  const word = isStore ? "sold" : "used";
  const save = useAction(
    (qty: number) => rpc("record_consumption", { p_customer_id: customerId, p_quantity: qty, p_date: today }),
    { success: isStore ? "Today's sales saved" : "Today's usage saved", onSuccess: () => { setPicked(null); qc.invalidateQueries(); } },
  );
  const shown = picked ?? current;
  return (
    <Card>
      <CardContent className="p-3">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-sm font-semibold"><Droplet className="h-4 w-4 text-primary" />{" "}{isStore ? tr("Cans sold today") : tr("Cans used today")}</p>
          <Link to="/app/consumption" className="text-xs text-muted-foreground">{tr("History")}</Link>
        </div>
        <div className="mt-3 grid grid-cols-5 gap-2" role="radiogroup" aria-label={`Cans ${word} today`}>
          {(isStore ? [0, 2, 4, 6, 8] : [0, 1, 2, 3, 4]).map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              disabled={save.isPending}
              onClick={() => setPicked(n)}
              aria-checked={shown === n}
              className={cn(
                "h-11 rounded-xl border-2 text-base font-bold transition-colors disabled:opacity-60",
                shown === n ? (picked != null ? "border-primary bg-primary/10 text-primary" : "border-primary bg-primary text-white") : "border-border bg-card hover:border-primary/50",
              )}
            >
              {n}
            </button>
          ))}
        </div>
        {picked != null && picked !== current ? (
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setPicked(null)}>{tr("Cancel")}</Button>
            <Button className="flex-1" loading={save.isPending} onClick={() => save.mutate(picked)}><Check />{" "}{tr(picked === 1 ? "Confirm 1 can" : "Confirm {n} cans", { n: picked })}</Button>
          </div>
        ) : current != null && todayRec?.source === "auto" ? (
          <p className="mt-2 text-xs text-muted-foreground">{tr("Recorded automatically. Tap a number to correct it.")}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
