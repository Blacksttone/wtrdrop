import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, Navigation, Phone, Printer, Route as RouteIcon, ScanLine, Truck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { RecordDeliveryDialog } from "./dialogs";
import { useQrScanned } from "./CustomerSearch";
import * as React from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useAuth, useCanManage, useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { DutyToggle } from "@/lib/duty";
import { errorMessage } from "@/lib/errors";
import { formatDate, todayISO } from "@/lib/format";
import { getCurrentLocation, type GeoPoint } from "@/lib/location";
import { openExternal } from "@/lib/native";
import { googleMapsRouteUrls, nearestNeighbourRoute, routeDistanceKm } from "@/lib/route";
import { rpc, supabase } from "@/lib/supabase";
import { firstWord, useTeam } from "@/lib/team";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";
import type { Order } from "@/types/db";

interface LoadRow { user_id: string | null; orders: number; full_cans: number; empty_cans_expected: number }

const OPEN = ["pending", "accepted", "preparing", "out_for_delivery"];

function useTodaysOrders() {
  const supplier = useSupplier();
  return useQuery({
    queryKey: ["orders", "route", supplier.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("orders").select("*, customers(customer_name, address, phone, latitude, longitude)")
        .eq("supplier_id", supplier.id).in("status", OPEN).order("created_at").limit(300);
      if (error) throw error;
      const today = todayISO();
      return (data as Order[]).filter((o) => (o.scheduled_date ?? o.requested_delivery_date ?? today) <= today);
    },
    refetchInterval: 30_000,
  });
}

/** Load sheet: what goes on the vehicle this morning, per person. */
function LoadSheet() {
  const team = useTeam();
  const { profile } = useAuth();
  const canManage = useCanManage();
  const sheet = useQuery({ queryKey: ["load-sheet"], queryFn: () => rpc<LoadRow[]>("supplier_load_sheet"), refetchInterval: 60_000 });
  if (sheet.isLoading) return <LoadingState rows={2} />;
  const rows = (sheet.data ?? []).filter((r) => canManage || r.user_id === profile?.id);
  const total = rows.reduce((a, r) => ({ orders: a.orders + r.orders, full: a.full + r.full_cans, empty: a.empty + r.empty_cans_expected }), { orders: 0, full: 0, empty: 0 });
  const nameOf = (id: string | null) => (id === profile?.id ? "Me" : team.data?.find((m) => m.user_id === id)?.name ?? "Not assigned");
  return (
    <Card className="print:shadow-none">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2"><Truck className="h-5 w-5 text-primary" /> {tr("Load sheet · {d}", { d: formatDate(todayISO(), "EEE d MMM") })}</CardTitle>
        <Button size="sm" variant="outline" className="print:hidden" onClick={() => window.print()}><Printer /> Print</Button>
      </CardHeader>
      <CardContent>
        {!rows.length ? <p className="text-sm text-muted-foreground">Nothing to load for today.</p> : (
          <Table>
            <THead><TR><TH>Who</TH><TH className="text-right">Orders</TH><TH className="text-right">Load</TH><TH className="text-right">Empties</TH></TR></THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.user_id ?? "none"}>
                  <TD className="font-medium">{nameOf(r.user_id)}</TD><TD className="text-right">{r.orders}</TD>
                  <TD className="text-right text-lg font-bold">{r.full_cans}</TD><TD className="text-right">{r.empty_cans_expected}</TD>
                </TR>
              ))}
              {rows.length > 1 && (
                <TR className="bg-muted/50 font-bold"><TD>Total</TD><TD className="text-right">{total.orders}</TD><TD className="text-right text-lg">{total.full}</TD><TD className="text-right">{total.empty}</TD></TR>
              )}
            </TBody>
          </Table>
        )}
        <p className="mt-2 text-xs text-muted-foreground">Load = full cans to put on the vehicle. Empties = empty cans you should get back (about). Counts open orders due today or earlier.</p>
      </CardContent>
    </Card>
  );
}

type RouteStop = { id: string; latitude: number; longitude: number; order: Order };

function RouteMap({ stops, start }: { stops: RouteStop[]; start: GeoPoint | null }) {
  const el = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<L.Map | null>(null);
  React.useEffect(() => {
    if (!el.current || !stops.length) return;
    if (!map.current) {
      map.current = L.map(el.current);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(map.current);
    }
    const layer = L.layerGroup().addTo(map.current);
    const pts: [number, number][] = [];
    if (start) {
      pts.push([start.latitude, start.longitude]);
      L.circleMarker([start.latitude, start.longitude], { radius: 8, color: "#0b6bcb", fillColor: "#38bdf8", fillOpacity: 1 }).bindTooltip("You").addTo(layer);
    }
    stops.forEach((s, i) => {
      pts.push([s.latitude, s.longitude]);
      L.marker([s.latitude, s.longitude], {
        icon: L.divIcon({ className: "", iconSize: [28, 28], iconAnchor: [14, 14],
          html: `<div style="width:28px;height:28px;border-radius:50%;background:#0b6bcb;color:white;border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.3);font:800 13px/24px Inter,system-ui,sans-serif;text-align:center">${i + 1}</div>` }),
      }).bindTooltip(`${i + 1}. ${s.order.customers?.customer_name ?? ""} · ${s.order.quantity} cans`).addTo(layer);
    });
    L.polyline(pts, { color: "#0b6bcb", weight: 3, opacity: 0.6, dashArray: "6 6" }).addTo(layer);
    map.current.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 16 });
    return () => { layer.remove(); };
  }, [stops, start]);
  React.useEffect(() => () => { map.current?.remove(); map.current = null; }, []);
  return <Card className="relative isolate z-0 overflow-hidden"><div ref={el} className="relative z-0 h-[45vh] min-h-[280px] w-full" aria-label="Route map" /></Card>;
}

/** Today's deliveries in the shortest-looking order, with Google Maps navigation and the load sheet. */
export default function RoutePlan() {
  const { profile, supplierRole } = useAuth();
  const team = useTeam();
  const orders = useTodaysOrders();
  const [who, setWho] = React.useState<string>(supplierRole === "delivery" ? "me" : "all");
  const [start, setStart] = React.useState<GeoPoint | null>(null);
  const [locating, setLocating] = React.useState(false);
  const mineOnly = who === "me";
  const list = React.useMemo(() => (orders.data ?? []).filter((o) => (mineOnly ? o.assigned_to === profile?.id : who === "all" || o.assigned_to === who)), [orders.data, mineOnly, who, profile?.id]);
  const located: RouteStop[] = list.filter((o) => o.customers?.latitude != null && o.customers?.longitude != null)
    .map((o) => ({ id: o.id, latitude: o.customers!.latitude!, longitude: o.customers!.longitude!, order: o }));
  const missing = list.filter((o) => o.customers?.latitude == null);
  const stops = React.useMemo(() => nearestNeighbourRoute(located, start), [located.map((s) => s.id).join(), start]); // eslint-disable-line react-hooks/exhaustive-deps
  const km = routeDistanceKm(stops, start);
  const legs = googleMapsRouteUrls(stops);
  const qr = useQrScanned();
  const navigate = useNavigate();
  const [delivering, setDelivering] = React.useState<Order | null>(null);
  const deliver = (o: Order) => (qr.data?.has(o.customer_id) ? navigate(`/supplier/scan/${o.customer_id}`) : setDelivering(o));

  const locate = async () => {
    setLocating(true);
    try { setStart(await getCurrentLocation()); } catch (e) { toast.error(errorMessage(e)); } finally { setLocating(false); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Today's route" description="Your deliveries in a sensible order, with one-tap navigation." />
      <div className="print:hidden"><DutyToggle /></div>
      <LoadSheet />
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <div className="inline-flex rounded-lg bg-muted p-1" role="tablist" aria-label="Whose route">
          {[["me", "Mine"], ["all", "Everyone"]].map(([v, label]) => (
            <button key={v} role="tab" aria-selected={who === v} onClick={() => setWho(v)}
              className={cn("rounded-md px-4 py-1.5 text-sm font-medium", who === v ? "bg-card shadow-sm" : "text-muted-foreground")}>{label}</button>
          ))}
        </div>
        {supplierRole !== "delivery" && team.data && team.data.length > 1 && (
          <select aria-label="Team member" className="h-9 rounded-lg border bg-card px-2 text-sm" value={who === "me" || who === "all" ? "" : who} onChange={(e) => e.target.value && setWho(e.target.value)}>
            <option value="">Someone else…</option>
            {team.data.filter((m) => m.user_id !== profile?.id).map((m) => <option key={m.user_id} value={m.user_id}>{firstWord(m.name)}</option>)}
          </select>
        )}
        <Button variant="outline" size="sm" loading={locating} onClick={locate}><Crosshair /> {start ? "Update my location" : "Start from my location"}</Button>
      </div>
      {orders.isLoading ? <LoadingState rows={3} /> : orders.error ? <ErrorState error={orders.error} onRetry={orders.refetch} /> : !list.length ? (
        <EmptyState icon={RouteIcon} title="No deliveries for today" description="Open orders due today show up here." />
      ) : (
        <>
          {stops.length > 0 && <RouteMap stops={stops} start={start} />}
          {stops.length > 0 && (
            <Card className="print:hidden"><CardContent className="space-y-2 p-4">
              <p className="text-sm">{tr(stops.length === 1 ? "{n} stop · about {km} km" : "{n} stops · about {km} km", { n: stops.length, km })} {start ? tr("from where you are") : tr("(tap “Start from my location” for a better order)")}</p>
              <div className="flex flex-wrap gap-2">
                {legs.map((u, i) => (
                  <Button key={u} onClick={() => openExternal(u)}><Navigation /> {legs.length === 1 ? "Start navigation" : `Navigate stops ${i * 10 + 1}–${Math.min((i + 1) * 10, stops.length)}`}</Button>
                ))}
              </div>
            </CardContent></Card>
          )}
          <ol className="space-y-2">
            {stops.map((s, i) => (
              <li key={s.id}>
                <Card><CardContent className="flex items-center gap-3 p-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <Link to={`/supplier/customers/${s.order.customer_id}`} className="font-semibold hover:underline">{s.order.customers?.customer_name}</Link>
                    <p className="truncate text-xs text-muted-foreground">{s.order.customers?.address}</p>
                  </div>
                  <span className="text-lg font-extrabold">{s.order.quantity}<span className="text-xs font-medium text-muted-foreground"> cans</span></span>
                </CardContent>
                <div className="flex gap-2 border-t px-3 py-2 print:hidden">
                  <Button size="sm" className="flex-1" data-testid="route-deliver" onClick={() => deliver(s.order)}>{qr.data?.has(s.order.customer_id) ? <ScanLine /> : <Truck />} Deliver</Button>
                  {s.order.customers?.phone && <Button size="sm" variant="outline" aria-label="Call" onClick={() => openExternal(`tel:${s.order.customers!.phone}`)}><Phone /></Button>}
                  <Button size="sm" variant="outline" aria-label="Directions" onClick={() => openExternal(`https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`)}><Navigation /></Button>
                </div></Card>
              </li>
            ))}
          </ol>
          {delivering && <RecordDeliveryDialog order={{ id: delivering.id, customer_id: delivering.customer_id, quantity: delivering.quantity, status: delivering.status }} onClose={() => setDelivering(null)} />}
          {missing.length > 0 && (
            <Card><CardContent className="p-4 text-sm">
              <p className="font-semibold">{tr(missing.length === 1 ? "{n} order without a saved location" : "{n} orders without a saved location", { n: missing.length })}</p>
              <ul className="mt-2 space-y-2">
                {missing.map((o) => (
                  <li key={o.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1"><Link className="text-primary underline" to={`/supplier/customers/${o.customer_id}`}>{o.customers?.customer_name}</Link> · {o.quantity} cans · {o.customers?.address}</span>
                    {o.customers?.phone && <Button size="sm" variant="outline" aria-label="Call" className="print:hidden" onClick={() => openExternal(`tel:${o.customers!.phone}`)}><Phone /></Button>}
                    <Button size="sm" className="print:hidden" data-testid="route-deliver" onClick={() => deliver(o)}>{qr.data?.has(o.customer_id) ? <ScanLine /> : <Truck />} Deliver</Button>
                  </li>
                ))}
              </ul>
            </CardContent></Card>
          )}
        </>
      )}
    </div>
  );
}
