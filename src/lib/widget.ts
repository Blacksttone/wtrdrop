import { registerPlugin } from "@capacitor/core";
import { formatDate } from "./format";
import { isNativeApp } from "./native";

interface WaterWidgetPlugin {
  update(o: { cans: string; line: string; level: string }): Promise<void>;
  clear(): Promise<void>;
}
const WaterWidget = registerPlugin<WaterWidgetPlugin>("WaterWidget");

/** Text for the home-screen widget. */
export function widgetLine(p: { stock_confirmed: boolean; predicted_empty_date: string | null; days_remaining: number | null; order_now: boolean }) {
  if (!p.stock_confirmed) return "Confirm your stock in the app";
  if (p.order_now) return "Time to refill · tap to order";
  if (p.predicted_empty_date) return `Runs out ${formatDate(p.predicted_empty_date, "EEE, d MMM")}`;
  return "Water stock";
}

/** Sends the latest numbers to the Android widget (no-op on the web). */
export async function updateWidget(p: { current_stock: number; stock_confirmed: boolean; level: string; predicted_empty_date: string | null; days_remaining: number | null; order_now: boolean }) {
  if (!isNativeApp) return;
  try {
    await WaterWidget.update({ cans: p.stock_confirmed ? String(p.current_stock) : "?", line: widgetLine(p), level: p.level });
  } catch { /* older app build without the widget */ }
}

export async function clearWidget() {
  if (!isNativeApp) return;
  try { await WaterWidget.clear(); } catch { /* ignore */ }
}
