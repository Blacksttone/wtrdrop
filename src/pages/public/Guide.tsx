import { PlayCircle, RotateCcw } from "lucide-react";
import * as React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/brand/Logo";
import { resetTours } from "@/components/tour/PageTour";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PolicyFooter, POLICY_LINKS } from "./Policies";

type Role = "customer" | "supplier" | "delivery";
interface Step { img: string; title: string; points: string[] }

/** Demo videos live in the public "guides" storage bucket (kept out of the app download). */
const VIDEO_BASE = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/guides`;

const GUIDES: Record<Role, { label: string; video?: string; intro: string; steps: Step[] }> = {
  customer: {
    label: "Customer",
    video: "customer-demo.mp4",
    intro: "For homes, shops and offices that buy 20 litre water cans.",
    steps: [
      { img: "c-home.jpg", title: "1. Home: how much water you have", points: [
        "The water drop shows full cans left and the day water may run out.",
        "With more than one home or branch, each place gets its own card.",
        "A red or yellow box means it is time to refill." ] },
      { img: "c-order.jpg", title: "2. Ask for water", points: [
        "Tap Request refill. Today's date and your address are filled in.",
        "Choose the place if you have more than one, add bottle cases if needed.",
        "Check the place, address and date once more, then tap Yes, send." ] },
      { img: "c-used.jpg", title: "3. Cans used today", points: [
        "Pick the number of cans you used and tap Confirm.",
        "Shops see “Cans sold today” instead.",
        "Waterdrop uses the last 7 days to predict when water runs out." ] },
      { img: "c-bills.jpg", title: "4. Bills and payment", points: [
        "One bill a month, made only from deliveries you confirmed.",
        "Tap a bill to see every delivery: cans × price = amount.",
        "Tap Pay now, pay by UPI and share the reference." ] },
      { img: "c-qr.jpg", title: "5. Your QR sticker", points: [
        "Tap your photo at the top to see your QR.",
        "Download the sticker and stick it where your cans are kept.",
        "The delivery person scans it to record full and empty cans." ] },
      { img: "c-settings.jpg", title: "6. Settings", points: [
        "Add your photo, cans needed per week and minimum cans.",
        "Save your map location so the delivery person finds you.",
        "Choose WhatsApp and email alerts." ] },
    ],
  },
  supplier: {
    label: "Supplier",
    video: "supplier-demo.mp4",
    intro: "For water can suppliers and their managers.",
    steps: [
      { img: "s-orders.jpg", title: "1. Orders", points: [
        "Customers almost out of water come first, then first come, first served.",
        "“Running out” shows customers who need water soon, with a Map button.",
        "Accept, schedule or assign each order to a co-worker." ] },
      { img: "s-scan.jpg", title: "2. Scan to deliver", points: [
        "At the customer's place tap Scan QR and scan their sticker.",
        "Delivery is allowed only for the right customer.",
        "Enter full cans given and empty cans taken back, then save." ] },
      { img: "s-customers.jpg", title: "3. Customers", points: [
        "Each card shows cans left, run-out date, your cans with them and money due.",
        "Invite customers with your QR or link, or add one without the app.",
        "Tap a card for history, price, minimum cans and bills." ] },
      { img: "s-bills.jpg", title: "4. Monthly bills and payments", points: [
        "Bills are made automatically on your billing day.",
        "Verify UPI payments customers report.",
        "Unpaid bills pause new orders on the 13th." ] },
      { img: "s-settings.jpg", title: "5. Business settings", points: [
        "Business profile, payment details and invitation links.",
        "Price per can, billing day, bottle cases and join advance.",
        "Delivery lead time, alerts and water quality." ] },
    ],
  },
  delivery: {
    label: "Delivery staff",
    intro: "For co-workers who carry the cans.",
    steps: [
      { img: "s-orders.jpg", title: "1. Start your day", points: [
        "Switch On duty to get orders near you. Your location is shared only while on duty.",
        "Open “Mine” to see orders given to you." ] },
      { img: "s-scan.jpg", title: "2. At the customer's door", points: [
        "Tap Scan QR and scan the sticker at their place.",
        "Enter full cans given and empty cans collected, then save.",
        "The customer confirms in their app." ] },
    ],
  },
};

/** How to use Waterdrop: demo video and each page explained with a picture. */
export default function GuidePage() {
  const { session, supplier } = useAuth();
  const [params, setParams] = useSearchParams();
  const role = (params.get("for") as Role) || (supplier ? "supplier" : "customer");
  const g = GUIDES[role] ?? GUIDES.customer;
  const [videoFailed, setVideoFailed] = React.useState(false);
  React.useEffect(() => setVideoFailed(false), [role]);

  return (
    <div className="min-h-dvh bg-background">
      <header className="safe-top border-b bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between p-4">
          <Link to="/"><Logo /></Link>
          <Link to={session ? (supplier ? "/supplier" : "/app") : "/login"} className="text-sm font-semibold text-primary">{session ? "Back to app" : "Sign in"}</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-6 p-4 pb-16">
        <div>
          <h1 className="text-2xl font-extrabold">How to use Waterdrop</h1>
          <p className="text-muted-foreground">{g.intro}</p>
        </div>

        <div className="inline-flex rounded-lg bg-muted p-1" role="tablist" aria-label="Guide for">
          {(Object.keys(GUIDES) as Role[]).map((r) => (
            <button key={r} type="button" role="tab" aria-selected={role === r} onClick={() => setParams({ for: r }, { replace: true })}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium", role === r ? "bg-card shadow-sm" : "text-muted-foreground")}>
              {GUIDES[r].label}
            </button>
          ))}
        </div>

        {g.video && !videoFailed && (
          <section className="space-y-2" aria-label="Demo video">
            <h2 className="flex items-center gap-2 font-bold"><PlayCircle className="h-5 w-5 text-primary" /> Demo video</h2>
            <video key={g.video} className="mx-auto max-h-[70vh] w-full max-w-xs rounded-2xl border bg-black shadow" controls playsInline preload="metadata"
              poster={`/guide/${g.steps[0].img}`}>
              <source src={`${VIDEO_BASE}/${g.video}`} type="video/mp4" onError={() => setVideoFailed(true)} />
            </video>
          </section>
        )}

        <section className="space-y-4" aria-label="Step by step">
          {g.steps.map((s) => (
            <article key={s.title} className="grid items-start gap-4 rounded-2xl border bg-card p-4 sm:grid-cols-[160px_1fr]">
              <img src={`/guide/${s.img}`} alt={s.title} loading="lazy" className="mx-auto w-40 rounded-xl border shadow-sm" />
              <div>
                <h3 className="text-lg font-bold">{s.title}</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-slate-700">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            </article>
          ))}
        </section>

        <section className="space-y-2 rounded-2xl border bg-card p-4">
          <h2 className="font-bold">Rules and policies</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {POLICY_LINKS.map(([to, label]) => <Link key={to} to={to} className="text-primary underline">{label}</Link>)}
          </div>
          {session && (
            <Button variant="outline" className="mt-2" onClick={() => { resetTours(); toast.success("Page tips will show again on each page."); }}>
              <RotateCcw /> Show page tips again
            </Button>
          )}
        </section>
      </main>
      <PolicyFooter />
    </div>
  );
}
