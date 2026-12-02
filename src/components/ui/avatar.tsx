import { cn } from "@/lib/utils";

const COLORS = ["bg-sky-600", "bg-emerald-600", "bg-violet-600", "bg-amber-600", "bg-rose-600", "bg-teal-600", "bg-indigo-600", "bg-orange-600"];

/** Two-letter initials ("Chellam store" → "CS"). */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[1] ?? "")).toUpperCase();
}

/** Round profile picture: the photo if there is one, otherwise coloured initials (same colour for the same name). */
export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  const color = COLORS[[...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % COLORS.length];
  return src ? (
    <img src={src} alt="" className={cn("h-12 w-12 shrink-0 rounded-full object-cover", className)} />
  ) : (
    <span aria-hidden className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-base font-bold text-white", color, className)}>{initials(name)}</span>
  );
}
