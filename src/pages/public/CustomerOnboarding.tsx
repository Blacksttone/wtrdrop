import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, Clock, Home, KeyRound, Search, Store, Users, BadgeCheck } from "lucide-react";
import * as React from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ACCOUNT_TYPES, useAuth } from "@/auth/AuthProvider";
import { FullPageLoader } from "@/auth/guards";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { LocationPicker } from "@/components/water/LocationControls";
import { QrScanButton } from "@/components/water/QrScanButton";
import { StatusBadge } from "@/components/water/StatusBadge";
import { errorMessage } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { HOUSEHOLD_TYPES, suggestedDailyCans } from "@/lib/household";
import type { GeoPoint } from "@/lib/location";
import { parseFamilyQr, parseSupplierQr } from "@/lib/qr";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import type { AccountType, ConnectionRequest, CustomerAccount } from "@/types/db";
import { clearInvite, readInvite, Shell } from "./Onboarding";
import { tr } from "@/i18n";
import { PhoneHintButton } from "@/lib/phoneHint";

type SupplierHit = { supplier_id: string; business_name: string; delivery_area: string | null; address: string; logo_url: string | null; verified?: boolean };

const TYPE_CARDS: { value: AccountType; icon: typeof Home; title: string; sub: string; namePlaceholder: string }[] = [
  { value: "home", icon: Home, title: "Home", sub: "House or flat (veedu)", namePlaceholder: "e.g. Iyer family" },
  { value: "store", icon: Store, title: "Store", sub: "Shop, hotel, mess", namePlaceholder: "e.g. Raja Stores" },
  { value: "company", icon: Building2, title: "Company", sub: "Office, factory, branches", namePlaceholder: "e.g. Sri Tech Pvt Ltd" },
];

/** Pending supplier requests for the user's accounts (shown while waiting for approval). */
export function PendingRequests({ onlyIfAny = true }: { onlyIfAny?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["my-connection-requests"],
    queryFn: async () => {
      const { data, error } = await supabase.from("supplier_connection_requests")
        .select("*, suppliers(business_name)").order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data as ConnectionRequest[];
    },
    refetchInterval: 30_000,
  });
  const rows = (q.data ?? []).filter((r) => r.status !== "cancelled");
  if (onlyIfAny && !rows.length) return null;
  return (
    <Card className="mb-6">
      <CardHeader><CardTitle>{tr("Your supplier requests")}</CardTitle><CardDescription>{tr("We'll notify you when the supplier answers.")}</CardDescription></CardHeader>
      <CardContent>
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium">{r.suppliers?.business_name}</p>
                <p className="truncate text-xs text-muted-foreground">{r.branch_name ? `${r.branch_name} · ` : ""}{r.address}</p>
                <p className="text-xs text-muted-foreground">{tr("Sent")}{" "}{formatDate(r.created_at)}{r.reason ? ` · ${r.reason}` : ""}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {r.status === "pending" ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><Clock className="h-3 w-3" />{" "}{tr("Waiting")}</span>
                  : <StatusBadge status={r.status === "approved" ? "confirmed" : "rejected"} label={r.status === "approved" ? tr("Accepted") : tr("Declined")} />}
                {r.status === "pending" && (
                  <button className="text-xs text-primary underline" onClick={async () => {
                    try { await rpc("cancel_connection_request", { p_request_id: r.id }); qc.invalidateQueries({ queryKey: ["my-connection-requests"] }); }
                    catch (e) { toast.error(errorMessage(e)); }
                  }}>{tr("Cancel")}</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function CustomerOnboarding() {
  const { profile, customers, accounts, memberships, refresh, loadingProfile, setActiveCustomerId } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const pending = readInvite();
  const adding = params.get("add") === "1";
  const adminAccounts = accounts.filter((a) => memberships.some((m) => m.account_id === a.id && m.status === "active" && (m.role === "owner" || m.role === "admin")));

  const [accountId, setAccountId] = React.useState<string>(params.get("account") ?? "");
  const account: CustomerAccount | undefined = accounts.find((a) => a.id === accountId) ?? (adminAccounts.length === 1 && !params.get("new") ? adminAccounts[0] : undefined);
  const familyParam = parseFamilyQr(params.get("family") ?? "");
  const [mode, setMode] = React.useState<"choose" | "join">(familyParam ? "join" : "choose");
  const [type, setType] = React.useState<AccountType>("home");
  const [accName, setAccName] = React.useState(profile?.full_name ?? "");
  const [creating, setCreating] = React.useState(false);
  const [joinCode, setJoinCode] = React.useState(familyParam ?? "");
  const [joining, setJoining] = React.useState(false);

  const [f, setF] = React.useState({ branch: "", name: profile?.full_name ?? "", phone: profile?.phone ?? "", address: "", instructions: "", opening: "", daily: "2", household: "", members: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const [tab, setTab] = React.useState<"search" | "code">(pending.token || pending.code || params.get("invite") || params.get("code") ? "code" : "search");
  const [query, setQuery] = React.useState("");
  const [picked, setPicked] = React.useState<SupplierHit | null>(null);
  const [token, setToken] = React.useState(params.get("invite") ?? pending.token ?? "");
  const [code, setCode] = React.useState(params.get("code") ?? pending.code ?? "");
  const [lookupCode, setLookupCode] = React.useState(token ? "" : code);
  const [submitting, setSubmitting] = React.useState(false);
  const [loc, setLoc] = React.useState<GeoPoint | null>(null);
  const [sent, setSent] = React.useState(false);
  // While waiting for the supplier: check every few seconds and open the app once they accept.
  const startCount = React.useRef(customers.length);
  React.useEffect(() => {
    if (!sent) return;
    startCount.current = customers.length;
    const t = setInterval(() => { refresh().catch(() => {}); }, 8000);
    return () => clearInterval(t);
  }, [sent]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (sent && customers.length > startCount.current) {
      toast.success(tr("Your supplier accepted. Welcome!"));
      navigate("/app", { replace: true });
    }
  }, [sent, customers.length, navigate]);

  const search = useQuery({
    queryKey: ["supplier-search", query],
    enabled: tab === "search" && Boolean(account),
    queryFn: () => rpc<SupplierHit[]>("search_suppliers", { p_query: query || null }),
  });
  const lookup = useQuery({
    queryKey: ["lookup-supplier", token, lookupCode],
    enabled: tab === "code" && Boolean(token || lookupCode.length >= 6),
    queryFn: () => rpc<SupplierHit[]>("lookup_supplier", { p_code: token ? null : lookupCode, p_invite_token: token || null }),
  });
  const codeSupplier = lookup.data?.[0];

  if (loadingProfile) return <FullPageLoader />;
  if (profile?.role !== "customer") return <Navigate to="/home" replace />;
  if (customers.length > 0 && !adding && !token && !params.get("code") && !sent && !familyParam) return <Navigate to="/app" replace />;

  const suggestion = suggestedDailyCans(Number(f.members) || 0);
  const branchLabel = account ? tr(ACCOUNT_TYPES[account.account_type].branchWord) : "home";
  const onScan = (text: string) => {
    const qr = parseSupplierQr(text);
    if (!qr) return toast.error(tr("That QR code is not a Waterdrop supplier code."));
    if ("token" in qr) { setToken(qr.token); setCode(""); setLookupCode(""); } else { setToken(""); setCode(qr.code); setLookupCode(qr.code); }
    toast.success(tr("QR code scanned"));
  };

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const a = await rpc<CustomerAccount>("create_customer_account", { p_name: accName, p_type: type });
      await refresh();
      setAccountId(a.id);
      if (type === "home" && f.household === "") setF((x) => ({ ...x, household: "family" }));
      if (type !== "home") setF((x) => ({ ...x, branch: x.branch || "Main branch", household: type === "store" ? "shop" : "office" }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  async function joinAccount(e: React.FormEvent) {
    e.preventDefault();
    setJoining(true);
    try {
      await rpc("join_customer_account", { p_code: joinCode });
      await refresh();
      toast.success(tr("You joined the account"));
      navigate("/app", { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setJoining(false);
    }
  }

  const branchArgs = () => ({
    p_branch_name: f.branch || null, p_delivery_instructions: f.instructions || null, p_household_type: f.household || null,
    p_members_count: f.members === "" ? null : Number(f.members), p_opening_stock: f.opening === "" ? null : Number(f.opening),
    p_daily_consumption: Number(f.daily) || 0,
  });

  // Location is optional: a failure here never undoes the connection.
  async function saveLocation(fn: string, target: Record<string, string>) {
    try {
      await rpc(fn, { ...target, p_latitude: loc!.latitude, p_longitude: loc!.longitude, p_accuracy_m: loc!.accuracy == null ? null : Math.round(loc!.accuracy) });
    } catch (e) {
      toast.warning(`Connected, but the location was not saved: ${errorMessage(e)}`);
    }
  }

  async function submit() {
    if (!account) return;
    if (f.name.trim().length < 2 || f.address.trim().length < 3) return toast.error(tr("Enter the contact name and delivery address"));
    if (f.members !== "" && !(Number(f.members) >= 1 && Number(f.members) <= 500)) return toast.error(tr("Number of members should be between 1 and 500"));
    if (f.opening !== "" && !(Number(f.opening) >= 0 && Number(f.opening) <= 1000)) return toast.error(tr("Full cans should be between 0 and 1000"));
    if (!(Number(f.daily) >= 0 && Number(f.daily) <= 1000)) return toast.error(tr("Cans used per day should be between 0 and 1000"));
    setSubmitting(true);
    try {
      if (tab === "search") {
        if (!picked) return toast.error(tr("Choose a supplier from the list"));
        const req = await rpc<{ id: string }>("request_supplier_connection", {
          p_account_id: account.id, p_supplier_id: picked.supplier_id, p_contact_name: f.name, p_phone: f.phone || null, p_address: f.address, ...branchArgs(),
        });
        if (loc) await saveLocation("set_request_location", { p_request_id: req.id });
        qc.invalidateQueries({ queryKey: ["my-connection-requests"] });
        setSent(true);
        toast.success(`Request sent to ${picked.business_name}`);
      } else {
        if (!codeSupplier) return toast.error(tr("Enter or scan the supplier code first"));
        const c = await rpc<{ id: string }>("connect_to_supplier", {
          p_customer_name: f.name, p_phone: f.phone || null, p_address: f.address, p_business_code: token ? null : lookupCode,
          p_invite_token: token || null, p_account_id: account.id, ...branchArgs(),
        });
        if (loc) await saveLocation("set_customer_location", { p_customer_id: c.id });
        clearInvite();
        await refresh();
        setActiveCustomerId(c.id);
        toast.success(`Connected to ${codeSupplier.business_name}`);
        navigate("/app", { replace: true });
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  // ---- Request sent: waiting screen
  if (sent) {
    return (
      <Shell step="Waiting for your supplier">
        <div className="mb-6 rounded-2xl bg-secondary p-5 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-stock-ok" />
          <h1 className="mt-2 text-xl font-bold">{tr("Request sent")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{tr("The supplier will review it. You'll get a notification when they accept.")}</p>
        </div>
        <PendingRequests onlyIfAny={false} />
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" onClick={() => { setSent(false); setPicked(null); }}>{tr("Request another supplier")}</Button>
          {customers.length > 0 && <Button onClick={() => navigate("/app")}>{tr("Go to the app")}</Button>}
        </div>
      </Shell>
    );
  }

  // ---- Step 1: account type (or join with a code)
  if (!account) {
    return (
      <Shell step="Step 1 of 3 · Who needs water?">
        <PendingRequests />
        {mode === "join" ? (
          <Card>
            <CardHeader><CardTitle>{tr("Join your family or team")}</CardTitle><CardDescription>{tr("Scan the QR code or enter the 8-letter code the account owner shared with you.")}</CardDescription></CardHeader>
            <CardContent>
              <div className="mb-3">
                <QrScanButton label={tr("Scan family / team QR")} onResult={(text) => {
                  const code = parseFamilyQr(text);
                  if (!code) return toast.error(tr("That QR code is not a Waterdrop family / team code."));
                  setJoinCode(code);
                  toast.success(tr("Code scanned. Tap Join."));
                }} />
              </div>
              <form onSubmit={joinAccount} className="flex gap-2">
                <Input aria-label={tr("Family or team code")} placeholder={tr("CODE")} className="uppercase tracking-widest" maxLength={8} autoCapitalize="characters"
                  value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} />
                <Button type="submit" disabled={joinCode.length !== 8} loading={joining}>{tr("Join")}</Button>
              </form>
              <Button variant="link" className="mt-2 px-0" onClick={() => setMode("choose")}>{tr("Create my own home, store or company instead")}</Button>
            </CardContent>
          </Card>
        ) : (
          <form onSubmit={createAccount} className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold">{tr("Who are you ordering water for?")}</h1>
              <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label={tr("Account type")}>
                {TYPE_CARDS.map((t) => (
                  <button key={t.value} type="button" role="radio" aria-checked={type === t.value} onClick={() => setType(t.value)}
                    className={cn("rounded-xl border-2 p-3 text-left transition-colors", type === t.value ? "border-primary bg-secondary" : "border-border bg-card hover:border-primary/40")}>
                    <t.icon className="h-6 w-6 text-primary" />
                    <p className="mt-1 font-semibold">{tr(t.title)}</p>
                    <p className="text-xs text-muted-foreground">{tr(t.sub)}</p>
                  </button>
                ))}
              </div>
            </div>
            <Field label={type === "home" ? tr("Family / home name") : type === "store" ? tr("Store name") : tr("Company name")} htmlFor="an">
              <Input id="an" required minLength={2} maxLength={120} value={accName} placeholder={TYPE_CARDS.find((t) => t.value === type)!.namePlaceholder} onChange={(e) => setAccName(e.target.value)} />
            </Field>
            <p className="text-xs text-muted-foreground">
              {type === "home" ? tr("You can add family members later so everyone can order and confirm deliveries.") : tr("You can add branches and team members later. Each branch can have its own supplier, with one combined bill per supplier.")}
            </p>
            <Button type="submit" size="lg" className="w-full" loading={creating}>{tr("Continue")}</Button>
            <button type="button" className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed p-3 text-sm font-medium text-primary hover:bg-secondary" onClick={() => setMode("join")}>
              <Users className="h-4 w-4" />{" "}{tr("I have a family / team code")}
            </button>
          </form>
        )}
      </Shell>
    );
  }

  // ---- Steps 2 & 3: branch details + supplier
  return (
    <Shell step={`${account.name} · ${adding ? `Add a ${branchLabel}` : "Steps 2–3 of 3"}`}>
      {adminAccounts.length > 1 && (
        <Field label={tr("Account")} htmlFor="acct" className="mb-4">
          <Select id="acct" value={account.id} onChange={(e) => setAccountId(e.target.value)}>
            {adminAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({tr(ACCOUNT_TYPES[a.account_type].label)})</option>)}
          </Select>
        </Field>
      )}
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>{tr("Delivery details")}</CardTitle><CardDescription>{tr("Where should water be delivered?")}</CardDescription></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {account.account_type !== "home" && (
              <Field label={tr("Branch name")} htmlFor="bn" className="sm:col-span-2"><Input id="bn" maxLength={80} value={f.branch} placeholder={tr("e.g. Anna Nagar branch")} onChange={set("branch")} /></Field>
            )}
            <Field label={tr("Contact person")} htmlFor="n"><Input id="n" required minLength={2} value={f.name} onChange={set("name")} /></Field>
            <Field label={tr("Mobile number")} htmlFor="p"><Input id="p" type="tel" inputMode="tel" pattern="\+?[0-9 ]{7,16}" value={f.phone} onChange={set("phone")} /><PhoneHintButton onPick={(p) => setF((x) => ({ ...x, phone: p }))} /></Field>
            <Field label={tr("Delivery address")} htmlFor="a" className="sm:col-span-2"><Textarea id="a" required minLength={3} value={f.address} onChange={set("address")} /></Field>
            <Field label={tr("Delivery instructions (optional)")} htmlFor="i" className="sm:col-span-2"><Input id="i" placeholder={tr("e.g. 2nd floor, ring the bell")} value={f.instructions} onChange={set("instructions")} /></Field>
            <div className="sm:col-span-2">
              <LocationPicker value={loc} onChange={setLoc} label={tr("Use my current location")}
                hint={tr("Optional. Tap this only while you are at the delivery address, so the delivery person can find you on Maps.")} />
            </div>
            <Field label={account.account_type === "home" ? tr("Who lives here?") : tr("Type of place")} htmlFor="ht">
              <Select id="ht" value={f.household} onChange={set("household")}>
                <option value="">{tr("Select…")}</option>
                {HOUSEHOLD_TYPES.map((h) => <option key={h.value} value={h.value}>{tr(h.label)}</option>)}
              </Select>
            </Field>
            <Field label={account.account_type === "home" ? tr("Number of members") : tr("People using water here")} htmlFor="mc">
              <Input id="mc" type="number" inputMode="numeric" autoComplete="off" min={1} max={500} value={f.members}
                onChange={(e) => { const m = e.target.value; setF({ ...f, members: m, daily: m && Number(m) > 0 ? String(suggestedDailyCans(Number(m))) : f.daily }); }} />
            </Field>
            <Field label={tr("Full cans you have now")} htmlFor="o" hint={tr("Leave blank if unsure")}><Input id="o" type="number" min={0} max={1000} value={f.opening} onChange={set("opening")} /></Field>
            <Field label={tr("Cans used per day")} htmlFor="d" hint={suggestion ? `About ${suggestion} for ${f.members} people` : undefined}><Input id="d" type="number" min={0} max={1000} value={f.daily} onChange={set("daily")} /></Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{tr("Choose your water supplier")}</CardTitle></CardHeader>
          <CardContent>
            <div className="mb-4 inline-flex w-full rounded-lg bg-muted p-1" role="tablist">
              {([["search", Search, "Search suppliers"], ["code", KeyRound, "Code / QR"]] as const).map(([k, Icon, label]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium", tab === k ? "bg-card shadow-sm" : "text-muted-foreground")}>
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
            {tab === "search" ? (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input aria-label={tr("Search suppliers")} className="pl-9" placeholder={tr("Area or supplier name, e.g. Anna Nagar")} value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
                {search.isLoading ? <p className="text-sm text-muted-foreground">{tr("Searching…")}</p> : !search.data?.length ? (
                  <p className="text-sm text-muted-foreground">{tr("No suppliers found. Try another area, or use the Code / QR tab.")}</p>
                ) : (
                  <ul className="max-h-72 space-y-2 overflow-y-auto" role="listbox" aria-label={tr("Suppliers")}>
                    {search.data.map((s) => (
                      <li key={s.supplier_id}>
                        <button type="button" role="option" aria-selected={picked?.supplier_id === s.supplier_id} onClick={() => setPicked(s)}
                          className={cn("flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left", picked?.supplier_id === s.supplier_id ? "border-primary bg-secondary" : "border-border hover:border-primary/40")}>
                          {s.logo_url ? <img src={s.logo_url} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <Store className="h-10 w-10 rounded-lg bg-secondary p-2 text-primary" />}
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold">{s.business_name}{s.verified && <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-sky-100 px-1.5 py-0.5 align-middle text-[10px] font-bold text-sky-700"><BadgeCheck className="h-3 w-3" />{" "}{tr("Verified")}</span>}</p>
                            <p className="truncate text-xs text-muted-foreground">{s.delivery_area ?? s.address}</p>
                          </div>
                          {picked?.supplier_id === s.supplier_id && <CheckCircle2 className="h-5 w-5 text-primary" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">{tr("The supplier must accept your request before deliveries start.")}</p>
              </div>
            ) : (
              <div className="space-y-3">
                <QrScanButton onResult={onScan} label={tr("Scan supplier QR code")} />
                {token ? (
                  <p className="text-sm text-muted-foreground">{tr("Using invitation link.")}{" "}<button type="button" className="text-primary underline" onClick={() => setToken("")}>{tr("Use a code instead")}</button></p>
                ) : (
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setLookupCode(code.trim().toUpperCase()); }}>
                    <Input aria-label={tr("Supplier code")} placeholder={tr("SUPPLIER CODE")} className="uppercase tracking-widest" maxLength={10} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
                    <Button type="submit" variant="secondary">{tr("Find")}</Button>
                  </form>
                )}
                {lookup.isSuccess && !codeSupplier && <p className="text-sm font-medium text-destructive">{tr("No active supplier found for that code.")}</p>}
                {codeSupplier && (
                  <div className="flex items-center gap-3 rounded-xl bg-secondary p-3">
                    <Store className="h-10 w-10 rounded-lg bg-white p-2 text-primary" />
                    <div className="min-w-0"><p className="font-semibold">{codeSupplier.business_name}</p><p className="truncate text-xs text-muted-foreground">{codeSupplier.delivery_area ?? codeSupplier.address}</p></div>
                    <CheckCircle2 className="ml-auto h-5 w-5 text-stock-ok" />
                  </div>
                )}
                <p className="text-xs text-muted-foreground">{tr("With the supplier's code or QR you are connected immediately.")}</p>
              </div>
            )}
          </CardContent>
        </Card>
        <Button size="lg" className="w-full" loading={submitting} onClick={submit}
          disabled={tab === "search" ? !picked : !codeSupplier}>
          {tab === "search" ? (picked ? `Send request to ${picked.business_name}` : tr("Choose a supplier")) : codeSupplier ? `Connect to ${codeSupplier.business_name}` : tr("Enter supplier code")}
        </Button>
        {adding && <Button variant="ghost" className="w-full" onClick={() => navigate(-1)}>{tr("Cancel")}</Button>}
      </div>
    </Shell>
  );
}
