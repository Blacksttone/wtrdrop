import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** 1–5 star picker (or read-only display). */
export function Stars({ value, onChange, size = "md", label = "Rating" }: { value: number; onChange?: (n: number) => void; size?: "sm" | "md"; label?: string }) {
  const cls = size === "sm" ? "h-4 w-4" : "h-7 w-7";
  return (
    <div className="inline-flex items-center gap-0.5" role={onChange ? "radiogroup" : "img"} aria-label={onChange ? label : `${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = <Star className={cn(cls, n <= value ? "fill-amber-400 text-amber-400" : "text-slate-300")} />;
        return onChange ? (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} className="p-0.5" onClick={() => onChange(n)}>{icon}</button>
        ) : <span key={n}>{icon}</span>;
      })}
    </div>
  );
}
