import { useQuery } from "@tanstack/react-query";
import { rpc } from "./supabase";
import type { PublicPlans } from "@/types/db";

export interface BusinessInfo {
  legal_name?: string; brand?: string; address?: string; phone?: string; email?: string; grievance_officer?: string; gstin?: string; city?: string;
}
export interface PublicInfo {
  business: BusinessInfo;
  pricing: { home: number; store_branch: number; company_single: number; company_head: number; company_extra_branch: number; supplier: number; coworker: number };
  updated_at: string;
}

/** Business details + prices for the public policy pages (no login needed). */
export function usePublicInfo() {
  return useQuery({ queryKey: ["public-business-info"], queryFn: () => rpc<PublicInfo>("public_business_info"), staleTime: 10 * 60_000 });
}

/** Current Waterdrop plans (supplier, home, store, company) for the pricing page. */
export function usePublicPlans() {
  return useQuery({ queryKey: ["public-plans"], queryFn: () => rpc<PublicPlans>("public_plans"), staleTime: 10 * 60_000 });
}
