import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";

export interface Feedback {
  id: string; supplier_id: string; customer_id: string; delivery_id: string | null; kind: "rating" | "complaint";
  rating: number | null; category: string | null; message: string | null; status: "open" | "resolved";
  supplier_reply: string | null; replied_at: string | null; created_at: string;
  customers?: { customer_name: string; address: string } | null;
}

export const COMPLAINT_TYPES: [string, string][] = [
  ["leak", "Leaking can"], ["late", "Late delivery"], ["dirty", "Dirty can"], ["short", "Fewer cans"],
  ["taste", "Taste / smell"], ["behaviour", "Delivery person"], ["other", "Other"],
];
export const complaintLabel = (k: string | null) => COMPLAINT_TYPES.find(([v]) => v === k)?.[1] ?? "Other";

export function useCustomerFeedback(customerId: string) {
  return useQuery({
    queryKey: ["feedback", "customer", customerId],
    queryFn: async () => {
      const { data, error } = await supabase.from("customer_feedback").select("*").eq("customer_id", customerId).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data as Feedback[];
    },
  });
}
