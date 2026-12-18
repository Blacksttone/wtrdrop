import { ArrowLeft, ChevronRight, Droplet, Pointer, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

/** A tiny phone screen for one step. */
function Phone({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <div className="w-full overflow-hidden rounded-xl bg-slate-900 p-2 text-[10px] text-white shadow-inner">
      <p className="mb-1.5 truncate font-semibold text-white/90">{title}</p>
      {children}
    </div>
  );
}

const Row = ({ name, hi }: { name: string; hi?: boolean }) => (
  <div className={cn("relative flex items-center gap-1.5 rounded-md px-1.5 py-1", hi ? "bg-primary/30 ring-1 ring-primary" : "bg-white/5")}>
    <span className={cn("flex h-4 w-4 items-center justify-center rounded", hi ? "bg-primary" : "bg-white/20")}>{hi && <Droplet className="h-2.5 w-2.5 fill-white text-white" />}</span>
    <span className={cn("flex-1 truncate", !hi && "text-white/50")}>{name}</span>
    <ChevronRight className="h-3 w-3 text-white/40" />
    {hi && <Pointer className="absolute -bottom-2.5 right-3 h-5 w-5 fill-white text-slate-800" style={{ animation: "wd-g-tap 1.4s ease-in-out infinite" }} />}
  </div>
);

/**
 * Guide shown before opening "Display over other apps": many phones (Xiaomi, Oppo, Vivo) open a
 * list of every app instead of Waterdrop's own switch, so we show the three steps first.
 */
export function OverlayGuide({ onOpen, onClose }: { onOpen: () => void; onClose: () => void }) {
  const steps = [
    {
      n: 1, text: tr("Scroll down and tap Waterdrop"),
      pic: <Phone title={tr("Display over other apps")}><div className="space-y-1"><Row name="Telegram" /><Row name="VLC" /><Row name="Waterdrop" hi /><Row name="YouTube" /></div></Phone>,
    },
    {
      n: 2, text: tr("Turn the switch ON"),
      pic: (
        <Phone title="Waterdrop">
          <div className="flex items-center gap-2 rounded-md bg-white/10 px-2 py-2">
            <span className="flex-1 leading-tight">{tr("Allow display over other apps")}</span>
            <span className="relative h-4 w-7 shrink-0 rounded-full" style={{ animation: "wd-g-track 2.4s ease-in-out infinite" }}>
              <span className="absolute top-0.5 h-3 w-3 rounded-full bg-white shadow" style={{ animation: "wd-g-knob 2.4s ease-in-out infinite" }} />
            </span>
          </div>
        </Phone>
      ),
    },
    {
      n: 3, text: tr("Press back to return to Waterdrop"),
      pic: (
        <Phone title={tr("Done!")}>
          <div className="flex items-center justify-center gap-2 py-2">
            <ArrowLeft className="h-5 w-5 text-white" style={{ animation: "wd-g-back 1.4s ease-in-out infinite" }} />
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary"><Droplet className="h-3.5 w-3.5 fill-white text-white" /></span>
          </div>
        </Phone>
      ),
    },
  ];
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={tr("How to allow the pop-up")} data-testid="overlay-guide">
      <div className="w-full max-w-md rounded-[1.75rem] bg-white p-5 text-slate-900 shadow-2xl" style={{ animation: "wd-welcome-up .35s ease-out both" }}>
        <p className="text-center text-xl font-extrabold text-primary">{tr("3 quick steps")}</p>
        <p className="mb-4 mt-1 text-center text-sm text-slate-500">{tr("Settings will open. Do this there:")}</p>
        <ol className="space-y-3">
          {steps.map((s) => (
            <li key={s.n} className="grid grid-cols-[auto_1fr_8.5rem] items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{s.n}</span>
              <span className="text-sm font-semibold leading-snug">{s.text}</span>
              {s.pic}
            </li>
          ))}
        </ol>
        <Button size="lg" className="mt-5 w-full" onClick={onOpen} data-testid="overlay-guide-open"><Settings2 /> {tr("Open settings")}</Button>
        <button type="button" onClick={onClose} className="mt-2 w-full py-1 text-sm text-slate-400 underline">{tr("Cancel")}</button>
      </div>
    </div>
  );
}
