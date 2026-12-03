import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { LogoMark } from "@/components/brand/Logo";
import { firstName } from "@/lib/qr";
import { tr } from "@/i18n";

const KEY = "wd-welcomed";

const greeting = (h: number) => (h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");

/** "Welcome, Meena 👋" once each time the app is opened, then fades away. */
export function WelcomeSplash() {
  const { profile, supplier } = useAuth();
  const [phase, setPhase] = React.useState<"hidden" | "in" | "out">("hidden");
  React.useEffect(() => {
    if (!profile) return;
    let seen = false;
    try { seen = sessionStorage.getItem(KEY) === profile.id; sessionStorage.setItem(KEY, profile.id); } catch { /* storage blocked */ }
    if (seen) return;
    setPhase("in");
    const t1 = setTimeout(() => setPhase("out"), 1700);
    const t2 = setTimeout(() => setPhase("hidden"), 2200);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [profile]);
  if (phase === "hidden" || !profile) return null;
  const place = supplier?.business_name;
  return (
    <div role="status" aria-live="polite" onClick={() => setPhase("hidden")}
      className={`fixed inset-0 z-[90] flex flex-col items-center justify-center gap-4 bg-gradient-to-b from-sky-50 to-white p-6 text-center transition-opacity duration-500 ${phase === "out" ? "opacity-0" : "opacity-100"}`}>
      <div className="wd-welcome-pop"><LogoMark className="h-16 w-16" /></div>
      <p className="wd-welcome-up text-sm font-semibold uppercase tracking-wider text-primary">{greeting(new Date().getHours())}</p>
      <h1 className="wd-welcome-up text-3xl font-extrabold text-foreground" style={{ animationDelay: "120ms" }}>
        {tr("Welcome,")}{" "}{firstName(profile.full_name)} 👋
      </h1>
      {place && <p className="wd-welcome-up text-muted-foreground" style={{ animationDelay: "240ms" }}>{place}</p>}
    </div>
  );
}
