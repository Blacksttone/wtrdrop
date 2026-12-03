import { useQueryClient } from "@tanstack/react-query";
import { MessageSquareWarning, Send } from "lucide-react";
import * as React from "react";
import { useCustomer } from "@/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { EmptyState, LoadingState, PageHeader } from "@/components/ui/states";
import { WaterQualityCard } from "@/components/water/Quality";
import { Stars } from "@/components/water/Stars";
import { COMPLAINT_TYPES, complaintLabel, useCustomerFeedback } from "@/lib/feedback";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

/** Complaints to the supplier, their replies, and the supplier's water details. */
export default function CustomerHelp() {
  const customer = useCustomer();
  const qc = useQueryClient();
  const list = useCustomerFeedback(customer.id);
  const [cat, setCat] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const send = useAction(() => rpc("submit_feedback", { p_customer_id: customer.id, p_kind: "complaint", p_category: cat, p_message: msg || null }), {
    success: tr("Sent to your supplier"), onSuccess: () => { setCat(""); setMsg(""); qc.invalidateQueries({ queryKey: ["feedback"] }); },
  });
  return (
    <div className="space-y-4">
      <PageHeader title={tr("Help & complaints")} description={tr("Tell your supplier about a problem. They will reply here.")} />
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><MessageSquareWarning className="h-5 w-5 text-primary" />{" "}{tr("New complaint")}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tr("What happened?")}>
            {COMPLAINT_TYPES.map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={cat === v} onClick={() => setCat(v)}
                className={cn("rounded-full border px-3 py-1.5 text-sm font-medium", cat === v ? "border-primary bg-primary text-white" : "hover:bg-secondary")}>{label}</button>
            ))}
          </div>
          <Textarea aria-label={tr("Details")} maxLength={1000} placeholder={tr("Details (optional)")} value={msg} onChange={(e) => setMsg(e.target.value)} />
          <Button className="w-full" disabled={!cat} loading={send.isPending} onClick={() => send.mutate(undefined)}><Send />{" "}{tr("Send to supplier")}</Button>
        </CardContent>
      </Card>
      <WaterQualityCard customerId={customer.id} />
      <Card>
        <CardHeader><CardTitle>{tr("Your messages")}</CardTitle></CardHeader>
        <CardContent>
          {list.isLoading ? <LoadingState rows={2} /> : !list.data?.length ? <EmptyState title={tr("Nothing yet")} description={tr("Complaints and ratings you send appear here.")} /> : (
            <ul className="divide-y">
              {list.data.map((f) => (
                <li key={f.id} className="space-y-1 py-3 text-sm">
                  <div className="flex items-center gap-2">
                    {f.kind === "rating" ? <Stars value={f.rating ?? 0} size="sm" /> : <b>{complaintLabel(f.category)}</b>}
                    <span className="text-xs text-muted-foreground">{formatDate(f.created_at)}</span>
                    {f.kind === "complaint" && <Badge variant={f.status === "open" ? "warning" : "success"} className="ml-auto">{f.status === "open" ? tr("Open") : tr("Resolved")}</Badge>}
                  </div>
                  {f.message && <p>{f.message}</p>}
                  {f.supplier_reply && <p className="rounded-lg bg-secondary p-2"><b>{tr("Supplier:")}</b> {f.supplier_reply}</p>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
