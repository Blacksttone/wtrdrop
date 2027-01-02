import { QRCodeSVG } from "qrcode.react";
import { PageTour } from "@/components/tour/PageTour";
import { TOURS } from "@/components/tour/tours";
import { useQuery } from "@tanstack/react-query";
import { Building2, Check, Copy, Home, Inbox, Navigation, Phone, QrCode, Search, Store, UserPlus, Users, X } from "lucide-react";
import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { markInviteShared } from "@/components/water/SupplierChecklist";
import { toast } from "sonner";
import { useCanManage, useSupplier } from "@/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { LocationPicker } from "@/components/water/LocationControls";
import { errorMessage } from "@/lib/errors";
import { directionsUrl, formatAccuracy, type GeoPoint } from "@/lib/location";
import { customerNo, formatDate, formatMoney } from "@/lib/format";
import { householdLabel } from "@/lib/household";
import { useAction } from "@/lib/hooks";
import { openExternal, siteUrl } from "@/lib/native";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import type { AccountType, ConnectionRequest, SupplierInvite } from "@/types/db";
import { useCustomerList } from "./dialogs";
import { useSupplierSettings } from "@/lib/queries";
import { tr } from "@/i18n";
import { Avatar } from "@/components/ui/avatar";
import { ScanCustomer } from "./Profile";
import { QrStickerOrders, useQrStickerOrders } from "./QrStickerOrders";

export function InviteDialog({ onClose }: { onClose: () => void }) {
  const supplier = useSupplier();
  const [invite, setInvite] = React.useState<SupplierInvite | null>(null);
  const create = useAction(() => rpc<SupplierInvite>("create_supplier_invite", { p_label: "Shared link", p_expires_in_days: 30 }), { onSuccess: setInvite });
  const codeUrl = `${siteUrl()}/join?code=${supplier.business_code}`;
  const url = invite ? `${siteUrl()}/join/${invite.token}` : codeUrl;
  const copy = async (s: string) => { await navigator.clipboard.writeText(s); toast.success("Copied"); };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Invite customers" description="Customers can only connect with your code, invite link or QR code.">
        <div className="flex flex-col items-center gap-4">
          <div className="rounded-2xl border bg-white p-4"><QRCodeSVG value={url} size={180} fgColor="#0b5cad" /></div>
          <div className="w-full rounded-xl bg-secondary p-3 text-center">
            <p className="text-xs text-muted-foreground">Supplier code</p>
            <p className="text-2xl font-extrabold tracking-[0.3em] text-primary">{supplier.business_code}</p>
          </div>
          <div className="flex w-full gap-2">
            <Input readOnly value={url} aria-label="Invite link" />
            <Button variant="outline" size="icon" onClick={() => copy(url)} aria-label="Copy link"><Copy /></Button>
          </div>
          {!invite && <Button variant="outline" className="w-full" loading={create.isPending} onClick={() => create.mutate(undefined)}>Create a private 30-day invite link</Button>}
          {invite && <p className="text-xs text-muted-foreground">Private link expires {formatDate(invite.expires_at)}.</p>}
          <Button className="w-full" onClick={() => openExternal(`https://wa.me/?text=${encodeURIComponent(`Order water from ${supplier.business_name} on Waterdrop: ${url}`)}`)}>
            Share on WhatsApp
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AddCustomerDialog({ onClose }: { onClose: () => void }) {
  const [f, setF] = React.useState({ name: "", phone: "", address: "", instructions: "", price: "", daily: "2", weekly: "", opening: "", balance: "0" });
  const [loc, setLoc] = React.useState<GeoPoint | null>(null);
  const save = useAction(async () => {
    const c = await rpc<{ id: string }>("supplier_add_customer", {
      p_customer_name: f.name, p_phone: f.phone || null, p_address: f.address, p_delivery_instructions: f.instructions || null,
      p_can_price: f.price === "" ? null : Number(f.price), p_daily_consumption: Number(f.daily) || 0,
      p_opening_stock: f.opening === "" ? null : Number(f.opening), p_opening_balance: Number(f.balance) || 0,
    });
    if (Number(f.weekly) > 0) {
      try {
        await rpc("set_weekly_required_cans", { p_customer_id: c.id, p_cans: Number(f.weekly) });
      } catch (e) {
        toast.warning(`Customer added, but weekly cans were not saved: ${errorMessage(e)}`);
      }
    }
    if (loc) {
      try {
        await rpc("set_customer_location", { p_customer_id: c.id, p_latitude: loc.latitude, p_longitude: loc.longitude,
          p_accuracy_m: loc.accuracy == null ? null : Math.round(loc.accuracy) });
      } catch (e) {
        toast.warning(`Customer added, but the location was not saved: ${errorMessage(e)}`);
      }
    }
    return c;
  }, { success: "Customer added", invalidate: [["supplier-customers"]], onSuccess: onClose });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Add customer without app" description="For customers who don't use Waterdrop. You'll confirm their deliveries on their behalf.">
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
          <Field label="Name" htmlFor="n"><Input id="n" required minLength={2} value={f.name} onChange={set("name")} /></Field>
          <Field label="Mobile" htmlFor="p"><Input id="p" type="tel" pattern="\+?[0-9 ]{7,16}" value={f.phone} onChange={set("phone")} /></Field>
          <Field label="Address" htmlFor="a" className="sm:col-span-2"><Textarea id="a" required minLength={3} value={f.address} onChange={set("address")} /></Field>
          <Field label="Delivery instructions" htmlFor="i" className="sm:col-span-2"><Input id="i" value={f.instructions} onChange={set("instructions")} /></Field>
          <div className="sm:col-span-2">
            <LocationPicker value={loc} onChange={setLoc} label="Save current location" hint="Tap while you are at the customer's door." />
          </div>
          <Field label="Custom price/can (₹)" htmlFor="pr" hint="Blank = your default"><Input id="pr" type="number" min={0} step="0.5" value={f.price} onChange={set("price")} /></Field>
          <Field label="Cans per day" htmlFor="d"><Input id="d" type="number" min={0} value={f.daily} onChange={set("daily")} /></Field>
          <Field label="Weekly required cans" htmlFor="w" hint="How many cans they need in a week"><Input id="w" type="number" inputMode="numeric" min={0} max={1000} value={f.weekly} onChange={set("weekly")} /></Field>
          <Field label="Current cans (opening stock)" htmlFor="o"><Input id="o" type="number" min={0} value={f.opening} onChange={set("opening")} /></Field>
          <Field label="Opening balance (₹)" htmlFor="b" hint="Amount already owed"><Input id="b" type="number" step="0.01" value={f.balance} onChange={set("balance")} /></Field>
          <Button type="submit" className="sm:col-span-2" loading={save.isPending}>Add customer</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const TYPE_ICON: Record<AccountType, typeof Home> = { home: Home, store: Store, company: Building2 };
const TYPE_LABEL: Record<AccountType, string> = { home: "Home", store: "Store", company: "Company" };

export function useConnectionRequests() {
  const supplier = useSupplier();
  return useQuery({
    queryKey: ["connection-requests", supplier.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("supplier_connection_requests").select("*, customer_accounts(name, account_type)")
        .eq("supplier_id", supplier.id).eq("status", "pending").order("created_at");
      if (error) throw error;
      return data as ConnectionRequest[];
    },
    refetchInterval: 60_000,
  });
}

function RequestCard({ r, canManage }: { r: ConnectionRequest; canManage: boolean }) {
  const [rejecting, setRejecting] = React.useState(false);
  const [pricing, setPricing] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const settings = useSupplierSettings(r.supplier_id);
  const [price, setPrice] = React.useState("");
  const priceOk = price.trim() !== "" && Number(price) >= 0 && Number(price) <= 100000;
  const decide = useAction((approve: boolean) => rpc("decide_connection_request", {
    p_request_id: r.id, p_approve: approve, p_reason: approve ? null : reason || null, p_can_price: approve ? Number(price) : null,
  }), {
    success: "Done", invalidate: [["connection-requests"], ["supplier-customers"]],
  });
  const type = r.customer_accounts?.account_type ?? "home";
  const Icon = TYPE_ICON[type];
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <Icon className="h-10 w-10 shrink-0 rounded-xl bg-secondary p-2 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{r.customer_accounts?.name ?? r.contact_name}{r.branch_name ? ` · ${r.branch_name}` : ""}</p>
            <p className="text-xs text-muted-foreground">{TYPE_LABEL[type]} · {r.contact_name}{r.phone ? ` · ${r.phone}` : ""}</p>
            <p className="text-sm">{r.address}</p>
            {r.delivery_instructions && <p className="text-xs text-muted-foreground">Note: {r.delivery_instructions}</p>}
            {r.latitude != null && r.longitude != null && (
              <button type="button" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary underline"
                onClick={() => openExternal(directionsUrl(r.latitude!, r.longitude!))}>
                <Navigation className="h-3 w-3" /> See location on map {formatAccuracy(r.location_accuracy_m)}
              </button>
            )}
            <p className="text-xs text-muted-foreground">
              {r.household_type ? `${householdLabel(r.household_type)} · ` : ""}{r.members_count ? `${r.members_count} people · ` : ""}
              about {r.daily_consumption} can{r.daily_consumption === 1 ? "" : "s"}/day · requested {formatDate(r.created_at)}
            </p>
          </div>
        </div>
        {canManage ? (pricing ? (
          <div className="space-y-2 rounded-xl border-2 border-primary/30 bg-primary/5 p-3">
            <Field label={tr("Price per can for this customer (₹)")} htmlFor={`price-${r.id}`}
              hint={settings.data ? tr("Your usual price is ₹{p}. Change it for this customer if needed.", { p: settings.data.default_can_price }) : undefined}>
              <Input id={`price-${r.id}`} type="number" inputMode="decimal" min={0} step="0.5" autoFocus value={price} onChange={(e) => setPrice(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" onClick={() => setPricing(false)}>{tr("Back")}</Button>
              <Button variant="success" disabled={!priceOk} loading={decide.isPending} onClick={() => decide.mutate(true)}><Check /> {tr("Approve")}</Button>
            </div>
          </div>
        ) : rejecting ? (
          <div className="flex gap-2">
            <Input aria-label="Reason" placeholder="Reason, e.g. outside our delivery area" value={reason} onChange={(e) => setReason(e.target.value)} />
            <Button variant="destructive" disabled={reason.trim().length < 3} loading={decide.isPending} onClick={() => decide.mutate(false)}>Decline</Button>
            <Button variant="ghost" onClick={() => setRejecting(false)}>Back</Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setRejecting(true)}><X /> Decline</Button>
            <Button variant="success" onClick={() => { setPrice(price || String(settings.data?.default_can_price ?? "")); setPricing(true); }}><Check /> Accept</Button>
          </div>
        )) : <p className="text-xs text-muted-foreground">An owner or manager can accept this request.</p>}
      </CardContent>
    </Card>
  );
}

export default function Customers() {
  const navigate = useNavigate();
  const { data, isLoading, error, refetch } = useCustomerList();
  const canManage = useCanManage();
  const [q, setQ] = React.useState("");
  const [dialog, setDialog] = React.useState<"invite" | "add" | null>(null);
  const [params, setParams] = useSearchParams();
  // Opened from the "Get started" card: /supplier/customers?add=1 or ?invite=1
  React.useEffect(() => {
    const want = params.get("add") === "1" ? "add" : params.get("invite") === "1" ? "invite" : null;
    if (!want) return;
    if (want === "invite") markInviteShared();
    setDialog(want);
    setParams((p) => { p.delete("add"); p.delete("invite"); return p; }, { replace: true });
  }, [params, setParams]);
  const tab = params.get("tab") === "requests" ? "requests" : params.get("tab") === "qr" || params.get("qr") === "1" ? "qr" : "list";
  const requests = useConnectionRequests();
  const pending = requests.data?.length ?? 0;
  const qrOrders = useQrStickerOrders();
  const qrOpen = (qrOrders.data ?? []).filter((o) => o.kind === "customer" && o.status === "shipped").length; // stickers to paste
  const [show, setShow] = React.useState<"all" | "unpaid">(() => (params.get("show") === "unpaid" ? "unpaid" : "all"));
  const unpaid = (c: { balance: number | null; payment_hold: boolean }) => Number(c.balance) > 0 || c.payment_hold;
  const unpaidCount = (data ?? []).filter(unpaid).length;
  const filtered = (data ?? []).filter((c) => (show === "all" || unpaid(c)) && `${c.customer_name} ${c.account_name ?? ""} ${c.branch_name ?? ""} ${c.phone ?? ""} ${c.address} #${c.customer_no ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <PageHeader title="Customers" description={`${data?.length ?? 0} customers`}
        actions={<><ScanCustomer label="Scan QR" size="sm" variant="outline" onOpen={(id) => navigate(`/supplier/scan/${id}`, { state: { scannedId: id } })} />{canManage && <Button size="sm" variant="outline" onClick={() => setDialog("add")} aria-label="Add offline customer"><UserPlus /> Add</Button>}<Button size="sm" data-tour="add-customer" onClick={() => setDialog("invite")}><QrCode /> Invite</Button></>} />
      <PageTour id="supplier-customers" steps={TOURS["supplier-customers"]} />
      <div className="mb-4 inline-flex rounded-lg bg-muted p-1" role="tablist">
        {([["list", "Customers"], ["requests", "Requests"], ["qr", "QR stickers"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`tab-${k}`} onClick={() => setParams(k === "list" ? {} : { tab: k })}
            className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium", tab === k ? "bg-card shadow-sm" : "text-muted-foreground")}>
            {label}{k === "requests" && pending > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-white">{pending}</span>}
            {k === "qr" && qrOpen > 0 && <span className="rounded-full bg-amber-500 px-1.5 text-xs text-white">{qrOpen}</span>}
          </button>
        ))}
      </div>
      {tab === "qr" ? <QrStickerOrders /> : tab === "requests" ? (
        requests.isLoading ? <LoadingState /> : requests.error ? <ErrorState error={requests.error} onRetry={requests.refetch} /> : !pending ? (
          <EmptyState icon={Inbox} title="No new requests" description="Customers who find you in the Waterdrop search appear here for you to accept." />
        ) : <div className="grid gap-3 md:grid-cols-2">{requests.data!.map((r) => <RequestCard key={r.id} r={r} canManage={canManage} />)}</div>
      ) : <>
      <div className="mb-3 flex gap-2" role="radiogroup" aria-label="Show">
        {([["all", `All ${data?.length ?? 0}`], ["unpaid", `Unpaid ${unpaidCount}`]] as const).map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={show === k} data-testid={`show-${k}`} onClick={() => setShow(k)}
            className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", show === k ? (k === "unpaid" ? "border-red-300 bg-red-50 text-red-700" : "border-primary bg-primary/10 text-primary") : "bg-card text-muted-foreground")}>
            {label}
          </button>
        ))}
      </div>
      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input data-tour="customer-search" aria-label="Search customers" placeholder="Search name, phone, address" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {isLoading ? <LoadingState /> : error ? <ErrorState error={error} onRetry={refetch} /> : !data?.length ? (
        <EmptyState icon={Users} title="No customers yet" description="Share your supplier code or QR code so customers can connect." action={<Button onClick={() => setDialog("invite")}>Invite customers</Button>} />
      ) : (
        <Card className="divide-y overflow-hidden">
          {filtered.map((c) => {
            const name = c.account_name && c.account_type !== "home" ? c.account_name : c.customer_name;
            const due = c.balance != null && Number(c.balance) > 0;
            return (
              <div key={c.id} className={cn("flex min-w-0 items-center gap-2 pr-2 hover:bg-muted/50", c.blocked && "opacity-60")}>
              <Link to={`/supplier/customers/${c.id}`} className="flex min-w-0 flex-1 items-center gap-3 p-3 pr-1">
                <Avatar name={name} src={c.avatar_url} className="h-9 w-9 text-xs" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {c.customer_no ? <span className="mr-1 text-xs font-normal tabular-nums text-muted-foreground" data-testid="customer-no">{customerNo(c.customer_no)}</span> : null}{name}
                    {c.branch_name ? <span className="font-normal text-muted-foreground"> · {c.branch_name}</span> : null}
                  </p>
                  {c.phone && <p className="truncate text-xs font-medium tabular-nums" data-testid="customer-phone">{c.phone}</p>}
                  <p className="truncate text-xs text-muted-foreground">{c.address || "No address"}</p>
                  {(!c.has_app || c.status === "inactive" || c.blocked || c.payment_hold) && (
                    <p className="mt-0.5 flex flex-wrap gap-1">
                      {!c.has_app && <Badge variant="muted">offline</Badge>}
                      {c.status === "inactive" && <Badge variant="muted">inactive</Badge>}
                      {c.blocked && <Badge variant="danger">blocked</Badge>}
                      {c.payment_hold && <Badge variant="danger">bill unpaid · paused</Badge>}
                    </p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className={cn("text-sm font-bold tabular-nums", !c.stock_confirmed ? "text-muted-foreground" : c.level === "critical" ? "text-stock-critical" : c.level === "low" ? "text-stock-low" : "text-foreground")}>
                    {c.stock_confirmed ? c.current_stock : "?"} <span className="text-xs font-normal text-muted-foreground">cans</span>
                  </p>
                  {canManage && due && <p className="text-xs font-semibold text-amber-700">{formatMoney(c.balance)}</p>}
                  {!(canManage && due) && c.stock_confirmed && c.predicted_empty_date && <p className="text-xs text-muted-foreground">{formatDate(c.predicted_empty_date, "d MMM")}</p>}
                </div>
              </Link>
              {c.phone && (
                <Button type="button" size="icon" variant="outline" className="h-9 w-9 shrink-0 rounded-full" aria-label={`Call ${name}`}
                  onClick={() => openExternal(`tel:${c.phone!.replace(/[^\d+]/g, "")}`)}><Phone className="h-4 w-4" /></Button>
              )}
              </div>
            );
          })}
        </Card>
      )}
      </>}
      {dialog === "invite" && <InviteDialog onClose={() => setDialog(null)} />}
      {dialog === "add" && <AddCustomerDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
