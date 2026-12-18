import { App } from "@capacitor/app";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Sparkles } from "lucide-react";
import * as React from "react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatSize, startPlayUpdate, useAppUpdateCheck } from "@/lib/appUpdate";
import { isNativeApp, openExternal } from "@/lib/native";
import { setOverlay } from "@/lib/overlayBus";
import { tr } from "@/i18n";

export const SHOW_UPDATE_EVENT = "wd:show-update";
/** Back after this long in the background counts as opening the app again: ask again. */
const REOPEN_MS = 30 * 60 * 1000;

/** Shows the update dialog again now (used by "Check for updates"). */
export function showUpdatePromptAgain() {
  window.dispatchEvent(new Event(SHOW_UPDATE_EVENT));
}

/**
 * "Update available" in the Android app, every time the app is opened while an update is out.
 * "Later" hides it only until the next open. A required update blocks the app.
 * Play installs update through Google Play's own screen; website installs download the APK.
 */
export function UpdatePrompt() {
  const { data, refetch } = useAppUpdateCheck();
  const qc = useQueryClient();
  const [later, setLater] = React.useState(false);
  React.useEffect(() => {
    const show = () => setLater(false);
    window.addEventListener(SHOW_UPDATE_EVENT, show);
    if (!isNativeApp) return () => window.removeEventListener(SHOW_UPDATE_EVENT, show);
    let hiddenAt = 0;
    const h = App.addListener("appStateChange", ({ isActive }) => {
      if (!isActive) { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt >= REOPEN_MS) { setLater(false); qc.invalidateQueries({ queryKey: ["app-update-check"] }); }
      else refetch();
    });
    return () => { window.removeEventListener(SHOW_UPDATE_EVENT, show); h.then((x) => x.remove()).catch(() => {}); };
  }, [qc, refetch]);

  const latest = data?.latest ?? null;
  const showing = Boolean(latest && (data?.required || !later));
  // The permissions screen and page guides wait while this is open.
  React.useEffect(() => { setOverlay("update", showing); return () => setOverlay("update", false); }, [showing]);
  if (!latest || !data || !showing) return null;

  const play = data.source === "play";
  const update = () => (play ? startPlayUpdate(data.immediateAllowed) : openExternal(latest.download_url));
  const size = !play && formatSize(latest.file_size) ? ` (${formatSize(latest.file_size)})` : "";
  const how = play ? tr("Google Play installs it in a moment. Your data stays safe.") : tr("After it downloads, open the file and tap Install. Your data stays safe.");
  const label = play ? tr("Update now") : `${tr("Download update")}${size}`;

  if (data.required) {
    return (
      <div className="safe-top fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-background p-6 text-center">
        <Logo size="lg" />
        <h1 className="text-xl font-bold">{tr("Please update Waterdrop")}</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          {tr("Version")}{" "}{latest.version_name}{" "}{tr("is required to keep using the app. You have")}{" "}{data.installedName}.
        </p>
        {latest.notes && <p className="max-w-sm whitespace-pre-line rounded-xl bg-secondary p-3 text-left text-sm">{latest.notes}</p>}
        <Button size="lg" onClick={update} data-testid="update-now"><Download />{" "}{label}</Button>
        <p className="max-w-xs text-xs text-muted-foreground">{how}</p>
      </div>
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && setLater(true)}>
      <DialogContent title={`${tr("Update available")}${latest.version_name ? `: ${latest.version_name}` : ""}`} description={`${tr("You have version")} ${data.installedName}.`}>
        <div className="flex items-start gap-3 rounded-xl bg-secondary p-3 text-sm">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <p className="whitespace-pre-line">{latest.notes || tr("New features and fixes. Update to get them.")}</p>
        </div>
        <div className="mt-4 grid gap-2">
          <Button size="lg" onClick={() => { update(); setLater(true); }} data-testid="update-now"><Download />{" "}{label}</Button>
          <Button variant="ghost" onClick={() => setLater(true)}>{tr("Later")}</Button>
        </div>
        <p className="mt-3 text-center text-xs text-muted-foreground">{how}</p>
      </DialogContent>
    </Dialog>
  );
}
