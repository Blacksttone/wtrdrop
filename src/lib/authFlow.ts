/**
 * Sign-in helpers that work the same on the website and inside the Android app.
 *  - Google sign-in: in the app it opens a Chrome tab and comes back through the
 *    com.waterdrop.app://auth-callback link (registered in AndroidManifest.xml).
 *  - Email links (confirm / sign-in) also come back through that link in the app,
 *    so tapping the email opens the app already signed in.
 *  - 6-digit email codes let people finish without leaving the app at all.
 */
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { isNativeApp, siteUrl } from "@/lib/native";
import { supabase } from "@/lib/supabase";

export const APP_AUTH_CALLBACK = "com.waterdrop.app://auth-callback";

/** Where email links and Google send people back to after signing in. */
export function authRedirect(next = "/home"): string {
  return isNativeApp ? `${APP_AUTH_CALLBACK}?next=${encodeURIComponent(next)}` : `${siteUrl()}${next}`;
}

export async function signInWithGoogle(next = "/home") {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: authRedirect(next), skipBrowserRedirect: isNativeApp, queryParams: { prompt: "select_account" } },
  });
  if (error) throw error;
  if (isNativeApp && data?.url) await Browser.open({ url: data.url, presentationStyle: "popover" });
}

/** Reads tokens or a code from an auth callback URL and signs in. Returns the "next" path, or null. */
export async function completeAuthFromUrl(rawUrl: string): Promise<string | null> {
  const url = new URL(rawUrl.replace(/^com\.waterdrop\.app:\/\//, "https://app.local/"));
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const next = url.searchParams.get("next") || "/home";
  const errorText = hash.get("error_description") || url.searchParams.get("error_description");
  if (errorText) throw new Error(errorText.replace(/\+/g, " "));
  const access_token = hash.get("access_token");
  const refresh_token = hash.get("refresh_token");
  if (access_token && refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) throw error;
    return next;
  }
  const code = url.searchParams.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return next;
  }
  return null;
}

/** App only: listen for the auth-callback link and finish signing in. */
export function listenForAuthLinks(onSignedIn: (next: string) => void, onError: (message: string) => void): () => void {
  if (!isNativeApp) return () => {};
  const handle = App.addListener("appUrlOpen", async ({ url }) => {
    if (!url.startsWith(APP_AUTH_CALLBACK)) return;
    Browser.close().catch(() => {});
    try {
      const next = await completeAuthFromUrl(url);
      if (next) onSignedIn(next);
    } catch (e) {
      onError((e as Error).message || "Sign-in did not finish. Please try again.");
    }
  });
  return () => { handle.then((h) => h.remove()).catch(() => {}); };
}
