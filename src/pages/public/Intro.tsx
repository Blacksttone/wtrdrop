import { CalendarCheck, ChevronLeft, Mail, PackageCheck, ReceiptText, Truck, Users } from "lucide-react";
import * as React from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { LogoMark } from "@/components/brand/Logo";
import { StockGauge } from "@/components/water/StockGauge";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";
import { GoogleButton } from "./AuthPages";

const DONE_KEY = "wd-intro-done";

/** True once the person has seen the intro (or skipped it) on this phone. */
export function introSeen(): boolean {
  try { return localStorage.getItem(DONE_KEY) === "1"; } catch { return true; }
}
function markSeen() {
  try { localStorage.setItem(DONE_KEY, "1"); } catch { /* ignore */ }
}

/** Soft blue backdrop shared by every intro screen. */
function Backdrop({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-gradient-to-b from-[#0b6bcb] via-[#1e8fe0] to-[#7dd3fc] text-white">
      <div aria-hidden className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-20 bottom-24 h-80 w-80 rounded-full bg-cyan-200/25 blur-3xl" />
      <div className="relative flex flex-1 flex-col px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">{children}</div>
    </div>
  );
}

/** Round white "badge" that holds each slide's picture. */
function Stage({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto flex h-64 w-64 items-center justify-center">
      <div aria-hidden className="absolute inset-0 rounded-full bg-white/15 shadow-[0_0_80px_rgba(255,255,255,0.35)]" />
      <div aria-hidden className="absolute inset-6 rounded-full bg-white/20" />
      <div className="relative" style={{ animation: "wd-welcome-pop .6s ease-out both" }}>{children}</div>
    </div>
  );
}

const Chip = ({ icon, className }: { icon: React.ReactNode; className?: string }) => (
  <span className={cn("absolute flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-[#0b6bcb] shadow-lg", className)}>{icon}</span>
);

const SLIDES: { title: string; art: React.ReactNode }[] = [
  {
    title: "Welcome to Waterdrop! Your water cans, counted for you.",
    art: <Stage><div className="flex h-48 w-48 items-center justify-center rounded-full bg-white shadow-xl"><StockGauge stock={18} capacity={20} level="ok" /></div></Stage>,
  },
  {
    title: "When your cans run low, we order a refill for you.",
    art: (
      <Stage>
        <div className="flex h-48 w-48 items-center justify-center rounded-full bg-white shadow-xl"><StockGauge stock={1} capacity={20} level="critical" /></div>
        <Chip icon={<Truck className="h-7 w-7" />} className="-bottom-2 -right-6" />
      </Stage>
    ),
  },
  {
    title: "Confirm every delivery with one tap. Only cans you get are billed.",
    art: (
      <Stage>
        <div className="flex h-40 w-40 items-center justify-center rounded-[2.5rem] bg-white text-[#0b6bcb] shadow-xl"><PackageCheck className="h-20 w-20" /></div>
        <Chip icon={<CalendarCheck className="h-7 w-7" />} className="-left-6 -top-2" />
      </Stage>
    ),
  },
  {
    title: "Your monthly bill is always right. Pay when you are ready.",
    art: <Stage><div className="flex h-40 w-40 items-center justify-center rounded-[2.5rem] bg-white text-[#0b6bcb] shadow-xl"><ReceiptText className="h-20 w-20" /></div></Stage>,
  },
  {
    title: "Family, shop or company: everyone orders water from one account.",
    art: (
      <Stage>
        <div className="flex h-40 w-40 items-center justify-center rounded-[2.5rem] bg-white text-[#0b6bcb] shadow-xl"><Users className="h-20 w-20" /></div>
        <Chip icon={<LogoMark className="h-8 w-8" />} className="-bottom-2 -right-6" />
      </Stage>
    ),
  },
];

/**
 * First-launch intro in the app: a welcome screen, a few short slides
 * (tap or swipe), then "Create an account" with Google or email.
 */
export default function Intro() {
  const { session } = useAuth();
  const navigate = useNavigate();
  // -1 = welcome screen, 0..n-1 = slides, n = create account
  const [step, setStep] = React.useState(-1);
  const touchX = React.useRef<number | null>(null);
  const n = SLIDES.length;
  if (session) return <Navigate to="/home" replace />;

  const go = (s: number) => setStep(Math.max(-1, Math.min(n, s)));
  const toLogin = () => { markSeen(); navigate("/login", { replace: true }); };

  if (step === -1) {
    return (
      <Backdrop>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="rounded-[2rem] bg-white/90 p-5 shadow-[0_0_60px_rgba(255,255,255,0.5)]" style={{ animation: "wd-welcome-pop .7s ease-out both" }}>
            <LogoMark className="h-20 w-20" />
          </div>
          <h1 className="mt-8 text-3xl font-extrabold leading-tight" style={{ animation: "wd-welcome-up .6s .2s ease-out both" }}>
            {tr("Never run out of water.")}<br />{tr("Let Waterdrop help.")}
          </h1>
        </div>
        <div className="space-y-3">
          <button type="button" data-testid="intro-start" onClick={() => go(0)}
            className="h-14 w-full rounded-2xl bg-[#08345f] text-lg font-bold text-white shadow-lg active:scale-[0.99]">{tr("Get started")}</button>
          <button type="button" data-testid="intro-login" onClick={toLogin}
            className="h-14 w-full rounded-2xl bg-white/25 text-lg font-bold text-[#08345f] backdrop-blur active:scale-[0.99]">{tr("Already have an account?")}</button>
        </div>
      </Backdrop>
    );
  }

  if (step === n) {
    return (
      <Backdrop>
        <div className="flex items-center justify-between">
          <button type="button" aria-label={tr("Back")} onClick={() => go(n - 1)} className="-ml-2 p-2"><ChevronLeft className="h-7 w-7" /></button>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="rounded-[2rem] bg-white/90 p-5 shadow-[0_0_60px_rgba(255,255,255,0.5)]"><LogoMark className="h-16 w-16" /></div>
          <h1 className="mt-8 text-3xl font-extrabold leading-tight">{tr("Create an account to start ordering water")}</h1>
        </div>
        <div className="space-y-3" onClickCapture={markSeen}>
          <div className="[&_button]:h-14 [&_button]:rounded-2xl [&_button]:border-0 [&_button]:bg-[#08345f] [&_button]:text-lg [&_button]:font-bold [&_button]:text-white">
            <GoogleButton next="/home" />
          </div>
          <button type="button" data-testid="intro-email" onClick={() => { markSeen(); navigate("/signup"); }}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white/25 text-lg font-bold text-[#08345f] backdrop-blur">
            <Mail className="h-5 w-5" />{tr("Continue with Email")}
          </button>
          <button type="button" onClick={toLogin} className="w-full py-2 text-sm font-semibold text-[#08345f] underline">{tr("Already have an account?")}</button>
        </div>
      </Backdrop>
    );
  }

  const slide = SLIDES[step];
  const last = step === n - 1;
  return (
    <Backdrop>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={tr("Back")} onClick={() => go(step - 1)} className="-ml-2 p-2"><ChevronLeft className="h-7 w-7 text-[#08345f]" /></button>
        <div className="flex flex-1 gap-2" role="progressbar" aria-valuemin={1} aria-valuemax={n} aria-valuenow={step + 1}>
          {SLIDES.map((_, i) => (
            <button key={i} type="button" aria-label={tr("Step {n}", { n: i + 1 })} onClick={() => go(i)}
              className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= step ? "bg-[#08345f]" : "bg-white/35")} />
          ))}
        </div>
      </div>
      {/* Tap the right side (or swipe left) for next; left side (or swipe right) for back. */}
      <div className="flex flex-1 cursor-pointer select-none flex-col" data-testid="intro-slide"
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          const start = touchX.current; touchX.current = null;
          if (start == null) return;
          const dx = e.changedTouches[0].clientX - start;
          if (Math.abs(dx) > 40) go(step + (dx < 0 ? 1 : -1));
        }}
        onClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          go(step + (e.clientX - r.left < r.width / 3 ? -1 : 1));
        }}>
        <h1 key={`t${step}`} className="mt-10 text-center text-[1.7rem] font-bold leading-snug" style={{ animation: "wd-welcome-up .45s ease-out both" }}>{tr(slide.title)}</h1>
        <div key={`a${step}`} className="flex flex-1 items-center justify-center">{slide.art}</div>
        <p className="text-center text-sm text-white/80">{last ? "" : tr("Tap to continue")}</p>
      </div>
      {last && (
        <button type="button" data-testid="intro-next" onClick={() => go(n)}
          className="mt-4 h-14 w-full rounded-2xl bg-[#08345f] text-lg font-bold text-white shadow-lg">{tr("Start now")} →</button>
      )}
    </Backdrop>
  );
}
