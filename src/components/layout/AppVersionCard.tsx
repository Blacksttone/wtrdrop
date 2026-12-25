import { RefreshCw, Smartphone } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { openPlayStore, useAppUpdateCheck } from "@/lib/appUpdate";
import { isNativeApp } from "@/lib/native";
import { showUpdatePromptAgain } from "./UpdatePrompt";
import { isPlayBuild } from "@/lib/distribution";
import { tr } from "@/i18n";

/** Settings row in the Android app: installed version + "Check for updates". */
export function AppVersionCard() {
  const check = useAppUpdateCheck();
  const [busy, setBusy] = React.useState(false);
  if (!isNativeApp) return null;
  const run = async () => {
    setBusy(true);
    try {
      const { data, error } = await check.refetch();
      if (error) throw error;
      if (data?.latest) showUpdatePromptAgain();
      else if (isPlayBuild) await openPlayStore(); // Play may know of an update the app can't see yet
      else toast.success(`You have the latest version (${data?.installedName ?? ""})`);
    } catch {
      toast.error(tr("Could not check for updates. Check your internet and try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <Smartphone className="h-5 w-5 text-primary" />
        <div className="flex-1">
          <p className="text-sm font-semibold">{tr("App version")}{" "}{check.data?.installedName ?? "…"}</p>
          {check.data?.latest && <p className="text-xs font-medium text-primary">{tr("Version")}{" "}{check.data.latest.version_name}{" "}{tr("is available")}</p>}
        </div>
        <Button size="sm" variant="outline" loading={busy} onClick={run}><RefreshCw />{" "}{tr("Check for updates")}</Button>
      </CardContent>
    </Card>
  );
}
