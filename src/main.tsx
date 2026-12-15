import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import App from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import "./index.css";
import { applyLook } from "./lib/look";
import { syncPopupPrefs } from "./lib/popup";
import { getLang } from "./i18n";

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
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
          <Toaster richColors position="top-center" closeButton />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
