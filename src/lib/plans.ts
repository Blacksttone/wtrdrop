import type { SupplierPlanPrices } from "@/types/db";
import { formatMoney } from "@/lib/format";

/** "Plan 1 · 1–10 customers · ₹29" style lines for the supplier plans. */
export function supplierPlanLines(p: SupplierPlanPrices) {
  return [
    { plan: 1, who: `1–${p.t1_max} home customers`, price: `${formatMoney(p.t1_fee)} a month` },
    { plan: 2, who: `${p.t1_max + 1}–${p.t2_max} home customers`, price: `${formatMoney(p.t2_fee)} a month` },
    { plan: 3, who: `${p.t2_max + 1}+ home customers`, price: `${formatMoney(p.t3_per_customer)} × every home customer` },
  ];
}
