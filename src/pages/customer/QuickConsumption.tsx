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
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 font-semibold"><Droplet className="h-4 w-4 text-primary" /> Cans {word} today</p>
          <Link to="/app/consumption" className="text-sm text-primary">History</Link>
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
                "h-14 rounded-xl border-2 text-lg font-bold transition-colors disabled:opacity-60",
                shown === n ? (picked != null ? "border-primary bg-primary/10 text-primary" : "border-primary bg-primary text-white") : "border-border bg-card hover:border-primary/50",
              )}
            >
              {n}
            </button>
          ))}
        </div>
        {picked != null && picked !== current ? (
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setPicked(null)}>Cancel</Button>
            <Button className="flex-1" loading={save.isPending} onClick={() => save.mutate(picked)}><Check /> Confirm {picked} can{picked === 1 ? "" : "s"}</Button>
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            {current == null ? `Choose how many cans you ${word} today, then confirm.` : todayRec?.source === "auto" ? "Recorded automatically from your daily setting. Choose a number to correct it." : `Recorded: ${current} can${current === 1 ? "" : "s"}. Choose a number to correct it.`}
          </p>
        )}
        {isStore && <p className="mt-1 text-xs text-muted-foreground">More than 8? Use History to enter the exact number.</p>}
      </CardContent>
    </Card>
  );
}
