import { useQuery } from "@tanstack/react-query";
import { rpc } from "./supabase";

export interface TeamMember {
  user_id: string; name: string; role: "owner" | "manager" | "delivery"; on_duty: boolean; last_seen: string | null;
  latitude: number | null; longitude: number | null; open_orders: number;
}

/** Owner + active co-workers with duty status. */
export function useTeam() {
  return useQuery({ queryKey: ["supplier-team"], queryFn: () => rpc<TeamMember[]>("supplier_team"), refetchInterval: 60_000 });
}

export const firstWord = (s: string) => s.trim().split(/\s+/)[0] || s;
