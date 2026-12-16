import { ChevronLeft, Mail } from "lucide-react";
import * as React from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { LookPicker } from "@/components/brand/LookPicker";
import { savedLook } from "@/lib/look";
import { ArtBill, ArtConfirm, ArtFill, ArtLow, ArtTeam } from "./IntroArt";
import { cn } from "@/lib/utils";
import { langChosen, setLang, tr, useLang, type Lang } from "@/i18n";
import { GoogleButton } from "./AuthPages";
import { LeaningKid, type KidMove } from "@/components/brand/AuthMascots";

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
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-gradient-to-b from-[var(--hero-from)] via-[var(--hero-via)] to-[var(--hero-to)] text-white">
      <div aria-hidden className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-20 bottom-24 h-80 w-80 rounded-full bg-cyan-200/25 blur-3xl" />
      <div className="relative flex flex-1 flex-col px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">{children}</div>
    </div>
  );
}

/** Each slide: its own move for the character (and, when ready, its own action picture in `kid`). */
const SLIDES: { title: string; art: React.ReactNode; move: KidMove; kid?: React.ComponentProps<typeof LeaningKid>["art"] }[] = [
  { title: "Welcome to Waterdrop! Your water cans, counted for you.", art: <ArtFill /> , move: "hop" },
  { title: "When your cans run low, we order a refill for you.", art: <ArtLow /> , move: "wiggle" },
  { title: "Confirm every delivery with one tap. Only cans you get are billed.", art: <ArtConfirm /> , move: "nod" },
  { title: "Your monthly bill is always right. Pay when you are ready.", art: <ArtBill /> , move: "sway" },
  { title: "Family, shop or company: everyone orders water from one account.", art: <ArtTeam /> , move: "jump" },
];

/**
 * First-launch intro in the app: a welcome screen, a few short slides
 * (tap or swipe), then "Create an account" with Google or email.
 */
export default function Intro() {
  const { session } = useAuth();
  const navigate = useNavigate();
  useLang(); // re-render in the chosen language
  // -3 = boy / girl, -2 = language (first open only), -1 = welcome, 0..n-1 = slides, n = create account
  const [step, setStep] = React.useState(() => (!savedLook() ? -3 : !langChosen() ? -2 : -1));
  const touchX = React.useRef<number | null>(null);
  const dir = React.useRef<1 | -1>(1); // slide in from the right going forward, from the left going back
  const n = SLIDES.length;
  if (session) return <Navigate to="/home" replace />;

  const go = (s: number) => { dir.current = s < step ? -1 : 1; setStep(Math.max(-1, Math.min(n, s))); };
  const toLogin = () => { markSeen(); navigate("/login", { replace: true }); };

  if (step === -3) {
    return (
      <Backdrop>
        <div className="flex flex-1 flex-col justify-center">
          <h1 className="text-center text-3xl font-extrabold leading-tight" style={{ animation: "wd-welcome-up .5s ease-out both" }}>{tr("Who is using Waterdrop?")}</h1>
          <p className="mb-7 mt-2 text-center text-white/90">{tr("Pick one. The app's look changes for you.")}</p>
          <LookPicker onPicked={() => setTimeout(() => setStep(langChosen() ? -1 : -2), 450)} />
          <p className="mt-6 text-center text-xs text-white/80">{tr("You can change this later in Settings.")}</p>
        </div>
      </Backdrop>
    );
  }

  if (step === -2) {
    const pick = (l: Lang) => { setLang(l); setTimeout(() => setStep(-1), 350); };
    const opts: { code: Lang; big: string; name: string; sub: string; hello: string }[] = [
      { code: "ta", big: "அ", name: "தமிழ்", sub: "Tamil", hello: "வணக்கம்!" },
      { code: "en", big: "A", name: "English", sub: "ஆங்கிலம்", hello: "Hello!" },
    ];
    return (
      <Backdrop>
        <div className="flex items-center"><button type="button" aria-label={tr("Back")} onClick={() => setStep(-3)} className="-ml-2 p-2"><ChevronLeft className="h-7 w-7 text-[var(--ink)]" /></button></div>
        <div className="flex flex-1 flex-col justify-center">
          <h1 className="text-center text-3xl font-extrabold leading-tight" style={{ animation: "wd-welcome-up .5s ease-out both" }}>Choose your language</h1>
          <p className="tamil mb-7 mt-1 text-center text-lg font-semibold text-white/90">உங்கள் மொழியைத் தேர்வு செய்யவும்</p>
          <div className="space-y-4" role="radiogroup" aria-label="Language / மொழி">
            {opts.map((o, i) => (
              <button key={o.code} type="button" role="radio" aria-checked={false} data-testid={`lang-${o.code}`} onClick={() => pick(o.code)}
                className="flex w-full items-center gap-4 rounded-[1.75rem] bg-white p-4 text-left shadow-xl active:scale-[0.98]"
                style={{ animation: `wd-i-pop .55s cubic-bezier(0.22,1,0.36,1) ${0.15 + i * 0.15}s both` }}>
                <span className={cn("tamil flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--hero-from)] to-[var(--hero-via)] font-black text-white shadow-lg", o.code === "ta" ? "text-4xl" : "text-3xl")}>{o.big}</span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-2xl font-extrabold text-slate-900", o.code === "ta" && "tamil")}>{o.name}</span>
                  <span className="block text-sm text-slate-500">{o.sub} · <span className={o.code === "ta" ? "tamil" : ""}>{o.hello}</span></span>
                </span>
                <ChevronLeft className="h-6 w-6 rotate-180 text-primary" />
              </button>
            ))}
          </div>
          <p className="mt-6 text-center text-xs text-white/80">You can change this later in Settings · <span className="tamil">பின்னர் மாற்றலாம்</span></p>
        </div>
      </Backdrop>
    );
  }

  if (step === -1) {
    return (
      <Backdrop>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <LeaningKid width={300}>
            <h1 className="text-[1.6rem] font-extrabold leading-tight text-primary" style={{ animation: "wd-welcome-up .6s .3s ease-out both" }}>
              {tr("Never run out of water.")}<br />{tr("Let Waterdrop help.")}
            </h1>
          </LeaningKid>
        </div>
        <div className="space-y-3" style={{ animation: "wd-welcome-up .6s .5s ease-out both" }}>
          <button type="button" data-testid="intro-start" onClick={() => go(0)}
            className="h-14 w-full rounded-2xl bg-[var(--ink)] text-lg font-bold text-white shadow-lg active:scale-[0.99]">{tr("Get started")}</button>
          <button type="button" data-testid="intro-login" onClick={toLogin}
            className="h-14 w-full rounded-2xl bg-white/25 text-lg font-bold text-[var(--ink)] backdrop-blur active:scale-[0.99]">{tr("Already have an account?")}</button>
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
          <LeaningKid width={260}>
            <h1 className="text-2xl font-extrabold leading-tight text-primary" style={{ animation: "wd-welcome-up .6s .25s ease-out both" }}>{tr("Create an account to start ordering water")}</h1>
          </LeaningKid>
        </div>
        <div className="space-y-3" onClickCapture={markSeen} style={{ animation: "wd-welcome-up .6s .3s ease-out both" }}>
          <div className="[&_button]:h-14 [&_button]:rounded-2xl [&_button]:border-0 [&_button]:bg-[var(--ink)] [&_button]:text-lg [&_button]:font-bold [&_button]:text-white">
            <GoogleButton next="/home" />
          </div>
          <button type="button" data-testid="intro-email" onClick={() => { markSeen(); navigate("/signup"); }}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white/25 text-lg font-bold text-[var(--ink)] backdrop-blur">
            <Mail className="h-5 w-5" />{tr("Continue with Email")}
          </button>
          <button type="button" onClick={toLogin} className="w-full py-2 text-sm font-semibold text-[var(--ink)] underline">{tr("Already have an account?")}</button>
        </div>
      </Backdrop>
    );
  }

  const slide = SLIDES[step];
  const last = step === n - 1;
  return (
    <Backdrop>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={tr("Back")} onClick={() => go(step - 1)} className="-ml-2 p-2"><ChevronLeft className="h-7 w-7 text-[var(--ink)]" /></button>
        <div className="flex flex-1 gap-2" role="progressbar" aria-valuemin={1} aria-valuemax={n} aria-valuenow={step + 1}>
          {SLIDES.map((_, i) => (
            <button key={i} type="button" aria-label={tr("Step {n}", { n: i + 1 })} onClick={() => go(i)}
              className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= step ? "bg-[var(--ink)]" : "bg-white/35")} />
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
        <h1 key={`t${step}`} className="mt-6 text-center text-[1.55rem] font-bold leading-snug" style={{ animation: "wd-welcome-up .45s ease-out both" }}>{tr(slide.title)}</h1>
        <div key={`a${step}`} className="flex min-h-0 flex-1 origin-center scale-[0.82] items-center justify-center"
          style={{ animation: `${dir.current > 0 ? "wd-i-in-r" : "wd-i-in-l"} .45s cubic-bezier(0.22,1,0.36,1) both` }}>{slide.art}</div>
        <LeaningKid key={`k${step}`} width={170} move={slide.move} art={slide.kid}>
          <p className="text-sm font-semibold text-primary">{last ? tr("Ready? Let's start!") : tr("Tap to continue")} →</p>
        </LeaningKid>
      </div>
      {last && (
        <button type="button" data-testid="intro-next" onClick={() => go(n)} style={{ animation: "wd-welcome-up .5s .4s ease-out both" }}
          className="mt-4 h-14 w-full rounded-2xl bg-[var(--ink)] text-lg font-bold text-white shadow-lg">{tr("Start now")} →</button>
      )}
    </Backdrop>
  );
}
