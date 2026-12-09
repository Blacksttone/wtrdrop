import { ChevronRight, type LucideIcon } from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Dialog, DialogContent } from "./dialog";
import { SheetContext } from "./editable-section";
import { tr } from "@/i18n";

/** A titled block of settings rows (phone-settings style). */
export function SettingsGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section>
      {title && <p className="px-1 pb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>}
      <div className="divide-y overflow-hidden rounded-xl border bg-card [&>*:empty]:hidden">{children}</div>
    </section>
  );
}

type RowProps = {
  icon?: LucideIcon; label: React.ReactNode; value?: React.ReactNode; tone?: "default" | "danger" | "warn";
  /** Replaces the icon (e.g. a photo). */ leading?: React.ReactNode;
  /** Small second line under the label. */ sub?: React.ReactNode;
};

function RowInner({ icon: Icon, label, value, tone = "default", leading, sub }: RowProps) {
  return (
    <>
      {leading ?? (Icon && (
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
          tone === "danger" ? "bg-red-50 text-red-600" : tone === "warn" ? "bg-amber-50 text-amber-600" : "bg-primary/10 text-primary")}>
          <Icon className="h-4 w-4" />
        </span>
      ))}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm font-medium", tone === "danger" && "text-red-600")}>{label}</span>
        {sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}
      </span>
      {value != null && value !== "" && <span className="max-w-[45%] shrink-0 truncate text-sm text-muted-foreground">{value}</span>}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </>
  );
}

const rowClass = "flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-secondary/60";

/** A row that goes to another page. */
export function SettingsLink({ to, ...p }: RowProps & { to: string }) {
  return <Link to={to} className={rowClass}><RowInner {...p} /></Link>;
}

/** A row that runs an action. */
export function SettingsButton({ onClick, ...p }: RowProps & { onClick: () => void }) {
  return <button type="button" onClick={onClick} className={rowClass}><RowInner {...p} /></button>;
}

/**
 * A row that opens a bottom sheet. Children can be a node or `(close) => node`.
 * Cards placed directly inside are shown flat (no border) so the sheet stays clean.
 */
export function SettingsSheet({ title, description, children, onOpen, defaultOpen = false, ...p }: RowProps & {
  title?: string; description?: string; onOpen?: () => void; children: React.ReactNode | ((close: () => void) => React.ReactNode);
  /** Open straight away (e.g. from a link like ?receive=1). */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" onClick={() => { onOpen?.(); setOpen(true); }} className={rowClass}><RowInner {...p} /></button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <DialogContent title={title ?? (typeof p.label === "string" ? p.label : tr("Details"))} description={description}>
            <div className="space-y-4 [&>div.border]:border-0 [&>div.border]:bg-transparent [&>div.border]:shadow-none [&>div.border>div]:px-0 [&>div.border>div:first-child]:pt-0">
              <SheetContext.Provider value={{ close }}>
                {typeof children === "function" ? children(close) : children}
              </SheetContext.Provider>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

/** Form body for a sheet: fields, then one Save button. Closes after a successful save. */
export function SheetForm({ children, onSave, saving, close }: {
  children: React.ReactNode; onSave: () => Promise<unknown>; saving?: boolean; close: () => void;
}) {
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      try { await onSave(); close(); } catch { /* error toast already shown; keep the sheet open */ }
    }}>
      {children}
      <Button type="submit" className="w-full" loading={saving}>{tr("Save")}</Button>
    </form>
  );
}
