import { QueryClient } from "@tanstack/react-query";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { CACHE_KEY } from "./lib/offline";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import App from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import "./index.css";
import { applyLook } from "./lib/look";
import { syncPopupPrefs } from "./lib/popup";
import { getLang, startScreenTranslation } from "./i18n";
import { Capacitor } from "@capacitor/core";

// In the Android app the screens must not pinch-zoom (the website still can, for people who need bigger text).
if (Capacitor.isNativePlatform()) {
  document.querySelector('meta[name="viewport"]')?.setAttribute("content", "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover");
  document.documentElement.style.touchAction = "pan-x pan-y";
}

applyLook(); // boy (blue) or girl (pink) look, picked on first open
syncPopupPrefs({ lang: getLang() });
window.addEventListener("wd-lang-native", (e) => syncPopupPrefs({ lang: (e as CustomEvent<string>).detail }));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, err) => count < 2 && !String((err as { code?: string })?.code ?? "").startsWith("42"),
      refetchOnWindowFocus: true,
    },
    // Saves always run: offline ones are kept on the phone by the app (offline mode), not paused.
    mutations: { networkMode: "always" },
  },
});

// Offline mode: the lists delivery staff need (customers, orders, route, team) are kept on the
// phone for a day, so the app still opens and shows them without network. Cleared on sign-out.
const KEEP = new Set(["supplier-customers", "orders", "qr-verified", "supplier-team", "supplier-today", "products"]);
const persister = createSyncStoragePersister({ storage: typeof window !== "undefined" ? window.localStorage : undefined, key: CACHE_KEY, throttleTime: 2000 });

// Load the chosen language's words before the first screen (no flash of English).
startScreenTranslation().finally(() => createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={{
      persister, maxAge: 24 * 3600 * 1000, buster: "v2",
      dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.status === "success" && KEEP.has(String(q.queryKey[0])) },
    }}>
      <BrowserRouter>
        <AuthProvider>
          <App />
          <Toaster richColors position="top-center" closeButton />
        </AuthProvider>
      </BrowserRouter>
    </PersistQueryClientProvider>
  </StrictMode>,
));
