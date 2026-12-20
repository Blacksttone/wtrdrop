import {
  Activity, BarChart3, Boxes, Building2, ClipboardList, CreditCard, FileText, LayoutDashboard, Package, Settings, Smartphone, Truck, UserCog, Users, Receipt, Wallet, Map as MapIcon, QrCode, Route as RouteIcon, MessageSquareWarning, Lightbulb, CalendarCheck, Recycle, IndianRupee,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef } from "react";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useAuth } from "./auth/AuthProvider";
import { FullPageLoader, RequireAuth, RequireRole, RequireSupplierRole, RoleHome } from "./auth/guards";
import { Logo } from "./components/brand/Logo";
import { CustomerLayout } from "./components/layout/CustomerLayout";
import { UpdatePrompt } from "./components/layout/UpdatePrompt";
import { WelcomeSplash } from "./components/layout/WelcomeSplash";
import { DutyLocationSync } from "./lib/duty";
import { ScanFab } from "./components/layout/ScanFab";
import { isPlayBuild } from "./lib/distribution";
import { DashboardLayout, type NavItem } from "./components/layout/DashboardLayout";
import { Button } from "./components/ui/button";
import { initNativeApp, isNativeApp } from "./lib/native";
import { listenForAuthLinks } from "./lib/authFlow";
import { IosInstallHint } from "./components/layout/IosInstallHint";
import { PermissionsGate } from "./components/layout/PermissionsGate";
import { toast } from "sonner";
import { enablePush } from "./lib/push";
import { useLang } from "@/i18n";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

const Landing = lazy(() => import("./pages/public/Landing"));
const AuthPages = import("./pages/public/AuthPages");
const Login = lazy(() => AuthPages.then((m) => ({ default: m.Login })));
const Intro = lazy(() => import("./pages/public/Intro"));
const Signup = lazy(() => AuthPages.then((m) => ({ default: m.Signup })));
const ForgotPassword = lazy(() => AuthPages.then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => AuthPages.then((m) => ({ default: m.ResetPassword })));
const FirstTimeSetup = lazy(() => AuthPages.then((m) => ({ default: m.FirstTimeSetup })));
const Onb = () => import("./pages/public/Onboarding");
const SupplierOnboarding = lazy(() => Onb().then((m) => ({ default: m.SupplierOnboarding })));
const CustomerOnboarding = lazy(() => import("./pages/public/CustomerOnboarding").then((m) => ({ default: m.CustomerOnboarding })));
const Join = lazy(() => Onb().then((m) => ({ default: m.Join })));
const Notifications = lazy(() => import("./pages/shared/Notifications"));

const CustomerHome = lazy(() => import("./pages/customer/Home"));
const COrders = () => import("./pages/customer/Orders");
const NewOrder = lazy(() => COrders().then((m) => ({ default: m.NewOrder })));
const OrdersList = lazy(() => COrders().then((m) => ({ default: m.OrdersList })));
const CustomerDeliveries = lazy(() => import("./pages/customer/Deliveries"));
const Consumption = lazy(() => import("./pages/customer/Consumption"));
const Bills = lazy(() => import("./pages/customer/Bills"));
const CustomerSettings = lazy(() => import("./pages/customer/Settings"));
const WaterdropFee = lazy(() => import("./pages/customer/WaterdropFee"));
const CustomerBranches = lazy(() => import("./pages/customer/Branches"));
const CustomerHelp = lazy(() => import("./pages/customer/Help"));
const SupplierFeedback = lazy(() => import("./pages/supplier/Feedback"));
const CustomerTeam = lazy(() => import("./pages/customer/Team"));

const SupplierDashboard = lazy(() => import("./pages/supplier/Dashboard"));
const Customers = lazy(() => import("./pages/supplier/Customers"));
const CustomerDetail = lazy(() => import("./pages/supplier/CustomerDetail"));
const SupplierDeliveries = lazy(() => import("./pages/supplier/Deliveries"));
const SupplierOrders = lazy(() => import("./pages/supplier/Orders"));
const Inventory = lazy(() => import("./pages/supplier/Inventory"));
const SupplierBills = lazy(() => import("./pages/supplier/Bills"));
const SupplierPayments = lazy(() => import("./pages/supplier/Payments"));
const Reports = lazy(() => import("./pages/supplier/Reports"));
const SupplierSettings = lazy(() => import("./pages/supplier/Settings"));
const Team = lazy(() => import("./pages/supplier/Team"));

const Adm = () => import("./pages/admin/Admin");
const AdminDashboard = lazy(() => Adm().then((m) => ({ default: m.AdminDashboard })));
const AdminSuppliers = lazy(() => Adm().then((m) => ({ default: m.AdminSuppliers })));
const AdminCustomers = lazy(() => Adm().then((m) => ({ default: m.AdminCustomers })));
const AdminPlans = lazy(() => Adm().then((m) => ({ default: m.AdminPlans })));
const AdminActivity = lazy(() => Adm().then((m) => ({ default: m.AdminActivity })));
const AdminBusiness = lazy(() => Adm().then((m) => ({ default: m.AdminBusiness })));
const AdminAppUpdates = lazy(() => import("./pages/admin/AppUpdates"));
const AdminEarnings = lazy(() => import("./pages/admin/Earnings"));
const AdminQrOrders = lazy(() => import("./pages/admin/QrOrders").then((m) => ({ default: m.AdminQrOrders })));
const WaterdropBill = lazy(() => import("./pages/supplier/WaterdropBill"));
const SupplierProfile = lazy(() => import("./pages/supplier/Profile"));
const RoutePlan = lazy(() => import("./pages/supplier/RoutePlan"));
const MyDay = lazy(() => import("./pages/supplier/MyDay"));
const Expenses = lazy(() => import("./pages/supplier/Expenses"));
const Empties = lazy(() => import("./pages/supplier/Empties"));
const ScanDelivery = lazy(() => import("./pages/supplier/ScanDelivery"));
const SupplierInsights = lazy(() => import("./pages/supplier/Insights"));
const CustomerQr = lazy(() => import("./pages/public/CustomerQr"));
const PolicyPage = lazy(() => import("./pages/public/Policies"));
const GuidePage = lazy(() => import("./pages/public/Guide"));
const CustomerMap = lazy(() => import("./pages/supplier/CustomerMap"));
const PayCheckout = lazy(() => import("./pages/public/Pay").then((m) => ({ default: m.PayCheckout })));
const PayDone = lazy(() => import("./pages/public/Pay").then((m) => ({ default: m.PayDone })));

type Role = "owner" | "manager" | "delivery";
const ALL: Role[] = ["owner", "manager", "delivery"];
const MANAGERS: Role[] = ["owner", "manager"];
const supplierNav: (NavItem & { roles: Role[] })[] = [
  { to: "/supplier/orders", label: "Orders", icon: ClipboardList, roles: ALL },
  { to: "/supplier/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ALL },
  { to: "/supplier/customers", label: "Customers", icon: Users, roles: ALL },
  { to: "/supplier/route", label: "Today's route", icon: RouteIcon, roles: ALL },
  { to: "/supplier/my-day", label: "My day", icon: CalendarCheck, roles: ALL },
  { to: "/supplier/expenses", label: "Expenses & profit", icon: IndianRupee, roles: ALL },
  { to: "/supplier/empties", label: "Empty cans to collect", icon: Recycle, roles: ALL },
  { to: "/supplier/map", label: "Map", icon: MapIcon, roles: ALL },
  { to: "/supplier/feedback", label: "Complaints & ratings", icon: MessageSquareWarning, roles: ALL },
  { to: "/supplier/deliveries", label: "Deliveries", icon: Truck, roles: ALL },
  { to: "/supplier/inventory", label: "Inventory", icon: Boxes, roles: ALL },
  { to: "/supplier/bills", label: "Monthly Bills", icon: FileText, roles: MANAGERS },
  { to: "/supplier/payments", label: "Payments", icon: CreditCard, roles: MANAGERS },
  { to: "/supplier/reports", label: "Reports", icon: BarChart3, roles: MANAGERS },
  { to: "/supplier/team", label: "Co-workers", icon: UserCog, roles: MANAGERS },
  { to: "/supplier/insights", label: "Insights", icon: Lightbulb, roles: MANAGERS },
  { to: "/supplier/waterdrop-bill", label: "Waterdrop bill", icon: Receipt, roles: MANAGERS },
  { to: "/supplier/profile", label: "My profile & QR", icon: QrCode, roles: ALL },
  { to: "/supplier/settings", label: "Business Settings", icon: Settings, roles: ["owner"] },
];

function SupplierShell() {
  const { supplierRole } = useAuth();
  const nav = supplierNav.filter((n) => supplierRole && n.roles.includes(supplierRole));
  const title = supplierRole === "owner" ? "Supplier · Owner" : supplierRole === "manager" ? "Supplier · Manager" : "Supplier · Delivery";
  return <><DutyLocationSync /><DashboardLayout nav={nav} title={title} notificationsPath="/supplier/notifications" banner={<SuspendedBanner />} /><ScanFab /></>;
}
const adminNav: NavItem[] = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/suppliers", label: "Suppliers", icon: Building2 },
  { to: "/admin/qr", label: "QR stickers", icon: QrCode },
  { to: "/admin/customers", label: "Customers", icon: Users },
  { to: "/admin/earnings", label: "Earnings", icon: Wallet },
  { to: "/admin/business", label: "Business & policies", icon: FileText },
  { to: "/admin/plans", label: "Plans", icon: Package },
  { to: "/admin/app-updates", label: "App updates", icon: Smartphone },
  { to: "/admin/activity", label: "System activity", icon: Activity },
];

function SuspendedBanner() {
  const { supplier } = useAuth();
  if (supplier?.status !== "suspended") return null;
  return <div className="bg-red-600 px-4 py-2 text-center text-sm font-medium text-white">Your account is suspended. You can view data but cannot record deliveries or bill customers. Contact Waterdrop support.</div>;
}

/** Signed-in visitors skip the marketing page and go straight to their dashboard. */
/** Bills/payments are for account owners and admins only (members are sent home). */
function MoneyOnly({ children }: { children: import("react").ReactNode }) {
  const { canSeeMoney } = useAuth();
  return canSeeMoney ? <>{children}</> : <Navigate to="/app" replace />;
}

function HomeOrLanding() {
  const { session, ready } = useAuth();
  if (!ready) return <FullPageLoader />;
  return session ? <Navigate to="/home" replace /> : <Landing />;
}

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <Logo size="lg" />
      <p className="text-lg font-semibold">This page dried up.</p>
      <Button asChild><Link to="/home">Go home</Link></Button>
    </div>
  );
}

function Disabled() {
  const { signOut } = useAuth();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <Logo size="lg" />
      <p className="text-lg font-semibold">This account has been disabled.</p>
      <p className="text-sm text-muted-foreground">Contact Waterdrop support if you believe this is a mistake.</p>
      <Button variant="outline" onClick={signOut}>Sign out</Button>
    </div>
  );
}

function ConfigMissing() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md rounded-2xl border bg-card p-6">
        <Logo />
        <h1 className="mt-4 text-lg font-bold">Connect Supabase to start</h1>
        <p className="mt-2 text-sm text-muted-foreground">This build has no Supabase settings. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in <code>.env.production</code> (or as <b>build</b> variables on your host) and rebuild. For local development use <code>.env.local</code>. See README.md.</p>
      </div>
    </div>
  );
}

export default function App() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { refresh: refreshAuth } = useAuth();
  const refreshRef = useRef(refreshAuth);
  refreshRef.current = refreshAuth;
  // Latest navigate/queryClient in refs, so the native listeners are added exactly once.
  const navRef = useRef(navigate);
  navRef.current = navigate;
  const qcRef = useRef(qc);
  qcRef.current = qc;
  useEffect(
    () =>
      initNativeApp(
        () => navRef.current(-1),
        (active) => {
          if (active) {
            supabase.auth.startAutoRefresh();
            // Coming back to the app: show fresh data (e.g. a supplier accepted the request meanwhile).
            refreshRef.current().catch(() => {});
            qcRef.current.invalidateQueries();
          } else {
            supabase.auth.stopAutoRefresh();
          }
        },
      ),
    [],
  );
  useEffect(() => listenForAuthLinks((next) => navRef.current(next, { replace: true }), (msg) => toast.error(msg)), []);
  const { session } = useAuth();
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    enablePush((link) => navRef.current(link)).catch((e) => console.warn("push setup failed", e));
  }, [userId]);
  const lang = useLang();
  if (!isSupabaseConfigured) return <ConfigMissing />;
  return (
    // Re-render every screen when the language changes (keyed by language).
    <Suspense key={lang} fallback={<FullPageLoader />}>
      {isNativeApp && !isPlayBuild && <UpdatePrompt />}
      <WelcomeSplash />
      <IosInstallHint />
      <PermissionsGate />
      <Routes>
        <Route path="/" element={isNativeApp ? <Navigate to="/home" replace /> : <HomeOrLanding />} />
        <Route path="/start" element={<Intro />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/join" element={<Join />} />
        <Route path="/c/:id" element={<CustomerQr />} />
        <Route path="/privacy" element={<PolicyPage />} />
        <Route path="/terms" element={<PolicyPage />} />
        <Route path="/refund" element={<PolicyPage />} />
        <Route path="/contact" element={<PolicyPage />} />
        <Route path="/pricing" element={<PolicyPage />} />
        <Route path="/guidelines" element={<PolicyPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/delete-account" element={<PolicyPage />} />
        <Route path="/join/:token" element={<Join />} />
        <Route path="/disabled" element={<Disabled />} />
        <Route path="/pay" element={<PayCheckout />} />
        <Route path="/pay/done" element={<PayDone />} />

        <Route element={<RequireAuth />}>
          <Route path="/home" element={<RoleHome />} />
          <Route path="/welcome" element={<FirstTimeSetup />} />
          <Route path="/onboarding/supplier" element={<SupplierOnboarding />} />
          <Route path="/onboarding/customer" element={<CustomerOnboarding />} />

          <Route element={<RequireRole role="customer" />}>
            <Route path="/app" element={<CustomerLayout />}>
              <Route index element={<CustomerHome />} />
              <Route path="order" element={<NewOrder />} />
              <Route path="orders" element={<OrdersList />} />
              <Route path="deliveries" element={<CustomerDeliveries />} />
              <Route path="help" element={<CustomerHelp />} />
              <Route path="consumption" element={<Consumption />} />
              <Route path="bills" element={<MoneyOnly><Bills /></MoneyOnly>} />
              <Route path="branches" element={<CustomerBranches />} />
              <Route path="team" element={<CustomerTeam />} />
              <Route path="payments" element={<Navigate to="/app/bills" replace />} />
              <Route path="notifications" element={<Notifications />} />
              <Route path="settings" element={<CustomerSettings />} />
              <Route path="waterdrop-fee" element={<WaterdropFee />} />
            </Route>
          </Route>

          <Route element={<RequireRole role="supplier" />}>
            <Route path="/supplier" element={<SupplierShell />}>
              <Route index element={<Navigate to="orders" replace />} />
              <Route path="dashboard" element={<SupplierDashboard />} />
              <Route path="scan/:id" element={<ScanDelivery />} />
              <Route path="customers" element={<Customers />} />
              <Route path="customers/:id" element={<CustomerDetail />} />
              <Route path="deliveries" element={<SupplierDeliveries />} />
              <Route path="orders" element={<SupplierOrders />} />
              <Route path="profile" element={<SupplierProfile />} />
              <Route path="route" element={<RoutePlan />} />
              <Route path="my-day" element={<MyDay />} />
              <Route path="expenses" element={<Expenses />} />
              <Route path="empties" element={<Empties />} />
              <Route path="feedback" element={<SupplierFeedback />} />
              <Route path="inventory" element={<Inventory />} />
              <Route path="map" element={<CustomerMap />} />
              <Route path="notifications" element={<Notifications />} />
              <Route element={<RequireSupplierRole roles={MANAGERS} />}>
                <Route path="bills" element={<SupplierBills />} />
                <Route path="payments" element={<SupplierPayments />} />
                <Route path="reports" element={<Reports />} />
                <Route path="team" element={<Team />} />
                <Route path="waterdrop-bill" element={<WaterdropBill />} />
                <Route path="insights" element={<SupplierInsights />} />
              </Route>
              <Route element={<RequireSupplierRole roles={["owner"]} />}>
                <Route path="settings" element={<SupplierSettings />} />
              </Route>
            </Route>
          </Route>

          <Route element={<RequireRole role="admin" />}>
            <Route path="/admin" element={<DashboardLayout nav={adminNav} title="Platform admin" notificationsPath="/admin/notifications" />}>
              <Route index element={<AdminDashboard />} />
              <Route path="suppliers" element={<AdminSuppliers />} />
              <Route path="qr" element={<AdminQrOrders />} />
              <Route path="customers" element={<AdminCustomers />} />
              <Route path="plans" element={<AdminPlans />} />
              <Route path="activity" element={<AdminActivity />} />
              <Route path="app-updates" element={<AdminAppUpdates />} />
              <Route path="earnings" element={<AdminEarnings />} />
              <Route path="business" element={<AdminBusiness />} />
              <Route path="notifications" element={<Notifications />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
