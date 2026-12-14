import { Check, Truck, User } from "lucide-react";
import * as React from "react";
import { LogoMark } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";

const A = (name: string, dur: string, delay = "0s", extra = "both") => ({ animation: `${name} ${dur} cubic-bezier(0.22,1,0.36,1) ${delay} ${extra}` });

/** Counts from `from` to `to` over `ms` (eased), starting after `delay`. */
function useCount(from: number, to: number, ms = 1400, delay = 200) {
  const [v, setV] = React.useState(from);
  React.useEffect(() => {
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - start) / ms));
      setV(Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [from, to, ms, delay]);
  return v;
}

/** Glowing rings that keep spreading out behind a picture. */
export function Ripples({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0", className)}>
      {[0, 0.8, 1.6].map((d) => (
        <span key={d} className="wd-i-ripple absolute inset-0 rounded-full border-2 border-white/60" style={{ animationDelay: `${d}s` }} />
      ))}
    </div>
  );
}

const DROP = "M60 6C60 6 14 62 14 96a46 46 0 0 0 92 0C106 62 60 6 60 6Z";
const wave = (y: number, amp: number) => {
  let d = `M-80 ${y} Q -60 ${y - amp} -40 ${y}`;
  for (let x = 0; x <= 240; x += 40) d += ` T ${x} ${y}`;
  return `${d} V 200 H -80 Z`;
};

/** Water drop whose level animates from `fromPct` to `toPct` while the number counts. */
function LevelDrop({ fromPct, toPct, from, to, danger = false }: { fromPct: number; toPct: number; from: number; to: number; danger?: boolean }) {
  const id = React.useId().replace(/:/g, "");
  const n = useCount(from, to, 1600, 300);
  const dark = danger || toPct < 0.55; // the number sits mid-drop: dark text unless water covers it
  const y = (p: number) => `${(1 - p) * 140}px`;
  return (
    <div className="relative">
      <svg viewBox="0 0 120 150" className="h-44 w-36 drop-shadow-xl">
        <defs>
          <clipPath id={`c${id}`}><path d={DROP} /></clipPath>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={danger ? "#fb7185" : "#38bdf8"} /><stop offset="1" stopColor={danger ? "#dc2626" : "#0b5cad"} />
          </linearGradient>
        </defs>
        <path d={DROP} fill="#fff" />
        <g clipPath={`url(#c${id})`}>
          <g style={{ ["--from" as string]: y(fromPct), ["--to" as string]: y(toPct), animation: "wd-i-fill 1.6s cubic-bezier(0.45,0,0.2,1) .3s both" } as React.CSSProperties}>
            <path className="wd-wave-back" d={wave(10, 5)} fill={`url(#g${id})`} opacity="0.45" />
            <path className="wd-wave-front" d={wave(14, 4)} fill={`url(#g${id})`} />
            <circle className="wd-bubble" cx="44" cy="120" r="3" fill="#fff" opacity="0.7" />
            <circle className="wd-bubble wd-bubble-2" cx="74" cy="128" r="2.2" fill="#fff" opacity="0.7" />
            <circle className="wd-bubble wd-bubble-3" cx="60" cy="134" r="2.6" fill="#fff" opacity="0.7" />
          </g>
        </g>
        <path d={DROP} fill="none" stroke="#e2e8f0" strokeWidth="2" />
      </svg>
      <div className="absolute inset-x-0 top-[52%] -translate-y-1/2 text-center">
        <p className={cn("text-4xl font-extrabold tabular-nums", dark ? "text-slate-900" : "text-white [text-shadow:0_1px_4px_rgba(8,52,95,.65)]")}>{n}</p>
        <p className={cn("text-[10px] font-bold tracking-widest", dark ? "text-slate-600" : "text-white [text-shadow:0_1px_3px_rgba(8,52,95,.6)]")}>{n === 1 ? "CAN" : "CANS"}</p>
      </div>
    </div>
  );
}

/** 1 — the drop fills up and the cans count up. */
export function ArtFill() {
  return (
    <div className="relative flex h-64 w-64 items-center justify-center">
      <Ripples />
      <div className="wd-i-float"><LevelDrop fromPct={0} toPct={0.82} from={0} to={18} /></div>
      {[["left-6 top-10", "0s"], ["right-8 top-16", ".6s"], ["right-4 bottom-12", "1.2s"]].map(([pos, d]) => (
        <span key={pos} className={cn("wd-i-spark absolute h-3 w-3 rotate-45 rounded-sm bg-white", pos)} style={{ animationDelay: d }} />
      ))}
    </div>
  );
}

/** 2 — the drop drains to 1 can, a truck drives across, stops to refill the drop, then drives off. */
export function ArtLow() {
  const [refill, setRefill] = React.useState(false);
  React.useEffect(() => { const t = setTimeout(() => setRefill(true), 3000); return () => clearTimeout(t); }, []);
  return (
    <div className="relative flex h-64 w-72 items-center justify-center">
      {refill
        ? <LevelDrop key="up" fromPct={0.1} toPct={0.5} from={1} to={7} />
        : <LevelDrop key="down" fromPct={0.82} toPct={0.1} from={18} to={1} danger />}
      {!refill && <span className="wd-i-pop absolute right-6 top-6 rounded-full bg-red-500 px-3 py-1 text-xs font-bold text-white shadow" style={{ animationDelay: "1.7s" }}>Low!</span>}
      {/* Full-width road: the truck crosses the whole screen. */}
      <div className="absolute -bottom-3 left-1/2 h-16 w-[100vw] -translate-x-1/2 overflow-hidden">
        <div className="absolute bottom-3 left-0 h-1 w-[200%] bg-[repeating-linear-gradient(90deg,rgba(255,255,255,.7)_0_20px,transparent_20px_40px)]"
          style={{ animation: "wd-i-road-run 3.2s linear 1.9s both" }} />
        <div className="absolute bottom-4 left-1/2 -ml-20 flex items-center gap-2"
          style={{ transform: "translateX(-62vw)", animation: "wd-i-truck-across 3.2s cubic-bezier(0.45,0,0.25,1) 1.9s both" }}>
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#0b6bcb] shadow-lg"><Truck className="h-7 w-7" /></span>
          <span className="rounded-xl bg-white px-2.5 py-1 text-xs font-bold text-[#0b6bcb] shadow">+ 6 cans</span>
        </div>
      </div>
    </div>
  );
}

/** 3 — cans drop in one by one, then a big check mark draws itself. */
export function ArtConfirm() {
  return (
    <div className="relative flex h-64 w-64 items-center justify-center">
      <Ripples />
      <div className="relative flex h-44 w-44 items-end justify-center gap-2 rounded-[2.5rem] bg-white pb-8 shadow-xl">
        {[0, 1, 2].map((i) => (
          <svg key={i} viewBox="0 0 30 46" className="h-14 w-9" style={A("wd-i-drop", ".7s", `${0.2 + i * 0.25}s`)}>
            <rect x="9" y="1" width="12" height="6" rx="2" fill="#0b5cad" />
            <rect x="2" y="7" width="26" height="38" rx="7" fill="#38bdf8" />
            <rect x="6" y="13" width="5" height="24" rx="2.5" fill="#fff" opacity=".55" />
          </svg>
        ))}
        <span className="absolute -right-4 -top-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg" style={A("wd-i-pop", ".5s", "1.1s")}>
          <svg viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeDasharray="24" style={{ ["--len" as string]: 24, strokeDashoffset: 24, animation: "wd-i-draw .45s ease-out 1.45s forwards" } as React.CSSProperties} />
          </svg>
        </span>
      </div>
    </div>
  );
}

/** 4 — a bill prints out line by line and gets a PAID stamp. */
export function ArtBill() {
  return (
    <div className="relative flex h-64 w-64 items-center justify-center">
      <Ripples />
      <div className="relative h-52 w-40 overflow-hidden">
        <div className="absolute inset-x-0 bottom-0 top-2 rounded-t-2xl bg-white p-4 shadow-xl" style={A("wd-i-print", "1s", ".2s")}>
          <div className="mb-3 flex items-center gap-2"><LogoMark className="h-6 w-6" /><span className="h-2.5 w-16 rounded bg-slate-300" /></div>
          {[90, 70, 80, 60].map((w, i) => (
            <div key={i} className="mb-2.5 flex items-center justify-between">
              <span className="h-2 origin-left rounded bg-slate-200" style={{ width: `${w * 0.6}%`, ...A("wd-i-line", ".35s", `${0.9 + i * 0.15}s`) }} />
              <span className="h-2 w-6 origin-left rounded bg-sky-300" style={A("wd-i-line", ".35s", `${0.95 + i * 0.15}s`)} />
            </div>
          ))}
          <div className="mt-3 flex items-center justify-between border-t border-dashed border-slate-300 pt-2.5">
            <span className="h-2.5 w-10 rounded bg-slate-400" /><span className="text-sm font-extrabold text-slate-800" style={A("wd-i-pop", ".4s", "1.6s")}>₹ 240</span>
          </div>
        </div>
        <span className="absolute right-0 top-12 rounded-lg border-[3px] bg-white/80 border-emerald-600 px-2 py-0.5 text-lg font-black tracking-wider text-emerald-600"
          style={A("wd-i-stamp", ".5s", "2s")}>PAID</span>
      </div>
    </div>
  );
}

/** 5 — people pop in around the drop and join it. */
export function ArtTeam() {
  const spots = [
    { pos: "left-2 top-6", c: "bg-amber-400", d: 0.3 },
    { pos: "right-2 top-6", c: "bg-pink-400", d: 0.5 },
    { pos: "left-0 bottom-10", c: "bg-emerald-400", d: 0.7 },
    { pos: "right-0 bottom-10", c: "bg-violet-400", d: 0.9 },
  ];
  return (
    <div className="relative flex h-64 w-64 items-center justify-center">
      <svg aria-hidden viewBox="0 0 256 256" className="absolute inset-0 h-full w-full" fill="none" stroke="rgba(255,255,255,.8)" strokeWidth="2.5" strokeDasharray="5 6">
        {["M52 50 L128 128", "M204 50 L128 128", "M40 196 L128 128", "M216 196 L128 128"].map((d, i) => (
          <path key={d} d={d} style={{ ["--len" as string]: 120, strokeDashoffset: 120, animation: `wd-i-draw .5s ease-out ${0.5 + i * 0.2}s forwards` } as React.CSSProperties} />
        ))}
      </svg>
      <div className="wd-i-float relative flex h-28 w-28 items-center justify-center rounded-[2rem] bg-white shadow-xl" style={A("wd-i-pop", ".5s")}>
        <LogoMark className="h-16 w-16" />
      </div>
      {spots.map((s) => (
        <span key={s.pos} className={cn("absolute flex h-14 w-14 items-center justify-center rounded-full border-4 border-white text-white shadow-lg", s.pos, s.c)}
          style={A("wd-i-pop", ".5s", `${s.d}s`)}><User className="h-7 w-7" /></span>
      ))}
      <span className="absolute bottom-0 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#0b6bcb] shadow" style={A("wd-i-pop", ".4s", "1.5s")}>
        <Check className="mr-1 inline h-3.5 w-3.5" />One account
      </span>
    </div>
  );
}

/** Logo that floats with spreading rings (welcome + create account). */
export function ArtLogo({ size = "lg" }: { size?: "lg" | "md" }) {
  return (
    <div className="relative flex items-center justify-center">
      <Ripples className="rounded-[2rem]" />
      <div className="wd-i-float rounded-[2rem] bg-white/90 p-5 shadow-[0_0_60px_rgba(255,255,255,0.5)]" style={A("wd-i-pop", ".7s")}>
        <LogoMark className={size === "lg" ? "h-20 w-20" : "h-16 w-16"} />
      </div>
    </div>
  );
}
