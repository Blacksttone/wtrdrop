/**
 * Build-time HTML for the public pages (home + policies), so checkers that don't run JavaScript
 * (payment gateways, search engines) see the real text. The browser replaces it when the app starts.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import Landing from "@/pages/public/Landing";
import PolicyPage from "@/pages/public/Policies";

export const ROUTES = ["/", "/privacy", "/terms", "/refund", "/contact", "/pricing", "/guidelines"];

export function render(path: string, data: { info: unknown; plans: unknown }) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(["public-business-info"], data.info);
  qc.setQueryData(["public-plans"], data.plans);
  qc.setQueryData(["latest-release"], null);
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>{path === "/" ? <Landing /> : <PolicyPage />}</MemoryRouter>
    </QueryClientProvider>,
  );
}
