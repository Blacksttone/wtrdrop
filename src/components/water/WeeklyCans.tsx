import { useQueryClient } from "@tanstack/react-query";
import { CalendarRange, FileBadge, Minus, Plus, ShieldAlert } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAction } from "@/lib/hooks";
import { rpc } from "@/lib/supabase";
import { pl, tr } from "@/i18n";

/** Cans per day from a weekly need, rounded to 1 decimal. */
export const perDay = (weekly: number) => Math.round((weekly / 7) * 10) / 10;

/** How many cans this customer needs in a week. Editable by the customer and their supplier. */
export function WeeklyCansCard({ customerId, value, canEdit = true, forSupplier = false, onSaved }: {
  customerId: string; value: number | null; canEdit?: boolean; forSupplier?: boolean; onSaved?: () => void;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const [n, setN] = React.useState(value ?? 7);
  React.useEffect(() => { if (!editing) setN(value ?? 7); }, [value, editing]);
  const save = useAction(() => rpc("set_weekly_required_cans", { p_customer_id: customerId, p_cans: n }), {
    success: tr("Weekly cans saved"),
    onSuccess: () => { qc.invalidateQueries(); setEditing(false); onSaved?.(); },
  });
  const who = forSupplier ? "This customer needs" : "You need";
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <CalendarRange className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="flex-1 text-sm">
            <p className="font-semibold">{tr("Weekly required cans")}</p>
            {value ? (
              <p className="text-muted-foreground">{who} <b className="text-foreground">{value}{" "}{tr("can")}{pl(value)}</b>{" "}{tr("a week (about")}{" "}{perDay(value)}{" "}{tr("a day).")}</p>
            ) : (
              <p className="text-muted-foreground">{tr("Not set yet.")}{" "}{forSupplier ? tr("Add it to plan your weekly load.") : tr("Tell your supplier how many cans you need in a week.")}</p>
            )}
          </div>
          {canEdit && !editing && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{value ? tr("Change") : tr("Set")}</Button>}
        </div>
        {editing && (
          <div className="space-y-3">
            <div className="flex items-center justify-center gap-5">
              <Button variant="outline" size="icon" className="h-12 w-12 rounded-full" aria-label={tr("One less")} onClick={() => setN(Math.max(1, n - 1))}><Minus /></Button>
              <span className="w-16 text-center text-4xl font-extrabold tabular-nums" aria-live="polite">{n}</span>
              <Button variant="outline" size="icon" className="h-12 w-12 rounded-full" aria-label={tr("One more")} onClick={() => setN(Math.min(1000, n + 1))}><Plus /></Button>
            </div>
            <p className="text-center text-xs text-muted-foreground">{tr("cans a week · about")}{" "}{perDay(n)}{" "}{tr("a day")}</p>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setEditing(false)}>{tr("Cancel")}</Button>
              <Button className="flex-1" loading={save.isPending} onClick={() => save.mutate(undefined)}>{tr("Save")}</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Minimum full cans to keep: when stock reaches this, a refill is suggested. Customer and supplier can set it. */
export function MinimumCansCard({ customerId, value, forSupplier = false, onSaved }: {
  customerId: string; value: number; forSupplier?: boolean; onSaved?: () => void;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const [n, setN] = React.useState(value || 2);
  React.useEffect(() => { if (!editing) setN(value || 2); }, [value, editing]);
  const save = useAction(() => rpc("set_minimum_cans", { p_customer_id: customerId, p_cans: n }), {
    success: tr("Minimum cans saved"),
    onSuccess: () => { qc.invalidateQueries(); setEditing(false); onSaved?.(); },
  });
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="flex-1 text-sm">
            <p className="font-semibold">{tr("Minimum cans to keep")}</p>
            <p className="text-muted-foreground">
              {forSupplier ? tr("When they have") : tr("When you have")} <b className="text-foreground">{value}{" "}{tr("can")}{pl(value)}</b>{" "}{tr("or fewer,")}{" "}{forSupplier ? tr("they get") : tr("you get")}{" "}{tr("a refill reminder.")}
            </p>
          </div>
          {!editing && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{tr("Change")}</Button>}
        </div>
        {editing && (
          <div className="space-y-3">
            <div className="flex items-center justify-center gap-5">
              <Button variant="outline" size="icon" className="h-12 w-12 rounded-full" aria-label={tr("One less")} onClick={() => setN(Math.max(1, n - 1))}><Minus /></Button>
              <span className="w-16 text-center text-4xl font-extrabold tabular-nums" aria-live="polite">{n}</span>
              <Button variant="outline" size="icon" className="h-12 w-12 rounded-full" aria-label={tr("One more")} onClick={() => setN(Math.min(100, n + 1))}><Plus /></Button>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setEditing(false)}>{tr("Cancel")}</Button>
              <Button className="flex-1" loading={save.isPending} onClick={() => save.mutate(undefined)}>{tr("Save")}</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Customer's GSTIN (shops and companies) printed on their bills. Customer admins and the supplier can set it. */
export function GstinCard({ customerId, value, forSupplier = false, onSaved }: {
  customerId: string; value: string | null | undefined; forSupplier?: boolean; onSaved?: () => void;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const [v, setV] = React.useState(value ?? "");
  React.useEffect(() => { if (!editing) setV(value ?? ""); }, [value, editing]);
  const save = useAction(() => rpc("set_customer_gstin", { p_customer_id: customerId, p_gstin: v.trim() || null }), {
    success: tr("GST number saved"),
    onSuccess: () => { qc.invalidateQueries(); setEditing(false); onSaved?.(); },
  });
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <FileBadge className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="flex-1 text-sm">
            <p className="font-semibold">{tr("GST number (GSTIN)")}</p>
            <p className="text-muted-foreground">{value ? <b className="tracking-wide text-foreground">{value}</b> : forSupplier ? tr("Not added. Add it if this customer needs GST bills.") : tr("Add it if your shop or company needs GST bills.")}</p>
          </div>
          {!editing && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{value ? tr("Change") : tr("Add")}</Button>}
        </div>
        {editing && (
          <div className="space-y-2">
            <Input aria-label={tr("GSTIN")} maxLength={15} placeholder={tr("33ABCDE1234F1Z5")} className="uppercase tracking-wide" value={v} onChange={(e) => setV(e.target.value.toUpperCase())} />
            <p className="text-xs text-muted-foreground">{tr("15 characters. Leave empty to remove. Shown on bills made from now on.")}</p>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setEditing(false)}>{tr("Cancel")}</Button>
              <Button className="flex-1" loading={save.isPending} onClick={() => save.mutate(undefined)}>{tr("Save")}</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
