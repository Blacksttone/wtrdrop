import * as React from "react";
import { formatDate } from "@/lib/format";

/**
 * One series by month as thin columns (one hue, rounded data end on top, 2px gap, baseline at 0).
 * Hovering / focusing a column shows its value; the latest value is labelled directly.
 */
export function MonthBars({ title, rows, format = String }: {
  title: string; rows: { month: string; value: number }[]; format?: (n: number) => string;
}) {
  const [hover, setHover] = React.useState<number | null>(null);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const W = 100 / Math.max(rows.length, 1);
  const shown = hover ?? rows.length - 1;
  return (
    <figure className="space-y-2">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        {rows[shown] && (
          <span className="text-xs text-muted-foreground">
            {formatDate(rows[shown].month, "MMM yyyy")}: <b className="text-sm text-foreground tabular-nums">{format(rows[shown].value)}</b>
          </span>
        )}
      </figcaption>
      <div className="relative h-28 border-b border-border" role="img" aria-label={`${title} by month`}>
        <div className="absolute inset-0 flex items-end">
          {rows.map((r, i) => (
            <button
              key={r.month}
              type="button"
              className="group flex h-full items-end justify-center px-[1px] focus:outline-none"
              style={{ width: `${W}%` }}
              aria-label={`${formatDate(r.month, "MMM yyyy")}: ${format(r.value)}`}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={() => setHover(i)}
            >
              <span
                className={`block w-full max-w-[22px] rounded-t-[4px] ${shown === i ? "bg-primary" : "bg-primary/45 group-hover:bg-primary/70"}`}
                style={{ height: `${r.value > 0 ? Math.max(2, (r.value / max) * 100) : 0}%` }}
              />
            </button>
          ))}
        </div>
      </div>
      <div className="flex text-[10px] text-muted-foreground" aria-hidden>
        {rows.map((r, i) => (
          <span key={r.month} className="text-center" style={{ width: `${W}%` }}>{i % 2 === rows.length % 2 ? "" : formatDate(r.month, "MMM")}</span>
        ))}
      </div>
    </figure>
  );
}
