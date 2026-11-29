// Deletes the signed-in person's account (Google Play account-deletion requirement).
//   POST /delete-account  { confirm: "DELETE" }  with the user's Authorization header.
// Personal data is removed by anonymize_account(); the login is then deleted (soft delete:
// the auth row is kept but anonymised so bill and delivery records stay consistent).
import { adminClient, userClient } from "../_shared/supabase.ts";

// The JWT is the protection here; any origin may call (website and the Android app).
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const auth = req.headers.get("Authorization") ?? "";
  const { data: who } = await userClient(auth).auth.getUser();
  const user = who?.user;
  if (!user) return json({ error: "Please sign in again, then delete your account." }, 401);
  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== "DELETE") return json({ error: "Type DELETE to confirm." }, 400);

  const db = adminClient();
  const { data, error } = await db.rpc("anonymize_account", { p_user_id: user.id });
  if (error) return json({ error: `Could not delete: ${error.message}` }, 500);
  const del = await db.auth.admin.deleteUser(user.id, true);
  if (del.error) return json({ error: `Data removed, but the login could not be closed: ${del.error.message}` }, 500);
  return json({ ok: true, ...data });
});
