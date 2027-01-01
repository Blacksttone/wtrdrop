import { Droplets, FileText, Home, MapPin, Package, Plus, Settings, Truck, Users, type LucideIcon } from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { ACCOUNT_TYPES, useAuth } from "@/auth/AuthProvider";
import { BlockedScreen } from "@/auth/guards";
import { Logo, LogoMark } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";
import { NotificationBell } from "./NotificationBell";
import { HeaderProfile } from "./HeaderProfile";
import { PageErrorBoundary } from "./PageErrorBoundary";
import { PendingConfirmPrompt } from "@/components/water/PendingConfirmPrompt";
import { tr } from "@/i18n";

const baseTabs = (money: boolean) => [
  { to: "/app", label: tr("Home"), icon: Home, end: true },
  { to: "/app/orders", label: tr("Orders"), icon: Package },
  { to: "/app/consumption", label: tr("Usage"), icon: Droplets },
  money ? { to: "/app/bills", label: tr("Bills"), icon: FileText } : { to: "/app/deliveries", label: tr("Deliveries"), icon: Truck },
  { to: "/app/settings", label: tr("Settings"), icon: Settings },
];

/** Simple, thumb-friendly shell for customers (bottom tabs on mobile). */
export function CustomerLayout() {
  const { customers, activeCustomer, activeAccount, canSeeMoney } = useAuth();
  const tabs = baseTabs(canSeeMoney);
  const { pathname } = useLocation();
  const extra = [
    { to: "/app/branches", label: tr("Branches"), icon: MapPin },
    ...(activeAccount ? [{ to: "/app/team", label: tr(ACCOUNT_TYPES[activeAccount.account_type].teamLabel), icon: Users }] : []),
  ];
  if (activeCustomer?.blocked_at && customers.length === 1) {
    return (
      <BlockedScreen
        title={tr("Account blocked by your supplier")}
        message={`Reason: ${activeCustomer.block_reason ?? "not given"}. Please contact your water supplier to unblock your account.`}
      />
    );
  }
  return (
    <div className="min-h-screen pb-28 md:pb-8">
      <header className="safe-top sticky top-0 z-30 border-b bg-card/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4">
          <Logo size="sm" />
          <nav className="ml-auto hidden items-center gap-1 md:flex" aria-label={tr("Main")}>
            {[...tabs, ...extra].map((t) => (
              <NavLink key={t.to} to={t.to} end={"end" in t ? Boolean(t.end) : false}
                className={({ isActive }) => cn("rounded-lg px-3 py-2 text-sm font-medium", isActive ? "bg-secondary text-primary" : "text-slate-600 hover:bg-secondary")}>
                {t.label}
              </NavLink>
            ))}
          </nav>
          <NotificationBell to="/app/notifications" className="ml-auto md:ml-0" />
          <HeaderProfile />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-5">
        <PageErrorBoundary><Outlet /></PageErrorBoundary>
        {activeCustomer && pathname !== "/app/deliveries" && <PendingConfirmPrompt customerId={activeCustomer.id} />}
      </main>
      {activeCustomer && pathname !== "/app/order" && pathname !== "/app" && pathname !== "/app/" && <OrderFab />}
      <BottomBar tabs={tabs} />
    </div>
  );
}

/** Round "+" button above the bottom bar on every customer screen: order water in one tap. */
function OrderFab() {
  return (
    <Link to="/app/order" aria-label={tr("Order Water")} data-testid="order-fab"
      className="fixed bottom-28 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-4 ring-white transition-transform active:scale-95 md:bottom-8 md:right-8 print:hidden">
      <Plus className="h-7 w-7" strokeWidth={2.5} />
    </Link>
  );
}

type Tab = { to: string; label: string; icon: LucideIcon; end?: boolean };

/**
 * Floating dark bar (phones): round drop button on the left = order water,
 * the other screens as tabs; the open tab sits in a raised, glowing pocket that slides between tabs.
 */
function BottomBar({ tabs }: { tabs: Tab[] }) {
  const { pathname } = useLocation();
  const order = tabs.find((t) => t.to === "/app/orders")!;
  // Home sits in the middle of the bar: Orders · Usage · Home · Bills · Settings.
  const others = tabs.filter((t) => t !== order);
  const home = others.find((t) => t.to === "/app");
  const rest = home ? [...others.filter((t) => t !== home).slice(0, 1), home, ...others.filter((t) => t !== home).slice(1)] : others;
  const at = (t: Tab) => (t.end ? pathname === t.to || pathname === `${t.to}/` : pathname.startsWith(t.to));
  const idx = rest.findIndex(at);
  const orderOn = at(order);
  return (
    <nav data-tour="tabs" aria-label={tr("Main")}
      className="safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-3 md:hidden print:hidden">
      <div className="pointer-events-auto mx-auto flex h-[70px] max-w-md items-center gap-1.5 rounded-full bg-white pl-2 pr-1.5 shadow-[0_12px_30px_-6px_rgba(15,23,42,0.28)] ring-1 ring-slate-200">
        <NavLink to={order.to} aria-label={order.label} data-testid="tab-order"
          className={cn("relative flex h-[54px] w-[54px] shrink-0 flex-col items-center justify-center rounded-full bg-gradient-to-b from-white to-slate-100 shadow-[inset_0_-3px_6px_rgba(15,23,42,0.08),0_4px_10px_rgba(15,23,42,0.18)] ring-1 ring-slate-200 transition-transform active:scale-95",
            orderOn && "ring-2 ring-primary shadow-[0_0_14px_hsl(var(--primary)/0.6)]")}>
          <LogoMark className="h-6 w-6" title={order.label} />
          <span className={cn("mt-0.5 text-[9px] font-semibold leading-none", orderOn ? "text-primary" : "text-slate-500")}>{order.label}</span>
        </NavLink>
        <div className="relative grid h-full flex-1" style={{ gridTemplateColumns: `repeat(${rest.length}, minmax(0, 1fr))` }}>
          {idx >= 0 && (
            <span aria-hidden className="pointer-events-none absolute inset-y-[5px] left-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: `${100 / rest.length}%`, transform: `translateX(${idx * 100}%)` }}>
              <span className="absolute inset-x-0.5 inset-y-0 rounded-[26px] border-2 border-b-0 border-primary bg-gradient-to-b from-primary/15 to-primary/[0.03] shadow-[0_-2px_14px_-4px_hsl(var(--primary)/0.5)]" />
              <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-primary to-transparent opacity-70" />
            </span>
          )}
          {rest.map((t, i) => {
            const on = i === idx;
            return (
              <NavLink key={t.to} to={t.to} end={t.end} data-testid={`tab-${t.to.split("/").pop()}`}
                className="relative z-10 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium">
                <t.icon className={cn("h-[22px] w-[22px] transition-colors", on ? "text-primary" : "text-slate-500")} strokeWidth={on ? 2.4 : 1.8}
                  fill={on ? "currentColor" : "none"} fillOpacity={on ? 0.25 : 0} />
                <span className={cn("h-1 w-1 rounded-full", on ? "bg-primary" : "bg-transparent")} />
                <span className={cn("max-w-full truncate px-0.5 leading-none", on ? "font-semibold text-primary" : "text-slate-500")}>{t.label}</span>
              </NavLink>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
