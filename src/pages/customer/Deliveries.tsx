import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, PackageCheck } from "lucide-react";
import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { useCustomer } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { StatusBadge } from "@/components/water/StatusBadge";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { useCustomerDeliveries } from "@/lib/queries";
import { rpc } from "@/lib/supabase";
import type { Delivery } from "@/types/db";
import { Stars } from "@/components/water/Stars";
import { useCustomerFeedback } from "@/lib/feedback";
import { cansWord, tr } from "@/i18n";

export function ConfirmDialog({ delivery, onClose, later }: { delivery: Delivery; onClose: () => void; later?: boolean }) {
  const qc = useQueryClient();
  const sent = delivery.actual_quantity;
  // Most of the time the count is right: one tap. Only if it differs, type the number you got.
  const [different, setDifferent] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [note, setNote] = React.useState("");
  const qty = different ? Math.max(0, Math.min(1000, Number(typed) || 0)) : sent;
  const confirm = useAction(
    () => rpc("confirm_delivery", { p_delivery_id: delivery.id, p_received_quantity: qty, p_note: note || null }),
    { success: tr("{n} {cans} added to your stock", { n: qty, cans: cansWord(qty) }), onSuccess: () => { qc.invalidateQueries(); onClose(); } },
  );
  const changed = different && typed !== "" && qty !== sent;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={tr("Check your cans once")} description={tr("Your supplier delivered on {date}.", { date: formatDate(delivery.delivery_date) })}>
        <div className="rounded-2xl bg-primary/5 py-5 text-center">
          <p className="text-5xl font-extrabold text-primary">{sent}</p>
          <p className="mt-1 text-sm font-medium">{tr("full {cans} delivered", { cans: cansWord(sent) })}</p>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{tr("Please count the full cans at your place once. If the count is right, confirm.")}</p>
        {!different ? (
          <>
            <Button size="lg" className="mt-4 w-full" loading={confirm.isPending} onClick={() => confirm.mutate(undefined)}>
              <CheckCircle2 />{" "}{tr("Yes, I got {n} {cans}", { n: sent, cans: cansWord(sent) })}
            </Button>
            <Button variant="ghost" className="mt-1 w-full" onClick={() => setDifferent(true)}>{tr("The count is different")}</Button>
            {later && <Button variant="ghost" className="w-full text-muted-foreground" onClick={onClose} data-testid="confirm-later">{tr("Later")}</Button>}
          </>
        ) : (
          <div className="mt-4 space-y-3">
            <Field label={tr("How many full cans did you get?")} htmlFor="got">
              <Input id="got" type="number" inputMode="numeric" min={0} max={1000} autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} className="h-14 text-center text-2xl font-bold" />
            </Field>
            {changed && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{tr("Your supplier will be told, and you'll be billed only for {n} {cans}.", { n: qty, cans: cansWord(qty) })}</p>}
            <Field label={tr("Note (optional)")} htmlFor="note">
              <Input id="note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Button size="lg" className="w-full" disabled={typed === ""} loading={confirm.isPending} onClick={() => confirm.mutate(undefined)}>
              <CheckCircle2 />{" "}{tr("Confirm {n} {cans}", { n: qty, cans: cansWord(qty) })}
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => { setDifferent(false); setTyped(""); }}>{tr("Back")}</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RateDelivery({ deliveryId, customerId, current }: { deliveryId: string; customerId: string; current: number }) {
  const qc = useQueryClient();
  const rate = useAction((n: number) => rpc("submit_feedback", { p_customer_id: customerId, p_kind: "rating", p_rating: n, p_delivery_id: deliveryId }), {
    success: tr("Thanks for rating!"), onSuccess: () => qc.invalidateQueries({ queryKey: ["feedback"] }),
  });
  return <Stars value={rate.variables ?? current} size="sm" label={tr("Rate this delivery")} onChange={(n) => rate.mutate(n)} />;
}

export default function CustomerDeliveries() {
  const customer = useCustomer();
  const { data, isLoading, error, refetch } = useCustomerDeliveries(customer.id);
  const [confirming, setConfirming] = React.useState<Delivery | null>(null);
  const feedback = useCustomerFeedback(customer.id);
  const ratingOf = (id: string) => feedback.data?.find((f) => f.kind === "rating" && f.delivery_id === id)?.rating ?? 0;
  const pending = data?.filter((d) => d.status === "awaiting_confirmation") ?? [];
  const history = data?.filter((d) => d.status !== "awaiting_confirmation") ?? [];
  // Opened from the delivery pop-up: show the confirm box for the oldest waiting delivery.
  const [params, setParams] = useSearchParams();
  const wantConfirm = params.get("confirm") === "1";
  React.useEffect(() => {
    if (!wantConfirm || !data) return;
    if (pending.length) setConfirming(pending[pending.length - 1]);
    setParams((p) => { p.delete("confirm"); return p; }, { replace: true });
  }, [wantConfirm, data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <PageHeader title={tr("Deliveries")} description={tr("Only cans you confirm are added to your stock and bill.")} />
      {isLoading ? <LoadingState /> : error ? <ErrorState error={error} onRetry={refetch} /> : (
        <div className="space-y-6">
          {pending.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold">{tr("Waiting for your confirmation")}</h2>
              {pending.map((d) => (
                <Card key={d.id} className="border-amber-300 bg-amber-50/60">
                  <CardContent className="flex items-center gap-4 p-4">
                    <PackageCheck className="h-8 w-8 text-amber-600" />
                    <div className="flex-1">
                      <p className="font-bold">{d.actual_quantity}{" "}{tr("cans delivered")}</p>
                      <p className="text-sm text-muted-foreground">{formatDate(d.delivery_date, "EEE, d MMM")}{d.empty_cans_collected > 0 ? ` · ${d.empty_cans_collected} empty cans taken back` : ""}{d.notes ? ` · ${d.notes}` : ""}</p>
                    </div>
                    <Button onClick={() => setConfirming(d)}>{tr("Confirm")}</Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
          <Card>
            <CardHeader><CardTitle className="text-sm">{tr("Delivery history")}</CardTitle></CardHeader>
            <CardContent>
              {!history.length ? <EmptyState title={tr("No deliveries yet")} /> : (
                <ul className="divide-y">
                  {history.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="text-sm font-medium">{formatDate(d.delivery_date, "EEE, d MMM")}</p>
                        {(d.expected_quantity !== d.actual_quantity || d.adjusted_quantity !== 0 || d.empty_cans_collected > 0) && (
                          <p className="text-xs text-muted-foreground">
                            {d.expected_quantity !== d.actual_quantity && <>{tr("Expected")}{" "}{d.expected_quantity}{" "}{tr("· Supplier recorded")}{" "}{d.actual_quantity}</>}
                            {d.adjusted_quantity !== 0 && ` · Corrected ${d.adjusted_quantity > 0 ? "+" : ""}${d.adjusted_quantity}`}
                            {d.empty_cans_collected > 0 && ` · ${d.empty_cans_collected} empty taken back`}
                          </p>
                        )}
                        {d.auto_confirmed_at ? <p className="text-xs text-amber-700">{tr("Confirmed automatically after 3 days")}</p>
                          : d.customer_note && <p className="text-xs text-muted-foreground">“{d.customer_note}”</p>}
                      </div>
                      <div className="text-right">
                        {d.status === "confirmed" ? <p className="text-base font-bold">{(d.confirmed_quantity ?? 0) + d.adjusted_quantity}</p> : null}
                        <StatusBadge status={d.status} />
                        {d.status === "confirmed" && (d.discrepancy ?? 0) < 0 && <p className="mt-1 text-xs font-semibold text-amber-700">{-(d.discrepancy ?? 0)}{" "}{tr("short")}</p>}
                        {d.status === "confirmed" && <div className="mt-1"><RateDelivery deliveryId={d.id} customerId={customer.id} current={ratingOf(d.id)} /></div>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      {confirming && <ConfirmDialog delivery={confirming} onClose={() => setConfirming(null)} />}
    </div>
  );
}
