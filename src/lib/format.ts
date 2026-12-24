import { addDays, format, formatDistanceToNow, parseISO } from "date-fns";
import { ta as taLocale } from "date-fns/locale/ta";
import { hi as hiLocale } from "date-fns/locale/hi";
import { getLang } from "@/i18n";

const locale = () => (getLang() === "ta" ? { locale: taLocale } : getLang() === "hi" ? { locale: hiLocale } : undefined);

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export const formatMoney = (n: number | string | null | undefined) => inr.format(Number(n ?? 0));
export const formatCans = (n: number | null | undefined) => `${n ?? 0} can${n === 1 ? "" : "s"}`;

export function formatDate(d: string | Date | null | undefined, pattern = "d MMM yyyy") {
  if (!d) return "—";
  const date = typeof d === "string" ? parseISO(d) : d;
  return Number.isNaN(date.getTime()) ? "—" : format(date, pattern, locale());
}

export const formatDateTime = (d: string | null | undefined) => formatDate(d, "d MMM yyyy, h:mm a");
export const timeAgo = (d: string) => formatDistanceToNow(parseISO(d), { addSuffix: true, ...locale() });
export const todayISO = () => format(new Date(), "yyyy-MM-dd");
/** "2026-12-10" + 3 → "2026-12-13" */
export const addDaysISO = (d: string, n: number) => format(addDays(parseISO(d), n), "yyyy-MM-dd");
export const titleCase = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Customer serial number within the supplier: "#7" (empty when not known). */
export const customerNo = (n?: number | null) => (n ? `#${n}` : "");
