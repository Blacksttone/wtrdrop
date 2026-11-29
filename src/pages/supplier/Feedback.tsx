import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquareWarning, Star } from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import { useSupplier } from "@/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/ui/states";
import { Stars } from "@/components/water/Stars";
import { complaintLabel, type Feedback } from "@/lib/feedback";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

function Reply({ f }: { f: Feedback }) {
  const qc = useQueryClient();
  const [text, setText] = React.useState("");
  const send = useAction(() => rpc("reply_feedback", { p_feedback_id: f.id, p_reply: text, p_resolve: true }), {
    success: "Reply sent", onSuccess: () => qc.invalidateQueries({ queryKey: ["feedback"] }),
  });
  return (
    <div className="mt-2 flex gap-2">
      <Textarea aria-label="Reply" className="min-h-[40px]" placeholder="Reply to the customer…" value={text} onChange={(e) => setText(e.target.value)} />
      <Button size="sm" disabled={text.trim().length < 2} loading={send.isPending} onClick={() => send.mutate(undefined)}>Reply & resolve</Button>
    </div>
  );
}

/** Customer complaints and delivery ratings for the supplier team. */
export default function SupplierFeedback() {
  const supplier = useSupplier();
  const [tab, setTab] = React.useState<"open" | "all" | "ratings">("open");
  const rating = useQuery({ queryKey: ["feedback", "rating", supplier.id], queryFn: async () => (await rpc<{ average: number | null; ratings: number; open_complaints: number }[]>("supplier_rating", { p_supplier_id: supplier.id }))[0] });
  const list = useQuery({
    queryKey: ["feedback", "supplier", supplier.id, tab],
    queryFn: async () => {
      let q = supabase.from("customer_feedback").select("*, customers(customer_name, address)").eq("supplier_id", supplier.id);
      q = tab === "ratings" ? q.eq("kind", "rating") : q.eq("kind", "complaint");
      if (tab === "open") q = q.eq("status", "open");
      const { data, error } = await q.order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data as Feedback[];
    },
  });
  const r = rating.data;
  return (
    <div className="space-y-4">
      <PageHeader title="Complaints & ratings" description="What your customers say. Reply quickly to keep them happy." />
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Rating (90 days)" value={r?.average != null ? `${r.average} ★` : "—"} hint={`${r?.ratings ?? 0} ratings`} icon={Star} />
        <StatCard label="Open complaints" value={r?.open_complaints ?? 0} icon={MessageSquareWarning} tone={r?.open_complaints ? "low" : "ok"} />
      </div>
      <div className="inline-flex rounded-lg bg-muted p-1" role="tablist">
        {([["open", "Open"], ["all", "All complaints"], ["ratings", "Ratings"]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn("rounded-md px-3 py-1.5 text-sm font-medium", tab === k ? "bg-card shadow-sm" : "text-muted-foreground")}>{label}</button>
        ))}
      </div>
      {list.isLoading ? <LoadingState /> : list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !list.data?.length ? (
        <EmptyState icon={MessageSquareWarning} title={tab === "open" ? "No open complaints" : "Nothing yet"} description="Customers can send complaints and rate deliveries from their app." />
      ) : (
        <div className="space-y-3">
          {list.data.map((f) => (
            <Card key={f.id}><CardContent className="p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/supplier/customers/${f.customer_id}`} className="font-semibold text-primary hover:underline">{f.customers?.customer_name}</Link>
                {f.kind === "rating" ? <Stars value={f.rating ?? 0} size="sm" /> : <Badge variant="warning">{complaintLabel(f.category)}</Badge>}
                <span className="ml-auto text-xs text-muted-foreground">{formatDate(f.created_at)}</span>
              </div>
              {f.message && <p className="mt-1">{f.message}</p>}
              {f.supplier_reply ? <p className="mt-2 rounded-lg bg-secondary p-2"><b>You:</b> {f.supplier_reply}</p> : f.kind === "complaint" && <Reply f={f} />}
            </CardContent></Card>
          ))}
        </div>
      )}
    </div>
  );
}
