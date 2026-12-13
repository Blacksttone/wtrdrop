// Firebase Cloud Messaging (HTTP v1) with a Google service account.
// The service-account JSON lives only in the FCM_SERVICE_ACCOUNT Edge Function secret.

export interface ServiceAccount { project_id: string; client_email: string; private_key: string; token_uri?: string }

export function readServiceAccount(raw: string | undefined | null): ServiceAccount | null {
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw);
    return sa?.project_id && sa?.client_email && sa?.private_key ? sa : null;
  } catch {
    return null;
  }
}

const b64url = (bytes: Uint8Array | string) => {
  const bin = typeof bytes === "string" ? bytes : String.fromCharCode(...bytes);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

/** RS256-signed JWT assertion for Google's OAuth token endpoint. */
export async function signServiceJwt(sa: ServiceAccount, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: sa.token_uri ?? "https://oauth2.googleapis.com/token", iat: nowSec, exp: nowSec + 3600,
  }));
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`)));
  return `${header}.${claims}.${b64url(sig)}`;
}

let cached: { token: string; exp: number } | null = null;
export async function accessToken(sa: ServiceAccount): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const res = await fetch(sa.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: await signServiceJwt(sa) }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error(`google oauth failed: ${res.status} ${data.error ?? ""}`);
  cached = { token: data.access_token, exp: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
  return cached.token;
}

/** Things that need the person to act now: loud channel, pops up on screen and shows on the lock screen. */
export const URGENT_TYPES = ["new_order", "account", "payment_submitted", "critical_stock", "delivery_confirmation_required"];

/** Android channel: orders/requests/delivery confirmations ring loudly; everything else is normal. */
export function channelFor(type: string, severity: string) {
  if (URGENT_TYPES.includes(type) || severity === "critical") return "orders";
  return "general";
}

export function buildMessage(token: string, n: { title: string; message: string; link: string | null; notification_type: string; severity: string }) {
  return {
    message: {
      token,
      notification: { title: n.title, body: n.message },
      data: { link: n.link ?? "", type: n.notification_type },
      android: {
        priority: "HIGH",
        notification: {
          channel_id: channelFor(n.notification_type, n.severity), sound: "default", default_vibrate_timings: true,
          // Show on the lock screen; urgent ones pop up over other apps (heads-up).
          visibility: "PUBLIC",
          notification_priority: channelFor(n.notification_type, n.severity) === "orders" ? "PRIORITY_MAX" : "PRIORITY_DEFAULT",
        },
      },
    },
  };
}

/** Types that open the full-screen pop-up on phones that support it. */
export const POPUP_TYPES = ["delivery_confirmation_required"];

/**
 * Data-only message: the app shows a small pop-up notification with Confirm / Later buttons
 * (app 1.0.74+; older versions show their own pop-up). Only for app versions that can draw it.
 */
export function buildPopupMessage(token: string, n: { title: string; message: string; link: string | null; notification_type: string },
  confirm?: { token: string; quantity: number; url: string; apikey: string } | null) {
  // With `confirm`, the notification gets a "Confirm N cans" button that confirms without opening the app.
  const extra: Record<string, string> = confirm
    ? { confirm_token: confirm.token, confirm_qty: String(confirm.quantity), confirm_url: confirm.url, confirm_key: confirm.apikey }
    : {};
  return {
    message: {
      token,
      data: { popup: "1", title: n.title, body: n.message, link: n.link ?? "", type: n.notification_type, ...extra },
      android: { priority: "HIGH", ttl: "86400s" },
    },
  };
}

/** Sends to one device. Returns "ok", "invalid" (token should be deleted) or throws. */
export async function sendPush(sa: ServiceAccount, message: { message: unknown }): Promise<"ok" | "invalid"> {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST", headers: { Authorization: `Bearer ${await accessToken(sa)}`, "Content-Type": "application/json" },
    body: JSON.stringify(message),
  });
  if (res.ok) return "ok";
  const body = await res.text();
  // Token from another Firebase project (e.g. after switching projects) or app uninstalled: drop it.
  if (res.status === 404 || /UNREGISTERED|registration-token-not-registered|SENDER_ID_MISMATCH/.test(body)
      || (res.status === 400 && /INVALID_ARGUMENT/.test(body) && /token/i.test(body))) return "invalid";
  throw new Error(`fcm ${res.status}: ${body.replace(/\s+/g, " ").slice(0, 450)}`);
}
