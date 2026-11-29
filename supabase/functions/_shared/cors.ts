// Functions check the caller (login token, cron secret or webhook signature), so any origin may call:
// the website, www, and the Android app (whose origin is https://localhost).
const ALLOWED_ORIGIN = Deno.env.get("CORS_ORIGIN") ?? "*";

/** Public website used in links (emails, WhatsApp, payment return pages). */
export const siteUrl = () => (Deno.env.get("SITE_URL") ?? "https://wrtdrops.com").replace(/\/$/, "");

export const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
