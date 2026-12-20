import * as React from "react";
import { BellRing, CalendarClock, Check, CheckCircle2, ChevronRight, Download, FileText, Languages, ShieldCheck, Truck } from "lucide-react";
import { langChosen, setLang, tr, useLang, type Lang } from "@/i18n";
import { cn } from "@/lib/utils";
import { POLICY_LINKS } from "./Policies";
import { Link } from "react-router-dom";
import { Logo, LogoMark, TAGLINE, TAMIL_TAGLINE } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { formatSize, useLatestRelease } from "@/lib/appUpdate";

const features = [
  { icon: CheckCircle2, title: "Customer-confirmed deliveries", text: "Stock only increases by the cans the customer actually received. Shortages are recorded automatically." },
  { icon: CalendarClock, title: "Know when water runs out", text: "Daily consumption tracking predicts your empty date and tells you when to order, factoring in delivery time." },
  { icon: BellRing, title: "Low-stock alerts", text: "One clear alert when stock is low or critical — in-app, email and optional WhatsApp. No spam." },
  { icon: Truck, title: "Orders & delivery tracking", text: "Regular and bulk orders, preferred dates, live status from pending to out for delivery." },
  { icon: FileText, title: "Automatic monthly bills", text: "Professional PDF invoices from confirmed deliveries, with balances, partial payments and credit notes." },
  { icon: ShieldCheck, title: "Secure by design", text: "Every supplier and customer sees only their own data, enforced by database row-level security." },
];

const CHOICES: { code: Lang; big: string; name: string; sub: string }[] = [
  { code: "ta", big: "அ", name: "தமிழ்", sub: "Tamil · வணக்கம்!" },
  { code: "en", big: "A", name: "English", sub: "ஆங்கிலம் · Hello!" },
  { code: "hi", big: "अ", name: "हिन्दी", sub: "Hindi · नमस्ते!" },
  { code: "te", big: "అ", name: "తెలుగు", sub: "Telugu · నమస్కారం!" },
  { code: "ml", big: "അ", name: "മലയാളം", sub: "Malayalam · നമസ്കാരം!" },
];

/** First visit: pick a language, then the page shows in it. */
function LanguageScreen({ onDone }: { onDone: () => void }) {
  const lang = useLang();
  const chosen = langChosen();
  const pick = (l: Lang) => { void setLang(l).then(onDone); };
  return (
    <div className="water-gradient flex min-h-screen flex-col items-center px-4 py-10 text-white">
      <Logo className="rounded-full bg-white px-4 py-2" />
      <h1 className="mt-8 text-center text-3xl font-extrabold">Choose your language</h1>
      <p className="tamil mt-1 text-center text-lg text-sky-50" data-no-translate>உங்கள் மொழியைத் தேர்வு செய்யவும்</p>
      <div className="mt-8 grid w-full max-w-md gap-3" role="radiogroup" aria-label="Language">
        {CHOICES.map((o) => (
          <button key={o.code} type="button" role="radio" aria-checked={chosen && lang === o.code} data-testid={`lang-${o.code}`} data-no-translate
            onClick={() => pick(o.code)}
            className="flex items-center gap-4 rounded-2xl bg-white p-4 text-left text-slate-900 shadow-lg transition active:scale-[.98]">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-2xl font-bold text-white">{o.big}</span>
            <span className="flex-1"><span className="block text-xl font-bold">{o.name}</span><span className="text-sm text-slate-500">{o.sub}</span></span>
            {chosen && lang === o.code ? <Check className="h-6 w-6 text-primary" /> : <ChevronRight className="h-6 w-6 text-slate-400" />}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Landing() {
  const release = useLatestRelease();
  const lang = useLang();
  const [picking, setPicking] = React.useState(() => !langChosen());
  if (picking) return <LanguageScreen onDone={() => { setPicking(false); window.scrollTo(0, 0); }} />;
  const current = CHOICES.find((c) => c.code === lang)?.name ?? "English";
  return (
    <div className="min-h-screen bg-white">
      <header className="safe-top mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-2 px-4">
        <Logo size="sm" className="shrink-0" />
        <div className="flex items-center gap-1 sm:gap-2">
          <button type="button" onClick={() => setPicking(true)} data-no-translate aria-label="Language"
            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Languages className="h-4 w-4" /> {current}
          </button>
          <Button variant="ghost" className="hidden sm:inline-flex" asChild><Link to="/login">{tr("Sign in")}</Link></Button>
          <Button asChild><Link to="/signup">{tr("Get started")}</Link></Button>
        </div>
      </header>

      <section className="water-gradient relative overflow-hidden">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
          <div className="text-white">
            {lang === "ta" && <p className="tamil mb-3 inline-block rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">{TAMIL_TAGLINE}</p>}
            <h1 className={cn("font-extrabold leading-tight tracking-tight", lang === "en" ? "text-4xl md:text-6xl" : "text-3xl md:text-5xl")}>{tr(TAGLINE)}</h1>
            <p className="mt-4 max-w-lg text-lg text-sky-50">
              {tr("Waterdrop keeps an accurate count of every water can — from supplier delivery to the last glass — so homes and offices order on time and suppliers bill exactly what was delivered.")}
            </p>
            <Link to="/login" className="mt-3 inline-block text-sm font-semibold text-white underline underline-offset-4 sm:hidden">{tr("Already have an account? Sign in")}</Link>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" className="bg-white text-primary hover:bg-sky-50" asChild>
                <Link to="/signup?role=customer">{tr("I need water")}</Link>
              </Button>
              <Button size="lg" variant="outline" className="border-white/60 bg-transparent text-white hover:bg-white/10 hover:text-white" asChild>
                <Link to="/signup?role=supplier">{tr("I supply water")}</Link>
              </Button>
            </div>
            {release.data && (
              <a href={release.data.download_url} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900/30 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-900/40">
                <Download className="h-4 w-4" /> {tr("Download Android app")} · v{release.data.version_name}{release.data.file_size ? ` · ${formatSize(release.data.file_size)}` : ""}
              </a>
            )}
          </div>
          <div className="relative mx-auto w-full max-w-sm">
            <div className="rounded-3xl bg-white p-6 shadow-2xl">
              <p className="text-sm font-medium text-slate-500">{tr("Water cans available")}</p>
              <div className="mt-2 flex items-end gap-2">
                <span className="text-6xl font-extrabold text-slate-900">4</span>
                <span className="mb-2 text-slate-500">{tr("cans")}</span>
                <span className="mb-3 ml-auto rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{tr("Low stock")}</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-slate-500">{tr("Runs out")}</p><p className="font-semibold">{tr("Fri, in 2 days")}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-slate-500">{tr("Avg use")}</p><p className="font-semibold">{tr("2 cans/day")}</p></div>
              </div>
              <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700">{tr("Order now — delivery takes 1 day.")}</div>
              <Button size="lg" className="mt-4 w-full">{tr("Order Water")}</Button>
            </div>
            <LogoMark className="absolute -right-6 -top-6 h-16 w-16 rotate-12 opacity-90" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="text-center text-3xl font-bold">{tr("Built for real water can deliveries")}</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-muted-foreground">
          {tr("Fixes short deliveries, forgotten orders and messy month-end billing.")}
        </p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="rounded-2xl border p-6">
              <f.icon className="h-8 w-8 text-primary" />
              <h3 className="mt-3 font-semibold">{tr(f.title)}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{tr(f.text)}</p>
            </div>
          ))}
        </div>
      </section>
      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} Waterdrop · {tr(TAGLINE)}
        <nav className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-2" aria-label="Policies">
          {POLICY_LINKS.map(([to, label]) => <Link key={to} to={to} className="hover:text-primary hover:underline">{tr(label)}</Link>)}
        </nav>
      </footer>
    </div>
  );
}
