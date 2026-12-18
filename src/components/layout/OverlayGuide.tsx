import { ArrowLeft, Check, ChevronRight, Droplet, Pause, Play, Pointer, Settings2 } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

/** Length of one loop of the walkthrough (all wd-v-* animations share it). */
const LOOP = "10s";

const APPS = ["Airtel", "Calculator", "Camera", "Contacts", "Excel", "Telegram", "Translate", "VLC", "Waterdrop", "Word", "YouTube"];

/**
 * A short looping "video" of the three steps on a phone, played before Settings opens:
 * the list scrolls, a finger taps Waterdrop, turns the switch on and presses back.
 * Drawn in the app (no video file), so it is sharp, works offline and follows the boy / girl colours.
 */
function Walkthrough({ paused }: { paused: boolean }) {
  const anim = (name: string) => ({ animation: `${name} ${LOOP} ease-in-out infinite`, animationPlayState: paused ? "paused" : "running" });
  return (
    <div className="relative mx-auto h-[300px] w-[172px] overflow-hidden rounded-[1.6rem] border-[5px] border-slate-800 bg-black text-[10px] text-white shadow-xl" aria-hidden>
      {/* Scene 1: the list of apps scrolls to Waterdrop */}
      <div className="absolute inset-0" style={anim("wd-v-scene1")}>
        <p className="relative z-10 bg-black px-3 pb-2 pt-4 text-[13px] font-semibold leading-tight">{tr("Display over other apps")}</p>
        <div className="absolute inset-x-2 bottom-1 top-[52px] overflow-hidden">
        <div className="space-y-1" style={anim("wd-v-scroll")}>
          {APPS.map((a) => (
            <div key={a} className={cn("relative flex items-center gap-2 rounded-lg px-2 py-[7px]", a === "Waterdrop" ? "bg-white/10" : "bg-white/[0.04]")}
              style={a === "Waterdrop" ? anim("wd-v-rowtap") : undefined}>
              <span className={cn("flex h-5 w-5 items-center justify-center rounded-md", a === "Waterdrop" ? "bg-primary" : "bg-white/15")}>
                {a === "Waterdrop" && <Droplet className="h-3 w-3 fill-white text-white" />}
              </span>
              <span className="flex-1 truncate">{a}</span>
              <ChevronRight className="h-3 w-3 text-white/40" />
            </div>
          ))}
        </div>
        </div>
      </div>
      {/* Scene 2: Waterdrop's switch */}
      <div className="absolute inset-0 opacity-0" style={anim("wd-v-scene2")}>
        <ArrowLeft className="ml-3 mt-4 h-4 w-4" />
        <p className="px-3 pb-3 pt-2 text-[13px] font-semibold leading-tight">{tr("Display over other apps")}</p>
        <div className="mx-2 flex items-center gap-2 rounded-xl bg-white/10 px-2.5 py-3">
          <span className="flex-1 leading-tight">{tr("Allow display over other apps")}</span>
          <span className="relative h-[18px] w-8 shrink-0 rounded-full" style={anim("wd-v-track")}>
            <span className="absolute top-[3px] h-3 w-3 rounded-full bg-white shadow" style={anim("wd-v-knob")} />
          </span>
        </div>
      </div>
      {/* Scene 3: back in Waterdrop, allowed */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-[var(--hero-from)] to-[var(--hero-to)] opacity-0" style={anim("wd-v-scene3")}>
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-lg"><Droplet className="h-7 w-7 fill-primary text-primary" /></span>
        <span className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold text-emerald-700"><Check className="h-3 w-3" />{tr("Allowed")}</span>
      </div>
      {/* The finger */}
      <Pointer className="absolute h-7 w-7 fill-white text-slate-900 drop-shadow" style={anim("wd-v-finger")} />
      {/* Tap ripple */}
      <span className="absolute h-8 w-8 rounded-full bg-white/50" style={anim("wd-v-ripple")} />
      {/* Video-style progress bar */}
      <span className="absolute inset-x-0 bottom-0 h-1 bg-white/15"><span className="block h-full bg-primary" style={anim("wd-v-progress")} /></span>
    </div>
  );
}

const CAPTIONS = [
  { n: 1, key: "wd-v-cap1", text: "Scroll down and tap Waterdrop" },
  { n: 2, key: "wd-v-cap2", text: "Turn the switch ON" },
  { n: 3, key: "wd-v-cap3", text: "Press back to return to Waterdrop" },
];

/**
 * Shown before opening "Display over other apps": many phones (Xiaomi, Oppo, Vivo) open a list of
 * every app instead of Waterdrop's own switch, so we play the steps first.
 */
export function OverlayGuide({ onOpen, onClose }: { onOpen: () => void; onClose: () => void }) {
  const [paused, setPaused] = React.useState(false);
  const [run, setRun] = React.useState(0); // restart from the beginning
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={tr("How to allow the pop-up")} data-testid="overlay-guide">
      <div className="w-full max-w-md rounded-[1.75rem] bg-white p-5 text-slate-900 shadow-2xl" style={{ animation: "wd-welcome-up .35s ease-out both" }}>
        <p className="text-center text-xl font-extrabold text-primary">{tr("Watch: 3 quick steps")}</p>
        <p className="mb-3 mt-1 text-center text-sm text-slate-500">{tr("Settings will open. Do this there:")}</p>
        <div key={run}>
          <div className="relative mx-auto w-[172px]">
            <Walkthrough paused={paused} />
            <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? tr("Play") : tr("Pause")}
              className="absolute bottom-3 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-white/80 text-slate-900 shadow">
              {paused ? <Play className="h-3.5 w-3.5 fill-current" /> : <Pause className="h-3.5 w-3.5 fill-current" />}
            </button>
          </div>
          <div className="relative mt-3 h-12">
            {CAPTIONS.map((c) => (
              <p key={c.n} className="absolute inset-0 flex items-center justify-center gap-2 text-center text-base font-bold opacity-0"
                style={{ animation: `${c.key} ${LOOP} ease-in-out infinite`, animationPlayState: paused ? "paused" : "running" }}>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm text-white">{c.n}</span>{tr(c.text)}
              </p>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => { setPaused(false); setRun((r) => r + 1); }} className="mx-auto mb-1 block text-xs font-semibold text-primary underline">{tr("Watch again")}</button>
        <Button size="lg" className="mt-2 w-full" onClick={onOpen} data-testid="overlay-guide-open"><Settings2 /> {tr("Open settings")}</Button>
        <button type="button" onClick={onClose} className="mt-2 w-full py-1 text-sm text-slate-400 underline">{tr("Cancel")}</button>
      </div>
    </div>
  );
}
