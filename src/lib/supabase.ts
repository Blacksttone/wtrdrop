import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { createClient, type SupportedStorage } from "@supabase/supabase-js";

/**
 * URLs and API keys are plain ASCII. Values pasted into a hosting dashboard can carry
 * invisible or "smart" characters (zero-width spaces, curly quotes, newlines) that make
 * every request fail with "String contains non ISO-8859-1 code point"; drop them.
 */
export function cleanConfigValue(v: string | undefined): string | undefined {
  const cleaned = v?.replace(/[^\x21-\x7e]/g, "").replace(/^["'`]+|["'`]+$/g, "");
  return cleaned || undefined;
}

const url = cleanConfigValue(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const anonKey = cleanConfigValue(import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);

export const isSupabaseConfigured = Boolean(url && anonKey);

// Only the public anon key is ever used in the browser. Privileged work
// happens in Postgres SECURITY DEFINER functions and Edge Functions.
// In the Android app the session is kept in native Preferences (SharedPreferences),
// which survives app restarts and is never cleared like WebView storage can be.
const nativeStorage: SupportedStorage = {
  getItem: async (key) => (await Preferences.get({ key })).value,
  setItem: async (key, value) => {
    await Preferences.set({ key, value });
  },
  removeItem: async (key) => {
    await Preferences.remove({ key });
  },
};

export const supabase = createClient(url ?? "http://localhost:54321", anonKey ?? "public-anon-key", {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: !Capacitor.isNativePlatform(),
    storage: Capacitor.isNativePlatform() ? nativeStorage : undefined,
  },
});

/** Calls a Postgres RPC and throws on error so React Query can handle it. */
export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Public auth settings (which sign-in providers are switched on). */
export async function authProviders(): Promise<Record<string, boolean>> {
  if (!url || !anonKey) return {};
  const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
  if (!r.ok) return {};
  return ((await r.json()) as { external?: Record<string, boolean> }).external ?? {};
}
