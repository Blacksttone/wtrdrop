import { useQuery } from "@tanstack/react-query";
import { rpc } from "./supabase";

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
