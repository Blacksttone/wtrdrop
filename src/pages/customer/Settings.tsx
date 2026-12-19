import { useQueryClient } from "@tanstack/react-query";
import { PageTour } from "@/components/tour/PageTour";
import { TOURS } from "@/components/tour/tours";
import { FileBadge, IndianRupee, UserRound, BookOpen, RotateCcw, ScrollText, Bell, Building2, CalendarRange, Droplets, Home as HomeIcon, LogOut, MapPin, MessageSquareWarning, Plus, QrCode, ShieldAlert, Store, Trash2, Truck, Users } from "lucide-react";
import * as React from "react";
import { ACCOUNT_TYPES, useAuth, useCustomer } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EditProfileDialog, ProfilePhoto } from "@/components/layout/ProfilePhoto";
import { LanguageRow } from "@/components/layout/LanguagePicker";
import { LookRow } from "@/components/brand/LookPicker";
import { SupplierCard, useSupplierContact } from "@/components/water/SupplierContact";
import { resetTours } from "@/components/tour/PageTour";
import { toast } from "sonner";
import { SettingsButton, SettingsGroup, SettingsLink, SettingsSheet, SheetForm } from "@/components/ui/settings-list";
import { LocationCard } from "@/components/water/LocationControls";
import { GstinCard, MinimumCansCard, WeeklyCansCard } from "@/components/water/WeeklyCans";
import { MyQrCard } from "@/components/water/MyQrCard";
import { DeleteAccountCard } from "@/components/layout/DeleteAccount";
import { customerQrUrl } from "@/lib/qr";
import { siteUrl } from "@/lib/native";
import { AppVersionCard } from "@/components/layout/AppVersionCard";
import { Field, Input, Select, Switch } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/states";
import { useAction } from "@/lib/hooks";
import { HOUSEHOLD_TYPES, suggestedDailyCans } from "@/lib/household";
import { useCustomerSummary } from "@/lib/queries";
import { rpc, supabase } from "@/lib/supabase";
import type { AccountType, Customer } from "@/types/db";
import { pl, tr } from "@/i18n";

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Asia/Colombo", "Europe/London", "America/New_York"];

const fromCustomer = (c: Customer) => ({
  daily: String(c.daily_consumption), auto: c.auto_consumption_enabled, time: c.auto_consumption_time.slice(0, 5),
  tz: c.timezone, low: String(c.low_stock_threshold), critical: String(c.critical_threshold),
  safety: String(c.safety_stock), address: c.address, phone: c.phone ?? "", instructions: c.delivery_instructions ?? "",
  household: c.household_type ?? "", members: c.members_count == null ? "" : String(c.members_count),
  branch: c.branch_name ?? "",
});

export default function CustomerSettings() {
  const customer = useCustomer();
  const { profile, refresh, signOut, activeAccount, accountRole, canSeeMoney, customers } = useAuth();
  const canAdmin = canSeeMoney;
  const [acc, setAcc] = React.useState({ name: activeAccount?.name ?? "", type: (activeAccount?.account_type ?? "home") as AccountType });
  const saveAccount = useAction(() => rpc("update_customer_account", { p_account_id: activeAccount!.id, p_name: acc.name, p_type: acc.type }), {
    success: tr("Account saved"), onSuccess: () => refresh(),
  });
  const qc = useQueryClient();
  const summary = useCustomerSummary(customer.id);
  const [f, setF] = React.useState(() => fromCustomer(customer));
  const reset = () => setF(fromCustomer(customer));
  const savedPrefs = { email: true, whatsapp: true, noncritical: true, ...(profile?.notification_preferences ?? {}) };
  const [prefs, setPrefs] = React.useState(savedPrefs);
  const [opening, setOpening] = React.useState("");
  const [editingMe, setEditingMe] = React.useState(false);

  const save = useAction(
    async () => {
      if (Number(f.critical) > Number(f.low)) throw new Error(tr("Critical level must be at or below the low level"));
      if (f.members !== "" && !(Number(f.members) >= 1)) throw new Error(tr("Members must be 1 or more"));
      return rpc("update_my_customer_settings", {
        p_customer_id: customer.id, p_daily_consumption: Number(f.daily), p_auto_consumption_enabled: f.auto, p_auto_consumption_time: f.time,
        p_timezone: f.tz, p_low_stock_threshold: Number(f.low), p_critical_threshold: Number(f.critical), p_safety_stock: Number(f.safety),
        p_delivery_instructions: f.instructions, p_address: f.address, p_phone: f.phone,
        p_household_type: f.household || null, p_members_count: f.members === "" ? null : Number(f.members),
        p_branch_name: f.branch || null,
      });
    },
    { success: tr("Saved"), onSuccess: () => { refresh(); qc.invalidateQueries(); } },
  );
  const savePrefs = useAction(async () => {
    const { error } = await supabase.from("profiles").update({ notification_preferences: prefs }).eq("id", profile!.id);
    if (error) throw error;
  }, { success: tr("Notification preferences saved"), onSuccess: () => refresh() });
  const setOpeningStock = useAction(() => rpc("set_opening_stock", { p_customer_id: customer.id, p_quantity: Number(opening) }), {
    success: tr("Current stock saved"), onSuccess: () => qc.invalidateQueries(),
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const suggestion = suggestedDailyCans(Number(f.members) || 0);

  const supplierName = useSupplierContact(customer.supplier_id).data?.business_name;
  const household = HOUSEHOLD_TYPES.find((h) => h.value === customer.household_type)?.label; const householdLabel = household ? tr(household) : undefined;
  const hasLocation = customer.latitude != null && customer.longitude != null;
  const onCount = (["whatsapp", "email", "noncritical"] as const).filter((k) => savedPrefs[k]).length;

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Settings")} />
      <PageTour id="customer-settings" steps={TOURS["customer-settings"]} />

      <ProfilePhoto name={profile?.full_name || customer.customer_name}
        subtitle={[activeAccount ? [activeAccount.name !== (profile?.full_name || customer.customer_name) ? activeAccount.name : null, tr(ACCOUNT_TYPES[activeAccount.account_type].label)].filter(Boolean).join(" · ") : null, customer.branch_name].filter(Boolean).join(" · ") || customer.address} />

      {summary.data && !summary.data.prediction.stock_confirmed && (
        <Card className="border-primary/40">
          <CardHeader><CardTitle>{tr("How many full cans do you have now?")}</CardTitle><CardDescription>{tr("Set this once to start tracking.")}</CardDescription></CardHeader>
          <CardContent className="flex gap-2">
            <Input aria-label={tr("Current cans")} type="number" min={0} max={1000} value={opening} onChange={(e) => setOpening(e.target.value)} className="w-32" />
            <Button disabled={opening === ""} loading={setOpeningStock.isPending} onClick={() => setOpeningStock.mutate(undefined)}>{tr("Save")}</Button>
          </CardContent>
        </Card>
      )}

      <SettingsGroup title={tr("Me")}>
        <SettingsButton icon={UserRound} label={tr("Name & mobile")} value={profile?.phone ?? tr("Add")} onClick={() => setEditingMe(true)} />
      </SettingsGroup>
      {editingMe && <EditProfileDialog onClose={() => setEditingMe(false)} />}

      <SettingsGroup title={tr("Water")}>
        <SettingsSheet icon={QrCode} label={tr("My QR sticker")} title={tr("My QR sticker")}>
          <div><MyQrCard value={customerQrUrl(siteUrl(), customer.id)} name={profile?.full_name || customer.customer_name}
            subtitle={customer.branch_name ? `${customer.customer_name} · ${customer.branch_name}` : customer.address}
            hint={tr("Stick it where your cans are kept. The delivery person scans it after refilling.")} sticker orderFor={customer.id} /></div>
        </SettingsSheet>
        <SettingsSheet icon={CalendarRange} label={tr("Cans needed per week")} value={customer.weekly_required_cans ? tr("{n} cans", { n: customer.weekly_required_cans }) : tr("Not set")}>
          <WeeklyCansCard customerId={customer.id} value={customer.weekly_required_cans} onSaved={() => refresh()} />
        </SettingsSheet>
        <SettingsSheet icon={Truck} label={tr("Auto order when cans are low")} title={tr("Auto order when cans are low")}
          value={customer.auto_order_at == null ? tr("Off") : customer.weekly_required_cans ? tr("{q} cans at {n}", { q: customer.weekly_required_cans, n: customer.auto_order_at }) : tr("At {n} {cans}", { n: customer.auto_order_at, cans: customer.auto_order_at === 1 ? tr("can") : tr("cans") })}>
          {(close) => <AutoOrderPicker customerId={customer.id} value={customer.auto_order_at ?? null} weekly={customer.weekly_required_cans} daily={customer.daily_consumption} onSaved={() => { refresh(); close(); }} />}
        </SettingsSheet>
        <SettingsSheet icon={ShieldAlert} tone="warn" label={tr("Minimum cans")} value={tr("{n} cans", { n: customer.low_stock_threshold })}>
          <MinimumCansCard customerId={customer.id} value={customer.low_stock_threshold} onSaved={() => refresh()} />
        </SettingsSheet>
        <SettingsSheet icon={Droplets} label={tr("Daily use & alerts")} onOpen={reset} value={tr("{n}/day", { n: customer.daily_consumption })}>
          {(close) => (
            <SheetForm close={close} onSave={() => save.mutateAsync(undefined)} saving={save.isPending}>
              <div className="grid grid-cols-2 gap-3">
                <Field label={tr("Cans per day")} htmlFor="daily"><Input id="daily" type="number" min={0} max={100} value={f.daily} onChange={set("daily")} /></Field>
                <Field label={tr("Extra cans to keep")} htmlFor="safety"><Input id="safety" type="number" min={0} value={f.safety} onChange={set("safety")} /></Field>
                <Field label={tr("Yellow alert at")} htmlFor="low"><Input id="low" type="number" min={0} value={f.low} onChange={set("low")} /></Field>
                <Field label={tr("Red alert at")} htmlFor="critical"><Input id="critical" type="number" min={0} value={f.critical} onChange={set("critical")} /></Field>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-secondary p-3">
                <div>
                  <p className="text-sm font-semibold">{tr("Record usage automatically")}</p>
                  <p className="text-xs text-muted-foreground">{tr("Adds your daily cans each day. You can correct it anytime.")}</p>
                </div>
                <Switch id="auto" label={tr("Automatic daily consumption")} checked={f.auto} onChange={(v) => setF({ ...f, auto: v })} />
              </div>
              {f.auto && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={tr("Record at")} htmlFor="time"><Input id="time" type="time" value={f.time} onChange={set("time")} /></Field>
                  <Field label={tr("Time zone")} htmlFor="tz"><Select id="tz" value={f.tz} onChange={set("tz")}>{TIMEZONES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
                </div>
              )}
            </SheetForm>
          )}
        </SettingsSheet>
      </SettingsGroup>

      <SettingsGroup title={tr("Delivery")}>
        <SettingsSheet icon={Store} label={tr("My water supplier")} value={supplierName} title={tr("My water supplier")}><SupplierCard supplierId={customer.supplier_id} flat /></SettingsSheet>
        <SettingsSheet icon={Truck} label={tr("Address")} onOpen={reset} value={customer.address}>
          {(close) => (
            <SheetForm close={close} onSave={() => save.mutateAsync(undefined)} saving={save.isPending}>
              <Field label={tr("Address")} htmlFor="addr"><Input id="addr" value={f.address} onChange={set("address")} /></Field>
              <Field label={tr("Mobile")} htmlFor="ph"><Input id="ph" type="tel" value={f.phone} onChange={set("phone")} /></Field>
              <Field label={tr("Delivery instructions")} htmlFor="ins"><Input id="ins" value={f.instructions} placeholder={tr("e.g. Ring the bell twice")} onChange={set("instructions")} /></Field>
            </SheetForm>
          )}
        </SettingsSheet>
        <SettingsSheet icon={MapPin} label={tr("Map location")} value={hasLocation ? tr("Saved") : tr("Not set")}>
          <LocationCard customer={customer} onSaved={() => refresh()} />
        </SettingsSheet>
        <SettingsSheet icon={HomeIcon} label={tr("Household")} onOpen={reset} value={[householdLabel, customer.members_count ? tr("{n} people", { n: customer.members_count }) : null].filter(Boolean).join(" · ") || tr("Not set")}>
          {(close) => (
            <SheetForm close={close} onSave={() => save.mutateAsync(undefined)} saving={save.isPending}>
              <Field label={tr("Who lives here?")} htmlFor="ht">
                <Select id="ht" value={f.household} onChange={set("household")}>
                  <option value="">{tr("Not set")}</option>
                  {HOUSEHOLD_TYPES.map((h) => <option key={h.value} value={h.value}>{tr(h.label)}</option>)}
                </Select>
              </Field>
              <Field label={tr("Number of members")} htmlFor="mc" hint={suggestion ? `Usually about ${suggestion} can${pl(suggestion)} a day` : undefined}>
                <Input id="mc" type="number" inputMode="numeric" min={1} max={500} value={f.members} onChange={set("members")} />
              </Field>
            </SheetForm>
          )}
        </SettingsSheet>
      </SettingsGroup>

      {activeAccount && (
        <SettingsGroup title={tr("Account")}>
          {canAdmin ? (
            <SettingsSheet icon={Building2} label={tr("Account name & type")} onOpen={() => setAcc({ name: activeAccount.name, type: activeAccount.account_type })} value={tr(ACCOUNT_TYPES[activeAccount.account_type].label)}>
              {(close) => (
                <SheetForm close={close} onSave={() => saveAccount.mutateAsync(undefined)} saving={saveAccount.isPending}>
                  <Field label={tr("Name")} htmlFor="accn"><Input id="accn" value={acc.name} maxLength={120} onChange={(e) => setAcc({ ...acc, name: e.target.value })} /></Field>
                  <Field label={tr("Type")} htmlFor="acct">
                    <Select id="acct" value={acc.type} onChange={(e) => setAcc({ ...acc, type: e.target.value as AccountType })}>
                      {(Object.keys(ACCOUNT_TYPES) as AccountType[]).map((t) => <option key={t} value={t}>{tr(ACCOUNT_TYPES[t].label)}</option>)}
                    </Select>
                  </Field>
                  <p className="text-xs text-muted-foreground">{tr("You are the")}{" "}{accountRole}{" "}{tr("of this account.")}</p>
                </SheetForm>
              )}
            </SettingsSheet>
          ) : (
            <SettingsSheet icon={Building2} label={tr("Account")} value={activeAccount.name}>
              <p className="text-sm text-muted-foreground">{tr("You are a member of")}{" "}{activeAccount.name}{tr(". Bills and payments are handled by the account owner or an admin.")}</p>
            </SettingsSheet>
          )}
          {activeAccount.account_type !== "home" && (
            <SettingsSheet icon={Store} label={tr("Branch name")} onOpen={reset} value={customer.branch_name || tr("Not set")}>
              {(close) => (
                <SheetForm close={close} onSave={() => save.mutateAsync(undefined)} saving={save.isPending}>
                  <Field label={tr("Branch name")} htmlFor="brn" hint={tr("Shown on orders and the combined bill")}><Input id="brn" value={f.branch} maxLength={80} placeholder={tr("e.g. Anna Nagar branch")} onChange={set("branch")} /></Field>
                </SheetForm>
              )}
            </SettingsSheet>
          )}
          {canAdmin && (() => {
            const head = customers.find((x) => x.id === (customer.bill_to_customer_id ?? customer.id)) ?? customer;
            return (
              <SettingsSheet icon={FileBadge} label={tr("GST number")} value={head.gstin || tr("Not added")} title={tr("GST number")}>
                <GstinCard customerId={head.id} value={head.gstin} onSaved={() => refresh()} />
              </SettingsSheet>
            );
          })()}
          <SettingsLink to="/app/waterdrop-fee" icon={IndianRupee} label={tr("Waterdrop fee")} />
          <SettingsLink to="/app/branches" icon={MapPin} label={tr("Branches & homes")} />
          <SettingsLink to="/app/team" icon={Users} label={tr("{team} members", { team: tr(ACCOUNT_TYPES[activeAccount.account_type].teamLabel) })} />
          {canAdmin && <SettingsLink to={`/onboarding/customer?add=1&account=${activeAccount.id}`} icon={Plus} label={tr("Add a branch / supplier")} />}
        </SettingsGroup>
      )}

      <SettingsGroup title={tr("App")}>
        <LanguageRow />
        <LookRow />
        <SettingsSheet icon={Bell} label={tr("Notifications")} onOpen={() => setPrefs(savedPrefs)} value={tr("{n} of 3 on", { n: onCount })} description={tr("Critical water alerts always show in the app.")}>
          {(close) => (
            <SheetForm close={close} onSave={() => savePrefs.mutateAsync(undefined)} saving={savePrefs.isPending}>
              {([["whatsapp", "WhatsApp updates"], ["email", "Email (bills only)"], ["noncritical", "Gentle reminders (low stock, bill due)"]] as const).map(([k, label]) => (
                <div key={k} className="flex items-center justify-between">
                  <span className="text-sm">{label}</span>
                  <Switch id={`pref-${k}`} label={label} checked={Boolean(prefs[k])} onChange={(v) => setPrefs({ ...prefs, [k]: v })} />
                </div>
              ))}
            </SheetForm>
          )}
        </SettingsSheet>
        <SettingsLink to="/app/help" icon={MessageSquareWarning} label={tr("Help & complaints")} />
        <SettingsLink to="/guide?for=customer" icon={BookOpen} label={tr("App guide & demo video")} />
        <SettingsLink to="/guidelines" icon={ScrollText} label={tr("Rules & policies")} />
        <SettingsButton icon={RotateCcw} label={tr("Show page tips again")} onClick={() => { resetTours(); toast.success(tr("Tips will show again on each page")); }} />
        <div className="[&>div]:rounded-none [&>div]:border-0 [&>div]:shadow-none"><AppVersionCard /></div>
        <SettingsButton icon={LogOut} label={tr("Sign out")} onClick={signOut} />
      </SettingsGroup>

      <SettingsGroup>
        <SettingsSheet icon={Trash2} tone="danger" label={tr("Delete account")}><DeleteAccountCard /></SettingsSheet>
      </SettingsGroup>
    </div>
  );
}

/** Off / 1 / 2 / 3 cans: when full cans drop to this, an order goes to the supplier by itself. */
function AutoOrderPicker({ customerId, value, weekly, daily, onSaved }: { customerId: string; value: number | null; weekly: number | null; daily: number; onSaved: () => void }) {
  const [v, setV] = React.useState<number | null>(value);
  // Cans ordered each time = the weekly required cans (suggested from daily use when not set yet).
  const [qty, setQty] = React.useState(String(weekly || (daily > 0 ? Math.min(1000, daily * 7) : "")));
  const n = Number(qty);
  const save = useAction(async () => {
    if (v != null && !(n >= 1 && n <= 1000)) throw new Error(tr("Enter how many cans you need in a week"));
    if (v != null && n !== weekly) await rpc("set_weekly_required_cans", { p_customer_id: customerId, p_cans: n });
    await rpc("set_auto_order_level", { p_customer_id: customerId, p_level: v });
  }, { success: tr("Saved"), onSuccess: onSaved });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{tr("When your full cans drop to this number, we order your weekly cans from your supplier automatically. You can cancel it in Orders.")}</p>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={tr("Auto order when cans are low")}>
        {([null, 1, 2, 3] as const).map((k) => (
          <button key={String(k)} type="button" role="radio" aria-checked={v === k} onClick={() => setV(k)}
            className={`rounded-xl border-2 p-3 text-center text-sm font-semibold ${v === k ? "border-primary bg-secondary" : "border-border"}`}>
            {k == null ? tr("Off") : k}
          </button>
        ))}
      </div>
      {v != null && (
        <div className="rounded-xl bg-secondary p-3">
          <label htmlFor="auto-qty" className="text-sm font-semibold">{tr("Cans to order each time (your weekly need)")}</label>
          <input id="auto-qty" type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" autoComplete="off" data-testid="auto-qty"
            value={qty} placeholder="0" onChange={(e) => setQty(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className="mt-2 h-14 w-full rounded-xl border-2 border-primary/40 bg-white text-center text-3xl font-extrabold tabular-nums outline-none focus:border-primary" />
          {!weekly && daily > 0 && <p className="mt-1 text-xs text-muted-foreground">{tr("Suggested from your daily use: {d} a day × 7 days.", { d: daily })}</p>}
          {n >= 1 && <p className="mt-1 text-sm">{tr("At {k} {cans} left, we order {n} cans.", { k: v, cans: v === 1 ? tr("can") : tr("cans"), n })}</p>}
        </div>
      )}
      <Button className="w-full" loading={save.isPending} onClick={() => save.mutate(undefined)}>{tr("Save")}</Button>
    </div>
  );
}
