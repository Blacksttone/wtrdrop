import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/brand/Logo";
import { DeleteAccountCard } from "@/components/layout/DeleteAccount";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/states";
import { homePlanLines, slabLines, supplierPlanLines } from "@/lib/plans";
import { usePublicInfo, usePublicPlans, type BusinessInfo } from "@/lib/business";
import { formatDate, formatMoney } from "@/lib/format";

export const POLICY_LINKS: [string, string][] = [
  ["/pricing", "Pricing"], ["/terms", "Terms"], ["/guidelines", "App guidelines"], ["/privacy", "Privacy"], ["/refund", "Refund & cancellation"], ["/contact", "Contact"],
];

const nameOf = (b: BusinessInfo) => b.legal_name || "Waterdrop";
const contactLine = (b: BusinessInfo) => [b.email && `email ${b.email}`, b.phone && `phone ${b.phone}`].filter(Boolean).join(", ") || "the contact details on our Contact page";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-2"><h2 className="text-lg font-bold">{title}</h2><div className="space-y-2 text-[15px] leading-relaxed text-slate-700">{children}</div></section>;
}

function Guidelines({ b }: { b: BusinessInfo }) {
  return (
    <>
      <p>These simple rules keep Waterdrop fair and useful for customers, suppliers and delivery staff. Breaking them can lead to a warning, a blocked order, or the account being blocked or suspended.</p>
      <Section title="For everyone">
        <ul className="list-disc space-y-1 pl-5">
          <li>Use your real name, mobile number and delivery address.</li>
          <li>Be polite in complaints, ratings and messages. No abuse, threats or false reviews.</li>
          <li>Do not share your password or login code. Each person uses their own account.</li>
          <li>Do not try to misuse, copy or break the app, or see other people's data.</li>
        </ul>
      </Section>
      <Section title="For customers">
        <ul className="list-disc space-y-1 pl-5">
          <li>Confirm deliveries honestly: the cans you actually received. Bills follow what you confirm.</li>
          <li>Record your daily use when you can, so reminders come on time.</li>
          <li>Keep empty cans ready and return them. The supplier's cans stay their property.</li>
          <li>Pay your monthly bill by the due date. Orders pause if a bill stays unpaid.</li>
          <li>Keep your QR sticker where your cans are kept so the delivery person can scan it.</li>
        </ul>
      </Section>
      <Section title="For suppliers and delivery staff">
        <ul className="list-disc space-y-1 pl-5">
          <li>Deliver clean, sealed water that meets the water quality you show in the app.</li>
          <li>Scan the customer's QR at their place and enter the real number of full and empty cans.</li>
          <li>Charge only the price shown in the app. Explain any joining advance before the customer pays it.</li>
          <li>Answer complaints within 2 days and treat customers with respect.</li>
          <li>Use a customer's phone number, address and location only for deliveries.</li>
          <li>Switch “On duty” only while you are working. Your location is shared only then.</li>
        </ul>
      </Section>
      <Section title="Reporting a problem">
        <p>Use Help & complaints in the app, or contact {nameOf(b)}: {contactLine(b)}. We look into every report.</p>
      </Section>
    </>
  );
}

function Privacy({ b }: { b: BusinessInfo }) {
  return (
    <>
      <p>This policy explains what {nameOf(b)} (“Waterdrop”, “we”) collects in the Waterdrop app and website, why, and your choices.</p>
      <Section title="What we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Account details:</b> name, mobile number, email address and password (stored encrypted by our login provider).</li>
          <li><b>Delivery details:</b> address, delivery instructions, household or business type, number of people, and the water supplier you connect with.</li>
          <li><b>Location:</b> only when you tap “Save current location” (your delivery point), and, for supplier staff who switch “On duty”, their location every 2 minutes while the app is open, so nearby orders go to them. We do not track location in the background.</li>
          <li><b>Microphone and camera:</b> the microphone is used only when a supplier taps the mic to search a customer by voice. Your phone's speech service turns the words into text; Waterdrop does not record or store any audio. The camera is used only to scan Waterdrop QR codes; no photos are saved unless you choose a profile photo.</li>
          <li><b>Water records:</b> orders, deliveries, cans in stock, usage, complaints and ratings, bills and payments.</li>
          <li><b>Device data:</b> a notification token so we can send alerts to your phone, and basic app version information.</li>
        </ul>
      </Section>
      <Section title="Why we use it">
        <p>To run the service: deliveries, stock reminders, bills, payment records, and messages about them (in the app, push notification, email and WhatsApp). We do not sell your data and we do not show ads.</p>
      </Section>
      <Section title="Who sees it">
        <p>Your water supplier and their staff see your name, phone, address, location, orders, stock and bills. Family or team members you invite see the account they are added to. We use these service providers to run Waterdrop: Supabase (database and login), Google Firebase (push notifications), Cloudflare (website), Resend (email), Meta WhatsApp Business (WhatsApp messages) and Cashfree (online payments). They process data only for us.</p>
      </Section>
      <Section title="Payments">
        <p>Online payments are handled by Cashfree. We do not store card, UPI PIN or bank login details.</p>
      </Section>
      <Section title="How long we keep it">
        <p>While your account is active. When you delete your account we remove your name, phone, email, login, devices and locations. Bills and delivery records already created stay with the supplier for their accounts and tax records, without your personal details.</p>
      </Section>
      <Section title="Your choices">
        <p>You can view and edit your details in Settings, switch off email or WhatsApp messages, and delete your account at any time in the app (Settings → Delete my account) or on our <Link className="text-primary underline" to="/delete-account">delete account</Link> page.</p>
      </Section>
      <Section title="Children">
        <p>Waterdrop is meant for adults (18+) managing water for a home or business.</p>
      </Section>
      <Section title="Security">
        <p>Data is sent over HTTPS and access is limited by account so each person sees only their own records.</p>
      </Section>
      <Section title="Grievance officer">
        <p>{b.grievance_officer ? `${b.grievance_officer}, ` : ""}{nameOf(b)}{b.address ? `, ${b.address}` : ""}. Contact: {contactLine(b)}. We reply within 30 days.</p>
      </Section>
    </>
  );
}

function Terms({ b }: { b: BusinessInfo }) {
  return (
    <>
      <p>These terms apply when you use Waterdrop, run by {nameOf(b)}. By creating an account you agree to them.</p>
      <Section title="What Waterdrop is">
        <p>Waterdrop is software that connects customers with independent water-can suppliers. Each supplier is responsible for the water they sell, its quality, prices, delivery and the bills they issue. Waterdrop is not the seller of the water.</p>
      </Section>
      <Section title="Accounts">
        <p>Give correct details, keep your password safe, and use the app only for lawful purposes. We may pause or close accounts that misuse the service.</p>
      </Section>
      <Section title="Supplier bills to customers">
        <p>Suppliers bill customers monthly for delivered cans and items. Bills are due by the 10th of the month; ordering is paused from the 13th if the bill is unpaid, and opens again as soon as it is paid (or the supplier allows paying later). A one-time joining advance, if a supplier asks for one, is set by that supplier and is not refundable.</p>
      </Section>
      <Section title="Waterdrop fees">
        <p>Suppliers pay Waterdrop a monthly plan fee based on how many active customers they serve. Customers, stores and companies pay a small monthly app fee, added to their water bill from the supplier; homes are free up to a set number of cans (see <Link className="text-primary underline" to="/pricing">Pricing</Link>). New suppliers and customers get their first bill free (see Pricing). Fees may change with 30 days' notice in the app.</p>
      </Section>
      <Section title="Liability">
        <p>We work to keep Waterdrop available and accurate but provide it “as is”. We are not liable for the quality, quantity or timing of water supplied by suppliers, or for indirect losses. Our total liability is limited to the fees you paid Waterdrop in the last 3 months.</p>
      </Section>
      <Section title="Ending">
        <p>You may delete your account at any time. Suppliers stay responsible for fees up to that date.</p>
      </Section>
      <Section title="Law">
        <p>These terms follow the laws of India{b.city ? `; courts in ${b.city} have jurisdiction` : ""}.</p>
      </Section>
    </>
  );
}

function Refund({ b }: { b: BusinessInfo }) {
  return (
    <>
      <Section title="Waterdrop fees (paid by suppliers)">
        <p>Monthly Waterdrop fees are for a month of service already provided and are not refundable. If a payment was charged twice or failed but money was taken, contact us with the transaction reference: we refund the extra amount to the original payment method within 5–7 working days of confirming it.</p>
        <p>Cancellation: a supplier can stop using Waterdrop at any time by deleting the account; no further monthly fees are charged after that.</p>
      </Section>
      <Section title="Water bills (paid by customers to suppliers)">
        <p>Water is sold by your supplier. Questions about a water bill, a short delivery or a damaged can go to your supplier through Help & complaints in the app; the supplier can correct the bill with a credit note. Refunds for water bills are decided by the supplier.</p>
        <p>A joining advance asked by a supplier is not refundable.</p>
      </Section>
      <Section title="Contact">
        <p>{nameOf(b)}: {contactLine(b)}.</p>
      </Section>
    </>
  );
}

function Contact({ b }: { b: BusinessInfo }) {
  const missing = !b.email && !b.phone && !b.address;
  return (
    <div className="space-y-3 text-[15px]">
      <p className="text-lg font-semibold">{nameOf(b)}</p>
      {b.address && <p>{b.address}</p>}
      {b.phone && <p>Phone: <a className="text-primary underline" href={`tel:${b.phone}`}>{b.phone}</a></p>}
      {b.email && <p>Email: <a className="text-primary underline" href={`mailto:${b.email}`}>{b.email}</a></p>}
      {b.gstin && <p>GSTIN: {b.gstin}</p>}
      {b.grievance_officer && <p>Grievance officer: {b.grievance_officer}</p>}
      {missing && <p className="text-muted-foreground">Contact details will be added here shortly.</p>}
      <p className="text-sm text-muted-foreground">Customers: for delivery or bill questions, contact your water supplier from the app (Settings → Help & complaints).</p>
    </div>
  );
}

function Pricing() {
  const q = usePublicPlans();
  const p = q.data;
  if (!p) return <p className="text-sm text-muted-foreground">{q.error ? "Prices could not be loaded. Please try again." : "Loading prices…"}</p>;
  const sp = p.supplier;
  const table = (title: string, rows: [string, string][]) => (
    <div key={title}>
      <h3 className="mb-1 font-semibold">{title}</h3>
      <table className="w-full text-sm"><tbody>
        {rows.map(([k, v]) => <tr key={k} className="border-b"><td className="py-2 pr-3 text-muted-foreground">{k}</td><td className="py-2 font-semibold">{v}</td></tr>)}
      </tbody></table>
    </div>
  );
  return (
    <div className="space-y-5">
      <p>First bill free: no Waterdrop fees for the month you join, and if you join after the 1st, the next full month is free too. Bills come on the 1st of each month and are due by the 10th.</p>
      {table("Water suppliers (by active customers)", supplierPlanLines(sp).map((l): [string, string] => [`Plan ${l.plan}: ${l.who}`, l.price]))}
      {table("Home customers: Single (living alone / bachelors), a month", homePlanLines(p.home).single.map((l): [string, string] => [`${l.cans} cans`, l.fee ? formatMoney(l.fee) : "Free"]))}
      {table("Home customers: Family, a month", [
        [`Up to ${homePlanLines(p.home).familyFree} cans`, "Free"],
        [`Above ${homePlanLines(p.home).familyFree} cans`, formatMoney(homePlanLines(p.home).familyFee)],
      ])}
      {table("Bulk orders (home customers)", [["Any month with a bulk order", `${formatMoney(homePlanLines(p.home).bulkFee)} extra`]])}
      {table("Shops (each rate applies only to the cans in its slab)", slabLines(p.store_slabs).map((l): [string, string] => [l.range, l.rate]))}
      {table("Companies (each rate applies only to the cans in its slab)", slabLines(p.company_slabs).map((l): [string, string] => [l.range, l.rate]))}
      <p className="text-xs text-muted-foreground">Prices in Indian rupees. GST will be added once registered. The water itself is billed by your supplier.</p>
    </div>
  );
}

function DeleteAccountPage() {
  const { session } = useAuth();
  return (
    <div className="space-y-4 text-[15px]">
      <p>You can delete your Waterdrop account and personal data at any time.</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>In the app: <b>Settings → Delete my account</b> (suppliers: <b>My profile & QR → Delete my account</b>).</li>
        <li>Or here: sign in below and tap <b>Delete my account</b>.</li>
      </ol>
      <p className="text-sm text-muted-foreground">We remove your name, phone, email, login, devices and saved locations right away. Bills and deliveries already recorded stay with the supplier for their accounts and tax records, without your personal details.</p>
      {session ? <DeleteAccountCard /> : <Button asChild><Link to="/login?next=/delete-account">Sign in to delete</Link></Button>}
    </div>
  );
}

const TITLES: Record<string, string> = {
  "/privacy": "Privacy policy", "/terms": "Terms of service", "/refund": "Refund & cancellation policy",
  "/contact": "Contact us", "/guidelines": "App guidelines", "/pricing": "Pricing", "/delete-account": "Delete your account",
};

/** Public policy pages required by Google Play and Cashfree. */
export default function PolicyPage() {
  const pathname = useLocation().pathname.replace(/(.)\/+$/, "$1");
  const info = usePublicInfo();
  const b = info.data?.business ?? {};
  const p = info.data?.pricing;
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card"><div className="mx-auto flex max-w-3xl items-center justify-between p-4"><Link to="/"><Logo /></Link><Link to="/login" className="text-sm font-semibold text-primary">Sign in</Link></div></header>
      <main className="mx-auto max-w-3xl space-y-5 p-4 pb-16">
        <h1 className="text-2xl font-extrabold">{TITLES[pathname] ?? "Waterdrop"}</h1>
        {info.isLoading || !p ? <LoadingState rows={4} /> : (
          pathname === "/privacy" ? <Privacy b={b} /> : pathname === "/terms" ? <Terms b={b} /> : pathname === "/refund" ? <Refund b={b} />
            : pathname === "/contact" ? <Contact b={b} /> : pathname === "/pricing" ? <Pricing /> : pathname === "/guidelines" ? <Guidelines b={b} /> : <DeleteAccountPage />
        )}
        {info.data && pathname !== "/contact" && pathname !== "/delete-account" && <p className="text-xs text-muted-foreground">Last updated {formatDate(info.data.updated_at)}.</p>}
      </main>
      <PolicyFooter />
    </div>
  );
}

export function PolicyFooter() {
  return (
    <footer className="border-t bg-card">
      <nav className="mx-auto flex max-w-3xl flex-wrap justify-center gap-x-4 gap-y-2 p-4 text-sm text-muted-foreground" aria-label="Policies">
        {POLICY_LINKS.map(([to, label]) => <Link key={to} to={to} className="hover:text-primary hover:underline">{label}</Link>)}
        <Link to="/delete-account" className="hover:text-primary hover:underline">Delete account</Link>
        <Link to="/guide" className="hover:text-primary hover:underline">App guide</Link>
      </nav>
    </footer>
  );
}
