import { Building2, Home, Lock, Mail, Phone, User } from "lucide-react";
import * as React from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import { Logo, TAGLINE, TAMIL_TAGLINE } from "@/components/brand/Logo";
import { AuthHero } from "@/components/brand/AuthMascots";
import { Button } from "@/components/ui/button";
import { Field, Input, PasswordInput } from "@/components/ui/input";
import { errorMessage } from "@/lib/errors";
import { siteUrl } from "@/lib/native";
import { authProviders, rpc, supabase } from "@/lib/supabase";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";
import { LanguageToggle } from "@/components/layout/LanguagePicker";
import { authRedirect, signInWithGoogle } from "@/lib/authFlow";
import { isNativeApp } from "@/lib/native";
import { App as CapApp } from "@capacitor/app";
import { PhoneHintButton, useAutoPhoneHint } from "@/lib/phoneHint";

const introSeenNow = () => { try { return localStorage.getItem("wd-intro-done") === "1"; } catch { return true; } };

/** Sends the signup confirmation email again (Supabase limits how often). */
export function ResendConfirmation({ email, next }: { email: string; next?: string | null }) {
  const [busy, setBusy] = React.useState(false);
  const [wait, setWait] = React.useState(0);
  React.useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const resend = async () => {
    setBusy(true);
    const { error } = await supabase.auth.resend({
      type: "signup", email: email.trim(), options: { emailRedirectTo: authRedirect(next ?? "/home") },
    });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success(`Confirmation email sent to ${email.trim()}`);
    setWait(60);
  };
  return (
    <Button type="button" variant="outline" className="w-full" loading={busy} disabled={wait > 0 || !email.trim()} onClick={resend}>
      {wait > 0 ? `Resend email (${wait}s)` : tr("Resend confirmation email")}
    </Button>
  );
}

const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

/** One tap: Google account picker, then back in the app signed in. */
export function GoogleButton({ next }: { next?: string | null }) {
  const navigate = useNavigate();
  const [busy, setBusy] = React.useState(false);
  const providers = useQuery({ queryKey: ["auth-providers"], queryFn: authProviders, staleTime: 10 * 60_000 });
  // Hide only when the server clearly says Google is off (not while loading or if the check fails).
  if (providers.data && providers.data.google === false) return null;
  return (
    <Button type="button" variant="outline" size="lg" className="w-full gap-2" loading={busy} data-testid="google-signin"
      onClick={async () => {
        setBusy(true);
        try {
          // Native account picker signs in right here; the browser flow comes back through the app link.
          if (await signInWithGoogle(next ?? "/home") === "done") navigate(next ?? "/home", { replace: true });
        } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
      }}>
      <GoogleIcon />{" "}{tr("Continue with Google")}
    </Button>
  );
}

/** "or" divider, shown only when Google sign-in is on. */
const OrLine = () => {
  const providers = useQuery({ queryKey: ["auth-providers"], queryFn: authProviders, staleTime: 10 * 60_000 });
  return providers.data && providers.data.google === false ? null : <OrLineView />;
};
const OrLineView = () => (
  <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />{tr("or")}<span className="h-px flex-1 bg-border" /></div>
);

/** 6-digit code from the email: finish signing in without leaving the app. */
function CodeForm({ email, type, onDone }: { email: string; type: "signup" | "email"; onDone: () => void }) {
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type });
    setBusy(false);
    if (error) return toast.error(/expired|invalid/i.test(error.message) ? tr("That code is wrong or expired. Check the latest email or send a new one.") : errorMessage(error));
    onDone();
  };
  return (
    <form onSubmit={verify} className="space-y-3">
      <Field label={tr("6-digit code from the email")} htmlFor="otp">
        <Input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={10} placeholder="123456" className="text-center text-2xl tracking-[0.4em]"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={busy} disabled={code.length < 6}>{tr("Continue")}</Button>
    </form>
  );
}

/** Round blue icon badge at the start of a field (sign-in look). */
function IconWrap({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <span aria-hidden className="pointer-events-none absolute left-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-white shadow">{icon}</span>
    </div>
  );
}

function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  // Soft water scene with clouds and bubbles; our mascots lean on the card (hands over its top edge).
  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-gradient-to-b from-[var(--auth-from)] via-[var(--auth-via)] to-[var(--auth-to)]">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -left-10 top-24 h-16 w-40 rounded-full bg-white/80 blur-[2px]" />
        <div className="absolute left-6 top-16 h-12 w-24 rounded-full bg-white/80 blur-[2px]" />
        <div className="absolute -right-8 top-40 h-14 w-36 rounded-full bg-white/70 blur-[2px]" />
        <div className="absolute bottom-24 left-8 h-6 w-6 rounded-full border-2 border-sky-300/70" />
        <div className="absolute bottom-48 right-10 h-9 w-9 rounded-full border-2 border-sky-300/60" />
        <div className="absolute right-1/4 top-12 h-4 w-4 rounded-full border-2 border-sky-300/70" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-sky-300/40 to-transparent" />
      </div>
      <div className="safe-top relative mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-5 pb-8 pt-4">
        <div className="flex items-center justify-between gap-3"><Logo /><LanguageToggle /></div>
        <div className="relative mt-4">
          <AuthHero />
          <div className="relative z-10 -mt-[10px] rounded-[2rem] border border-white bg-white/95 p-6 pt-9 shadow-[0_20px_60px_-20px_rgba(11,107,203,0.45)] backdrop-blur
            [&_input]:h-12 [&_input]:rounded-2xl [&_input]:bg-slate-50">
            <h1 className="text-center text-3xl font-extrabold text-primary">{title}</h1>
            {subtitle && <p className="mt-1 text-center text-sm text-muted-foreground">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-slate-500">{TAGLINE} · <span className="tamil">{TAMIL_TAGLINE}</span></p>
      </div>
    </div>
  );
}

export function Login() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { session } = useAuth();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [unconfirmed, setUnconfirmed] = React.useState(false);
  const [mode, setMode] = React.useState<"password" | "code" | "code-sent">("password");
  const next = params.get("next") || "/home";
  if (session) return <Navigate to={next} replace />;
  // App, first launch: show the welcome intro before the login form.
  // Opening the app logged out lands here as /login?next=/home, so that still counts as a fresh start.
  if (isNativeApp && ["/home", "/", "/app", "/supplier"].includes(next) && !introSeenNow()) return <Navigate to="/start" replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    if (mode === "code") {
      const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: authRedirect(next) } });
      setLoading(false);
      if (error) return toast.error(/signups not allowed|not found/i.test(error.message) ? tr("No account with this email. Create one first.") : errorMessage(error));
      return setMode("code-sent");
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) {
      const notConfirmed = /email not confirmed/i.test(error.message) || (error as { code?: string }).code === "email_not_confirmed";
      setUnconfirmed(notConfirmed);
      return toast.error(notConfirmed ? tr("Please verify your email first. Enter the code we sent you.") : errorMessage(error));
    }
    navigate(next, { replace: true });
  }

  if (mode === "code-sent") {
    return (
      <AuthShell title={tr("Check your email")} subtitle={`${tr("We sent a 6-digit code to")} ${email.trim()}`}>
        <CodeForm email={email} type="email" onDone={() => navigate(next, { replace: true })} />
        <button type="button" className="mt-4 text-sm text-primary hover:underline" onClick={() => setMode("code")}>{tr("Use a different email")}</button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={tr("Welcome back")} subtitle={tr("Sign in to your Waterdrop account")}>
      <GoogleButton next={next} />
      <OrLine />
      <form onSubmit={submit} className="space-y-4">
        <Field label={tr("Email")} htmlFor="email">
          <IconWrap icon={<Mail className="h-4 w-4" />}><Input id="email" className="pl-12" type="email" autoCapitalize="none" autoCorrect="off" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)}/></IconWrap>
        </Field>
        {mode === "password" && (
          <Field label={tr("Password")} htmlFor="password">
            <IconWrap icon={<Lock className="h-4 w-4" />}><PasswordInput id="password" className="pl-12" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}/></IconWrap>
          </Field>
        )}
        <Button type="submit" className="w-full" size="lg" loading={loading}>{mode === "code" ? tr("Email me a code") : tr("Sign in")}</Button>
      </form>
      <button type="button" className="mt-3 w-full text-center text-sm font-medium text-primary hover:underline" onClick={() => setMode(mode === "code" ? "password" : "code")}>
        {mode === "code" ? tr("Sign in with password instead") : tr("Sign in with an email code instead")}
      </button>
      {unconfirmed && (
        <div className="mt-4 space-y-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <p><b>{tr("Email not verified yet.")}</b>{" "}{tr("Enter the code from the Waterdrop email (check Spam too).")}</p>
          <CodeForm email={email} type="signup" onDone={() => navigate(next, { replace: true })} />
          <ResendConfirmation email={email} next={params.get("next")} />
        </div>
      )}
      <div className="mt-4 flex justify-between text-sm">
        <Link to="/forgot-password" className="text-primary hover:underline">{tr("Reset password")}</Link>
        <Link to={`/signup${params.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-primary hover:underline">{tr("Create account")}</Link>
      </div>
    </AuthShell>
  );
}

export function Signup() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const initialRole = params.get("role") === "supplier" ? "supplier" : "customer";
  const [role, setRole] = React.useState<"customer" | "supplier">(initialRole);
  const [form, setForm] = React.useState({ full_name: "", phone: "", email: "", password: "" });
  const [loading, setLoading] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const next = params.get("next");

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.password.length < 8) return toast.error(tr("Password must be at least 8 characters"));
    if (!/^\+?[0-9 ]{7,16}$/.test(form.phone.trim())) return toast.error(tr("Enter a valid mobile number"));
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: {
        data: { full_name: form.full_name.trim(), phone: form.phone.trim(), role },
        emailRedirectTo: authRedirect(next ?? "/home"),
      },
    });
    setLoading(false);
    if (error) return toast.error(errorMessage(error));
    if (data.session) navigate(next ?? "/home", { replace: true });
    else setSent(true);
  }

  if (sent) return <SignupSent email={form.email} password={form.password} next={next} />;

  return (
    <AuthShell title={tr("Create your account")} subtitle={tr("Takes less than a minute.")}>
      <GoogleButton next={next} />
      <OrLine />
      <div className="mb-5 grid grid-cols-2 gap-2" role="radiogroup" aria-label={tr("Account type")}>
        {([
          ["customer", Home, "I need water", "Home / office"],
          ["supplier", Building2, "I supply water", "Water business"],
        ] as const).map(([value, Icon, label, sub]) => (
          <button key={value} type="button" role="radio" aria-checked={role === value} onClick={() => setRole(value)}
            className={cn("rounded-xl border-2 p-3 text-left transition-colors", role === value ? "border-primary bg-secondary" : "border-border hover:border-primary/40")}>
            <Icon className="h-5 w-5 text-primary" />
            <p className="mt-1 text-sm font-semibold">{label}</p>
            <p className="text-xs text-muted-foreground">{sub}</p>
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4">
        <Field label={role === "supplier" ? tr("Owner name") : tr("Your name")} htmlFor="name">
          <IconWrap icon={<User className="h-4 w-4" />}><Input id="name" className="pl-12" required autoComplete="name" value={form.full_name} onChange={set("full_name")}/></IconWrap>
        </Field>
        <Field label={tr("Mobile number")} htmlFor="phone">
          <IconWrap icon={<Phone className="h-4 w-4" />}><Input id="phone" className="pl-12" required type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={form.phone} onChange={set("phone")}/></IconWrap>
        </Field>
        <Field label={tr("Email")} htmlFor="email">
          <IconWrap icon={<Mail className="h-4 w-4" />}><Input id="email" className="pl-12" required type="email" autoCapitalize="none" autoCorrect="off" autoComplete="email" value={form.email} onChange={set("email")}/></IconWrap>
        </Field>
        <Field label={tr("Password")} htmlFor="password" hint={tr("At least 8 characters")}>
          <IconWrap icon={<Lock className="h-4 w-4" />}><PasswordInput id="password" className="pl-12" required autoComplete="new-password" minLength={8} value={form.password} onChange={set("password")}/></IconWrap>
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={loading}>{tr("Create account")}</Button>
      </form>
      <p className="mt-4 text-center text-sm">{tr("Already have an account?")}{" "}<Link to="/login" className="text-primary hover:underline">{tr("Sign in")}</Link></p>
    </AuthShell>
  );
}

/**
 * After sign-up: type the 6-digit code from the email. If they tap the email link instead,
 * the app opens signed in; and when they come back to the app we try to sign in for them.
 */
function SignupSent({ email, password, next }: { email: string; password: string; next: string | null }) {
  const navigate = useNavigate();
  const [checking, setChecking] = React.useState(false);
  const go = React.useCallback(() => navigate(next ?? "/home", { replace: true }), [navigate, next]);
  const tryPassword = React.useCallback(async (quiet: boolean) => {
    setChecking(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setChecking(false);
    if (!error) return go();
    if (!quiet) toast.error(tr("Not verified yet. Enter the code from the email, or tap the link in it."));
  }, [email, password, go]);
  React.useEffect(() => {
    const onFocus = () => { if (document.visibilityState === "visible") tryPassword(true); };
    document.addEventListener("visibilitychange", onFocus);
    const sub = isNativeApp ? CapApp.addListener("appStateChange", ({ isActive }) => { if (isActive) tryPassword(true); }) : null;
    return () => { document.removeEventListener("visibilitychange", onFocus); sub?.then((h) => h.remove()); };
  }, [tryPassword]);
  return (
    <AuthShell title={tr("Check your email")} subtitle={`${tr("We sent a 6-digit code to")} ${email.trim()}`}>
      <CodeForm email={email} type="signup" onDone={go} />
      <p className="mt-3 text-xs text-muted-foreground">{tr("You can also tap the link in the email. Not there? Check Spam, or send it again.")}</p>
      <div className="mt-4 space-y-2">
        <Button type="button" variant="ghost" className="w-full" loading={checking} onClick={() => tryPassword(false)}>{tr("I tapped the link, continue")}</Button>
        <ResendConfirmation email={email} next={next} />
        <Button asChild variant="outline" className="w-full"><Link to="/login">{tr("Back to sign in")}</Link></Button>
      </div>
    </AuthShell>
  );
}

/** Google sign-ups: choose "I need water" / "I supply water" and add a mobile number, once. */
export function FirstTimeSetup() {
  const navigate = useNavigate();
  const { profile, refresh, session } = useAuth();
  const [role, setRole] = React.useState<"customer" | "supplier">("customer");
  const [name, setName] = React.useState(profile?.full_name ?? "");
  const [phone, setPhone] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  useAutoPhoneHint(phone, setPhone);
  React.useEffect(() => { if (profile?.full_name && !name) setName(profile.full_name); }, [profile?.full_name, name]);
  if (!session) return <Navigate to="/login" replace />;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\+?[0-9 ]{7,16}$/.test(phone.trim())) return toast.error(tr("Enter a valid mobile number"));
    setBusy(true);
    try {
      await rpc("complete_first_time_setup", { p_role: role, p_full_name: name.trim(), p_phone: phone.trim() });
      await refresh();
      navigate("/home", { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title={tr("Welcome to Waterdrop")} subtitle={tr("Two quick things and you're in.")}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={tr("Account type")}>
          {([["customer", Home, "I need water", "Home / office"], ["supplier", Building2, "I supply water", "Water business"]] as const).map(([value, Icon, label, sub]) => (
            <button key={value} type="button" role="radio" aria-checked={role === value} onClick={() => setRole(value)}
              className={cn("rounded-xl border-2 p-3 text-left transition-colors", role === value ? "border-primary bg-secondary" : "border-border hover:border-primary/40")}>
              <Icon className="h-5 w-5 text-primary" />
              <p className="mt-1 text-sm font-semibold">{tr(label)}</p>
              <p className="text-xs text-muted-foreground">{tr(sub)}</p>
            </button>
          ))}
        </div>
        <Field label={role === "supplier" ? tr("Owner name") : tr("Your name")} htmlFor="fts-name"><IconWrap icon={<User className="h-4 w-4" />}><Input id="fts-name" className="pl-12" required value={name} onChange={(e) => setName(e.target.value)}/></IconWrap></Field>
        <Field label={tr("Mobile number")} htmlFor="fts-phone"><IconWrap icon={<Phone className="h-4 w-4" />}><Input id="fts-phone" className="pl-12" required type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)}/></IconWrap><PhoneHintButton onPick={setPhone} /></Field>
        <Button type="submit" size="lg" className="w-full" loading={busy}>{tr("Continue")}</Button>
      </form>
    </AuthShell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${siteUrl()}/reset-password` });
    setLoading(false);
    if (error) return toast.error(errorMessage(error));
    setSent(true);
  }
  return (
    <AuthShell title={tr("Reset password")} subtitle={sent ? tr("If that email has an account, a reset link is on its way.") : tr("We'll email you a reset link.")}>
      {!sent && (
        <form onSubmit={submit} className="space-y-4">
          <Field label={tr("Email")} htmlFor="email"><IconWrap icon={<Mail className="h-4 w-4" />}><Input id="email" className="pl-12" type="email" autoCapitalize="none" autoCorrect="off" required value={email} onChange={(e) => setEmail(e.target.value)}/></IconWrap></Field>
          <Button type="submit" className="w-full" loading={loading}>{tr("Send reset link")}</Button>
        </form>
      )}
      <Link to="/login" className="mt-4 block text-sm text-primary hover:underline">{tr("Back to sign in")}</Link>
    </AuthShell>
  );
}

export function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return toast.error(tr("Password must be at least 8 characters"));
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) return toast.error(errorMessage(error));
    toast.success(tr("Password updated"));
    navigate("/home", { replace: true });
  }
  return (
    <AuthShell title={tr("Choose a new password")}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={tr("New password")} htmlFor="pw"><IconWrap icon={<Lock className="h-4 w-4" />}><PasswordInput id="pw" className="pl-12" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)}/></IconWrap></Field>
        <Button type="submit" className="w-full" loading={loading}>{tr("Update password")}</Button>
      </form>
    </AuthShell>
  );
}
