/** Order queue: customers who are (almost) out of water first, then first come, first served. */
export type Level = "ok" | "low" | "critical" | "unknown";

const RANK: Record<string, number> = { critical: 0, low: 1, ok: 2, unknown: 2 };

export function sortByPriority<T extends { created_at: string; customer_id: string }>(orders: T[], levelOf: (customerId: string) => string | undefined): T[] {
  return [...orders].sort((a, b) => {
    const r = (RANK[levelOf(a.customer_id) ?? "ok"] ?? 2) - (RANK[levelOf(b.customer_id) ?? "ok"] ?? 2);
    return r !== 0 ? r : a.created_at.localeCompare(b.created_at);
  });
}
