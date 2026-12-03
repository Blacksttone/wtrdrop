import * as React from "react";
import { usePhoneWater } from "@/lib/useTilt";
import { cn } from "@/lib/utils";
import type { StockLevel } from "@/lib/domain/stock";
import { tr } from "@/i18n";

export const LEVEL_META: Record<StockLevel, { label: string; text: string; bg: string; ring: string; fill: string }> = {
  ok: { label: "Sufficient stock", text: "text-stock-ok", bg: "bg-emerald-50", ring: "ring-emerald-200", fill: "#16a34a" },
  low: { label: "Low stock", text: "text-amber-600", bg: "bg-amber-50", ring: "ring-amber-200", fill: "#f59e0b" },
  critical: { label: "Critical stock", text: "text-stock-critical", bg: "bg-red-50", ring: "ring-red-200", fill: "#dc2626" },
  unknown: { label: "Stock not confirmed", text: "text-slate-500", bg: "bg-slate-100", ring: "ring-slate-200", fill: "#94a3b8" },
};

/** Wave path wider than the drop so it can slide sideways forever (one period = 100 units). */
/** Wide and deep so the surface still fills the drop when it leans with the phone. */
const wave = (y: number, amp: number) => {
  let d = `M-100 ${y} Q -75 ${y - amp} -50 ${y}`;
  for (let x = 0; x <= 300; x += 50) d += ` T ${x} ${y}`;
  return `${d} V 260 H -100 Z`;
};

/** Droplet gauge with moving water: waves flow, bubbles rise, and the level fills up on load. */
export function StockGauge({ stock, level, capacity, small = false }: { stock: number; level: StockLevel; capacity: number; small?: boolean }) {
  const meta = LEVEL_META[level];
  const id = React.useId().replace(/:/g, "");
  const pct = level === "unknown" ? 0 : Math.max(0.06, Math.min(1, stock / Math.max(capacity, 1)));
  const fillY = 100 - pct * 84 - 8 + 12; // water surface y inside the 0–120 drop
  const empty = level === "unknown";
  const water = usePhoneWater();
  const rough = water.agitation;
  return (
    <div className={cn("relative mx-auto", small ? "h-32 w-28" : "h-44 w-36")} role="img" aria-label={`${stock} cans available, ${meta.label}`}>
      <svg viewBox="0 0 100 120" className="h-full w-full drop-shadow-sm">
        <defs>
          <clipPath id={`drop-${id}`}>
            <path d="M50 4C50 4 12 48 12 72a38 38 0 0 0 76 0C88 48 50 4 50 4Z" />
          </clipPath>
          <linearGradient id={`water-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0ea5e9" />
            <stop offset="100%" stopColor="#0b5fb0" />
          </linearGradient>
        </defs>
        <path d="M50 4C50 4 12 48 12 72a38 38 0 0 0 76 0C88 48 50 4 50 4Z" fill="#f1f5f9" stroke="#e2e8f0" strokeWidth="2" />
        {!empty && (
          <g clipPath={`url(#drop-${id})`}>
            {/* Leans against the phone's tilt so the surface stays level; sloshes when shaken. */}
            <g style={{ transform: `rotate(${water.angle.toFixed(2)}deg)`, transformOrigin: `50px ${fillY}px` }}>
            <g>
            <g className="wd-water-rise" style={{ ["--wd-rise" as string]: `${120 - fillY}px` }}>
              <path className="wd-wave-back" d={wave(fillY - 1, 3 + rough * 7)} fill="#38bdf8" opacity="0.55" />
              <path className="wd-wave-front" d={wave(fillY + 2, 2 + rough * 6)} fill={`url(#water-${id})`} />
              <circle className="wd-bubble" cx="35" cy="112" r="1.6" fill="white" opacity="0.7" />
              <circle className="wd-bubble wd-bubble-2" cx="58" cy="114" r="1.2" fill="white" opacity="0.6" />
              <circle className="wd-bubble wd-bubble-3" cx="67" cy="110" r="1" fill="white" opacity="0.6" />
            </g>
            </g>
            </g>
          </g>
        )}
        {/* glossy highlight */}
        <path d="M34 40 C 28 52 24 62 25 72" stroke="white" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" fill="none" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-8">
        <span className={cn(small ? "text-4xl" : "text-5xl", "font-extrabold tabular-nums drop-shadow", empty ? "text-slate-500" : pct > 0.45 ? "text-white" : "text-slate-900")}>
          {empty ? "?" : stock}
        </span>
        <span className={cn("text-xs font-semibold uppercase tracking-wider", pct > 0.45 && !empty ? "text-white/90" : "text-slate-600")}>
          {stock === 1 ? tr("can") : tr("cans")}
        </span>
      </div>
    </div>
  );
}

export function LevelPill({ level, className }: { level: StockLevel; className?: string }) {
  const m = LEVEL_META[level];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1", m.bg, m.text, m.ring, className)}>
      <span className="h-2 w-2 rounded-full" style={{ background: m.fill }} aria-hidden />
      {tr(m.label)}
    </span>
  );
}
