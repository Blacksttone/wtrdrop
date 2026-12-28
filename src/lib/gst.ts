/** CGST + SGST lines when Waterdrop charged GST on this bill. */
export function gstRows(b: { tax_rate?: number; tax_amount?: number }): [string, number][] {
  const tax = Number(b.tax_amount ?? 0);
  if (tax <= 0) return [];
  const half = Math.round((tax / 2) * 100) / 100, rate = Number(b.tax_rate ?? 0) / 2;
  return [[`CGST @ ${rate}%`, half], [`SGST @ ${rate}%`, Math.round((tax - half) * 100) / 100]];
}
