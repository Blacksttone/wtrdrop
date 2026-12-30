import { App } from "@capacitor/app";
import { AppUpdate, AppUpdateAvailability } from "@capawesome/capacitor-app-update";
import { useQuery } from "@tanstack/react-query";
import { isNativeApp } from "./native";
import { supabase } from "./supabase";
import { isPlayBuild } from "./distribution";

export interface AppRelease {
  id: string;
  version_code: number;
  version_name: string;
  download_url: string;
  file_size: number | null;
  notes: string | null;
  mandatory: boolean;
  published: boolean;
  created_at: string;
}

export async function fetchLatestRelease(): Promise<AppRelease | null> {
  const { data, error } = await supabase.rpc("latest_app_release", { p_platform: "android" });
  if (error) throw error;
  const r = data as AppRelease | null;
  return r && r.id ? r : null;
}

/** Latest published APK (used by the website download button). */
export const useLatestRelease = () =>
  useQuery({ queryKey: ["latest-release"], queryFn: fetchLatestRelease, staleTime: 10 * 60_000, retry: false });

export type UpdateCheck = {
  /** "play": installed from Google Play, update through Play. "apk": installed from our website APK. */
  source: "play" | "apk";
  installed: number;
  installedName: string;
  latest: AppRelease | null;
  required: boolean;
  /** Play: the in-app update screen can run right here. */
  immediateAllowed?: boolean;
};

/** Play's view of this install, or null when the app was not installed from Google Play. */
async function playUpdateInfo() {
  try { return await AppUpdate.getAppUpdateInfo(); } catch { return null; }
}

/**
 * In the Android app: is a newer version out, and must the user install it?
 * Play installs ask Google Play (our own APK is signed differently and can't replace a Play install);
 * website installs compare with the APK we publish.
 */
export function useAppUpdateCheck() {
  return useQuery<UpdateCheck>({
    queryKey: ["app-update-check"],
    enabled: isNativeApp,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async () => {
      const info = await App.getInfo();
      const installed = Number(info.build) || 0;
      const required = async () => Boolean((await supabase.rpc("app_update_required", { p_platform: "android", p_installed_version_code: installed })).data);
      const play = await playUpdateInfo();
      if (play) {
        const available = play.updateAvailability === AppUpdateAvailability.UPDATE_AVAILABLE || play.updateAvailability === AppUpdateAvailability.UPDATE_IN_PROGRESS;
        if (!available) return { source: "play", installed, installedName: info.version, latest: null, required: false };
        const code = Number(play.availableVersionCode) || installed + 1;
        const ours = await fetchLatestRelease().catch(() => null);
        const latest: AppRelease = {
          id: `play-${code}`, version_code: code, // Play gives only the version number; our own name is used only when it is the same build.
          version_name: play.availableVersionName || (ours && ours.version_code === code ? ours.version_name : ""),
          download_url: "", file_size: null, notes: ours && ours.version_code === code ? ours.notes : null,
          mandatory: false, published: true, created_at: "",
        };
        return { source: "play", installed, installedName: info.version, latest, required: await required(), immediateAllowed: play.immediateUpdateAllowed !== false };
      }
      // Play Store build: updates come only through Google Play (Play policy), never our APK link.
      if (isPlayBuild) return { source: "play", installed, installedName: info.version, latest: null, required: false };
      const latest = await fetchLatestRelease();
      if (!latest || latest.version_code <= installed) return { source: "apk", installed, installedName: info.version, latest: null, required: false };
      return { source: "apk", installed, installedName: info.version, latest, required: await required() };
    },
  });
}

/** Opens Waterdrop in the Google Play Store app (not the browser). */
export async function openPlayStore() {
  try { await AppUpdate.openAppStore(); return; } catch { /* Play Store app missing: try the market link */ }
  try { window.location.href = "market://details?id=com.waterdrop.app"; return; } catch { /* last resort below */ }
  window.open("https://play.google.com/store/apps/details?id=com.waterdrop.app", "_blank");
}

/** Play install: run Google Play's update screen (or open the store page if that isn't allowed). */
export async function startPlayUpdate(immediateAllowed?: boolean) {
  if (immediateAllowed !== false) {
    try { await AppUpdate.performImmediateUpdate(); return; } catch { /* fall through to the store page */ }
  }
  await openPlayStore();
}

export const formatSize = (bytes: number | null | undefined) => (bytes ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : "");
