import type { FeeSlab, SupplierPlanPrices } from "@/types/db";
import { formatMoney } from "@/lib/format";

/** One line per supplier plan, plus the "above the last plan" line. */
export function supplierPlanLines(p: SupplierPlanPrices) {
  const lines = p.tiers.map((t, i) => {
    const from = i === 0 ? 1 : p.tiers[i - 1].max + 1;
    return { plan: i + 1, who: `${from}–${t.max} customers`, price: Number(t.fee) === 0 ? "Free" : `${formatMoney(t.fee)} a month` };
  });
  const last = p.tiers[p.tiers.length - 1];
  if (last) {
    lines.push({ plan: p.tiers.length + 1, who: `${last.max + 1}+ customers`, price: Number(p.extra_per_customer) > 0
      ? `${formatMoney(p.top_fee)} + ${formatMoney(p.extra_per_customer)} per customer above ${last.max}` : `${formatMoney(p.top_fee)} a month` });
  }
  return lines;
}

/** "First 30 cans ₹1.50 each" style lines for a slab list. */
export function slabLines(slabs: FeeSlab[]) {
  return slabs.map((s, i) => {
    const from = i === 0 ? 1 : (slabs[i - 1].upto ?? 0) + 1;
    const range = s.upto == null ? (i === 0 ? "Every can" : `Above ${from - 1} cans`) : i === 0 ? `First ${s.upto} cans` : `Cans ${from}–${s.upto}`;
    return { range, rate: `${formatMoney(s.rate)} each` };
  });
}

/** Same rule as the server's slab_fee(): each rate only applies to the cans in its slab. */
export function slabFee(cans: number, slabs: FeeSlab[]) {
  let prev = 0;
  let total = 0;
  for (const s of slabs) {
    const upto = s.upto ?? cans;
    total += Math.max(Math.min(cans, upto) - prev, 0) * Number(s.rate);
    if (s.upto == null || cans <= s.upto) break;
    prev = s.upto;
  }
  return Math.round(total * 100) / 100;
}

/** Home plan lines: single steps by cans a month, family free cans then a flat fee, bulk order extra. */
export function homePlanLines(h: {
  single_tiers?: { max: number; fee: number }[]; single_top_fee?: number; family_free_cans?: number; family_fee?: number; bulk_order_fee?: number;
}) {
  const tiers = h.single_tiers ?? [];
  const single = tiers.map((t, i) => {
    const from = i === 0 ? 1 : tiers[i - 1].max + 1;
    return { cans: from === t.max ? `${t.max}` : `${from}–${t.max}`, fee: Number(t.fee) };
  });
  const last = tiers[tiers.length - 1];
  if (last && h.single_top_fee != null) single.push({ cans: `${last.max + 1}+`, fee: Number(h.single_top_fee) });
  return { single, familyFree: h.family_free_cans ?? 15, familyFee: Number(h.family_fee ?? 29), bulkFee: Number(h.bulk_order_fee ?? 10) };
}

/** Same rule as the server's tier_fee(): the step whose "max" covers the cans; above the last → top fee. */
export function tierFee(cans: number, tiers: { max: number; fee: number }[], top: number) {
  const t = [...tiers].sort((a, b) => a.max - b.max).find((x) => cans <= x.max);
  return t ? Number(t.fee) : Number(top);
}
