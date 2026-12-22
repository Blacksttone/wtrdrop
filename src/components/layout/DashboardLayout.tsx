import { OfflineBanner } from "./OfflineBanner";
import { LogOut, Menu, X } from "lucide-react";
import * as React from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NotificationBell } from "./NotificationBell";
import { HeaderProfile } from "./HeaderProfile";
import { PageErrorBoundary } from "./PageErrorBoundary";
import { tr } from "@/i18n";

export interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

/** Data-rich shell used by suppliers and platform admins. */
export function DashboardLayout({ nav, title, notificationsPath, banner }: {
  nav: NavItem[];
  title: string;
  notificationsPath: string;
  banner?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const loc = useLocation();
  const isSupplierArea = loc.pathname.startsWith("/supplier");
  const { profile, signOut } = useAuth();
  React.useEffect(() => setOpen(false), [loc.pathname]);
  // While the menu is open, the page behind it must not move. Freezing the body in place works in every
  // Android WebView (overflow: hidden alone is ignored by some); the scroll position is restored on close.
  React.useEffect(() => {
    if (!open) return;
    const html = document.documentElement, body = document.body, y = window.scrollY;
    const prev = { html: html.style.overflow, pos: body.style.position, top: body.style.top, w: body.style.width, ov: body.style.overflow };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${y}px`;
    body.style.width = "100%";
    return () => {
      html.style.overflow = prev.html; body.style.overflow = prev.ov;
      body.style.position = prev.pos; body.style.top = prev.top; body.style.width = prev.w;
      window.scrollTo(0, y);
    };
  }, [open]);

  const links = (
    <nav className="flex flex-col gap-1 p-3" aria-label={tr("Main")}>
      {nav.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive ? "bg-primary text-primary-foreground shadow-sm" : "text-slate-600 hover:bg-secondary hover:text-secondary-foreground",
            )
          }
        >
          <item.icon className="h-4 w-4" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside data-tour="menu" className="hidden border-r bg-card lg:flex lg:flex-col">
        <div className="flex h-16 items-center border-b px-5"><Logo size="sm" /></div>
        <div className="px-5 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</div>
        {links}
        <div className="mt-auto border-t p-3">
          <div className="mb-2 truncate px-3 text-sm font-medium">{profile?.full_name || profile?.email}</div>
          <Button variant="ghost" className="w-full justify-start" onClick={signOut}><LogOut />{" "}{tr("Sign out")}</Button>
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 overscroll-none lg:hidden" data-testid="mobile-menu">
          <div className="absolute inset-0 touch-none bg-slate-900/40" onClick={() => setOpen(false)} aria-hidden />
          <div className="safe-top absolute inset-y-0 left-0 flex w-72 flex-col overscroll-contain bg-card shadow-xl">
            <div className="flex h-16 shrink-0 touch-none items-center justify-between border-b px-5">
              <Logo size="sm" />
              <button onClick={() => setOpen(false)} aria-label={tr("Close menu")} className="rounded p-1 hover:bg-secondary"><X className="h-5 w-5" /></button>
            </div>
            <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: "touch" }} data-testid="mobile-menu-list">{links}</div>
            <div className="shrink-0 touch-none border-t p-3" style={{ paddingBottom: "max(2.5rem, calc(env(safe-area-inset-bottom) + 0.75rem))" }}>
              <Button variant="ghost" className="w-full justify-start" onClick={signOut}><LogOut />{" "}{tr("Sign out")}</Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="safe-top sticky top-0 z-30 flex min-h-16 items-center gap-3 border-b bg-card/90 px-4 backdrop-blur lg:px-8">
          <button data-tour="menu" className="rounded-lg p-2 hover:bg-secondary lg:hidden" onClick={() => setOpen(true)} aria-label={tr("Open menu")}>
            <Menu className="h-5 w-5" />
          </button>
          <div className="lg:hidden"><Logo size="sm" /></div>
          <div className="ml-auto flex items-center gap-2">
            <NotificationBell to={notificationsPath} />
            <HeaderProfile />
          </div>
        </header>
        {banner}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 pb-28 lg:p-8 lg:pb-28">
          {isSupplierArea && <OfflineBanner />}
          <PageErrorBoundary><Outlet /></PageErrorBoundary>
        </main>
      </div>
    </div>
  );
}
