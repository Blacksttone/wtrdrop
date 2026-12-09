import type { AccountType, Order } from "@/types/db";

const ROLE: Record<string, Record<AccountType, string>> = {
  owner: { home: "Owner", store: "Owner", company: "Owner" },
  admin: { home: "Admin", store: "Manager", company: "Manager" },
  member: { home: "Family member", store: "Staff", company: "Supervisor" },
};

/** "Ordered by Priya · Supervisor", or "Automatic order" when the app placed it. Null when nothing to show. */
export function orderedByText(o: Order): string | null {
  if (!o.created_by && !o.ordered_by_name) return "Automatic order";
  if (!o.ordered_by_name) return null;
  const type = o.customers?.customer_accounts?.account_type ?? "home";
  const role = o.ordered_by_role ? ROLE[o.ordered_by_role]?.[type] : null;
  return `Ordered by ${o.ordered_by_name}${role ? ` · ${role}` : ""}`;
}
