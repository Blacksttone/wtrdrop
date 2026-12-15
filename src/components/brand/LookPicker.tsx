import { Check, Sparkles } from "lucide-react";
import { SettingsSheet } from "@/components/ui/settings-list";
import { savedLook, setLook, useLook, type Look } from "@/lib/look";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";
import { LOOK_ART } from "./AuthMascots";

const OPTIONS: { id: Look; label: string; tamil: string; symbol: string; ring: string; badge: string; bg: string }[] = [
  { id: "boy", label: "Boy", tamil: "ஆண்", symbol: "♂", ring: "ring-sky-500", badge: "bg-gradient-to-br from-sky-400 to-blue-700", bg: "from-sky-100 to-blue-200" },
  { id: "girl", label: "Girl", tamil: "பெண்", symbol: "♀", ring: "ring-pink-500", badge: "bg-gradient-to-br from-pink-400 to-rose-600", bg: "from-pink-100 to-rose-200" },
];

/**
 * Two picture cards with ♂ / ♀ badges. Choosing one switches the whole app's look
 * (boy = blue, girl = pink) and the character on the sign-in screen.
 */
export function LookPicker({ onPicked, compact = false }: { onPicked?: (l: Look) => void; compact?: boolean }) {
  const look = useLook();
  return (
    <div className="grid grid-cols-2 gap-4" role="radiogroup" aria-label={tr("Choose your look")}>
      {OPTIONS.map((o, i) => {
        const on = look === o.id && (compact || savedLook() != null); // first open: nothing ticked yet
        return (
          <button key={o.id} type="button" role="radio" aria-checked={on} data-testid={`look-${o.id}`}
            onClick={() => { setLook(o.id); onPicked?.(o.id); }}
            className={cn("group relative overflow-hidden rounded-[1.75rem] bg-white text-left shadow-xl transition-transform active:scale-[0.97]",
              on ? `ring-4 ${o.ring}` : "ring-1 ring-white/70")}
            style={{ animation: `wd-i-pop .55s cubic-bezier(0.22,1,0.36,1) ${0.15 + i * 0.15}s both` }}>
            <div className={cn("relative flex items-end justify-center bg-gradient-to-b pt-3", o.bg, compact ? "h-28" : "h-44")}>
              <img src={LOOK_ART[o.id].src} alt="" className="w-[92%] object-contain object-bottom" style={{ maxHeight: "100%" }} draggable={false} />
              <span className={cn("absolute left-2.5 top-2.5 flex h-12 w-12 items-center justify-center rounded-2xl text-[34px] leading-none font-black text-white shadow-lg", o.badge)}
                aria-hidden>{o.symbol}</span>
              {on && <span className="absolute right-2.5 top-2.5 rounded-full bg-white p-1 text-primary shadow"><Check className="h-4 w-4" /></span>}
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span><span className="block text-base font-extrabold text-slate-900">{tr(o.label)}</span>
                <span className="tamil block text-xs text-slate-500">{o.tamil}</span></span>
              <span className={cn("text-2xl font-black", o.id === "boy" ? "text-sky-600" : "text-pink-600")} aria-hidden>{o.symbol}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/** Settings row "App look": change boy / girl later. */
export function LookRow() {
  const look = useLook();
  return (
    <SettingsSheet icon={Sparkles} label={tr("App look")} value={look === "girl" ? `♀ ${tr("Girl")}` : `♂ ${tr("Boy")}`} title={tr("App look")}>
      {(close) => <LookPicker compact onPicked={() => setTimeout(close, 300)} />}
    </SettingsSheet>
  );
}
