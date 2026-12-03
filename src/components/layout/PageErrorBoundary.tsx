import * as React from "react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { tr } from "@/i18n";

class Boundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error("Page crashed:", error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-xl border bg-card p-6 text-center">
        <p className="text-lg font-semibold">{tr("Something went wrong on this page")}</p>
        <p className="text-sm text-muted-foreground">{tr("Please try again. If it keeps happening, tell us what you tapped.")}</p>
        <Button onClick={() => window.location.reload()}>{tr("Reload")}</Button>
      </div>
    );
  }
}

/** Shows a friendly message instead of a blank screen when a page crashes; resets when you move to another page. */
export function PageErrorBoundary({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return <Boundary key={pathname}>{children}</Boundary>;
}
