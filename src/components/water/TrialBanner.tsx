import { useQuery } from "@tanstack/react-query";
import { ChevronRight, CreditCard, Gift } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDate, formatMoney } from "@/lib/format";
import { rpc, supabase } from "@/lib/supabase";
import { tr } from "@/i18n";

interface Trial { role: "supplier" | "customer"; active: boolean; days_left?: number; ends_on?: string; trial_days?: number }

export function useTrial() {
  return useQuery({ queryKey: ["trial-status"], queryFn: () => rpc<Trial | null>("my_trial_status"), staleTime: 30 * 60_000 });
}

/**
 * Free-trial banner. Supplier: "Free trial · 32 days left", then after the trial
 * "Waterdrop bill ₹99 due — Pay now". Customer: "App fee free for 32 more days".
 */
export function TrialBanner({ role }: { role: "supplier" | "customer" }) {
  const t = useTrial();
  const unpaid = useQuery({
    queryKey: ["platform-invoices", "banner"],
    enabled: role === "supplier" && t.data != null && !t.data.active,
    queryFn: async () => {
      const { data } = await supabase.from("platform_invoices").select("total, due_date").eq("status", "unpaid");
      return (data ?? []).reduce((s, r) => s + Number(r.total), 0);
    },
  });
  if (!t.data || t.data.role !== role) return null;
  if (t.data.active) {
    const days = t.data.days_left ?? 0;
    return (
      <Link to={role === "supplier" ? "/supplier/waterdrop-bill" : "/app/waterdrop-fee"} data-testid="trial-banner"
        className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
        <Gift className="h-5 w-5 shrink-0" />
        <div className="flex-1 text-sm">
          <p className="font-semibold">{tr("Free trial · {n} days left", { n: days })}</p>
          <p>{role === "supplier"
            ? tr("No Waterdrop fees until {date}. See your plan after the trial.", { date: formatDate(t.data.ends_on, "d MMM yyyy") })
            : tr("No Waterdrop app fee until {date}.", { date: formatDate(t.data.ends_on, "d MMM yyyy") })}</p>
        </div>
        <ChevronRight className="h-5 w-5" />
      </Link>
    );
  }
  if (role === "supplier" && (unpaid.data ?? 0) > 0) {
    return (
      <Link to="/supplier/waterdrop-bill" data-testid="pay-banner" className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
        <CreditCard className="h-5 w-5 shrink-0" />
        <div className="flex-1 text-sm">
          <p className="font-semibold">{tr("Waterdrop bill due: {amt}", { amt: formatMoney(unpaid.data ?? 0) })}</p>
          <p>{tr("Pay by the 10th to keep everything running. Tap to pay online or by UPI.")}</p>
        </div>
        <ChevronRight className="h-5 w-5" />
      </Link>
    );
  }
  return null;
}
