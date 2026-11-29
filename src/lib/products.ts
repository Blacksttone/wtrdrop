import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";

export interface Product {
  id: string; supplier_id: string; code: "case_1l" | "case_500ml"; name: string; bottles_per_case: number; price: number; active: boolean;
}
export interface OrderItem { order_id: string; product_id: string; quantity: number; unit_price: number }

export const PRODUCT_CODES: { code: Product["code"]; label: string; bottles: number }[] = [
  { code: "case_1l", label: "1 litre bottle case", bottles: 12 },
  { code: "case_500ml", label: "500 ml bottle case", bottles: 24 },
];

/** Bottle-case products of a supplier (customers see their own supplier's). */
export function useProducts(supplierId: string | undefined, activeOnly = true) {
  return useQuery({
    queryKey: ["products", supplierId, activeOnly],
    enabled: Boolean(supplierId),
    queryFn: async () => {
      let q = supabase.from("supplier_products").select("*").eq("supplier_id", supplierId!);
      if (activeOnly) q = q.eq("active", true);
      const { data, error } = await q.order("code");
      if (error) throw error;
      return data as Product[];
    },
  });
}

/** Bottle cases asked for with these orders. */
export function useOrderItems(orderIds: string[]) {
  return useQuery({
    queryKey: ["order-items", orderIds.join()],
    enabled: orderIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("order_items").select("*").in("order_id", orderIds);
      if (error) throw error;
      return data as OrderItem[];
    },
  });
}

export const itemsText = (items: OrderItem[], products: Product[] | undefined) =>
  items.map((i) => `${i.quantity} × ${products?.find((p) => p.id === i.product_id)?.name ?? "bottle case"}`).join(", ");
