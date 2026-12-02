import { useQuery } from "@tanstack/react-query";
import { Smartphone, Trash2, Upload } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SettingsGroup, SettingsSheet } from "@/components/ui/settings-list";
import { Field, Input, Switch, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { type AppRelease, formatSize } from "@/lib/appUpdate";
import { errorMessage } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";

export default function AppUpdates() {
  const { session } = useAuth();
  const releases = useQuery({
    queryKey: ["app-releases"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_releases").select("*").order("version_code", { ascending: false });
      if (error) throw error;
      return data as (AppRelease & { file_path: string | null })[];
    },
  });
  const latestCode = releases.data?.[0]?.version_code ?? 0;
  const [file, setFile] = React.useState<File | null>(null);
  const [f, setF] = React.useState({ name: "", code: "", notes: "", mandatory: false });
  const [uploading, setUploading] = React.useState(false);
  const [progress, setProgress] = React.useState("");

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    const code = Number(f.code);
    if (!file) return toast.error("Choose the APK file");
    if (!file.name.toLowerCase().endsWith(".apk")) return toast.error("The file must be an .apk");
    if (!/^\d+(\.\d+){0,3}$/.test(f.name.trim())) return toast.error("Version name looks like 1.0.3");
    if (!(code > latestCode)) return toast.error(`Version code must be higher than ${latestCode}`);
    setUploading(true);
    try {
      const path = `android/waterdrop-${f.name.trim()}-${code}.apk`;
      setProgress(`Uploading ${formatSize(file.size)}…`);
      const up = await supabase.storage.from("app-releases").upload(path, file, {
        upsert: true, contentType: "application/vnd.android.package-archive",
      });
      if (up.error) throw up.error;
      const url = supabase.storage.from("app-releases").getPublicUrl(path).data.publicUrl;
      setProgress("Publishing…");
      const { error } = await supabase.from("app_releases").insert({
        version_code: code, version_name: f.name.trim(), download_url: url, file_path: path, file_size: file.size,
        notes: f.notes.trim() || null, mandatory: f.mandatory, created_by: session?.user.id,
      });
      if (error) throw error;
      toast.success(`Version ${f.name} published. Users will see the update next time they open the app.`);
      setFile(null);
      setF({ name: "", code: "", notes: "", mandatory: false });
      releases.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
      setProgress("");
    }
  }

  const patch = useAction(async (v: { id: string; values: Partial<AppRelease> }) => {
    const { error } = await supabase.from("app_releases").update(v.values).eq("id", v.id);
    if (error) throw error;
  }, { success: "Release updated", invalidate: [["app-releases"]] });
  const remove = useAction(async (r: AppRelease & { file_path: string | null }) => {
    if (r.file_path) await supabase.storage.from("app-releases").remove([r.file_path]);
    const { error } = await supabase.from("app_releases").delete().eq("id", r.id);
    if (error) throw error;
  }, { success: "Release deleted", invalidate: [["app-releases"]] });

  const latest = releases.data?.find((r) => r.published);
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader title="App updates" />
      <SettingsGroup>
        <SettingsSheet icon={Upload} label="Publish a new version" value={latest ? `Now ${latest.version_name}` : undefined}
          description="Use the version name and code given with the APK. The code must always go up.">
            <form onSubmit={publish} className="grid grid-cols-2 gap-3">
              <Field label="APK file" htmlFor="apk" className="col-span-2">
                <label htmlFor="apk" className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed p-3 text-sm hover:bg-secondary">
                  <Upload className="h-4 w-4" /> {file ? `${file.name} (${formatSize(file.size)})` : "Choose .apk file"}
                </label>
                <input id="apk" type="file" accept=".apk,application/vnd.android.package-archive" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </Field>
              <Field label="Version name" htmlFor="vn"><Input id="vn" placeholder="1.0.3" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <Field label="Version code" htmlFor="vc" hint={`Last published: ${latestCode || "none"}`}>
                <Input id="vc" type="number" min={latestCode + 1} placeholder={String(latestCode + 1)} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
              </Field>
              <Field label="What's new (shown to users)" htmlFor="vnotes" className="col-span-2">
                <Textarea id="vnotes" maxLength={1000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="• QR scan&#10;• Bug fixes" />
              </Field>
              <div className="flex items-center justify-between col-span-2 rounded-xl bg-secondary p-3">
                <div>
                  <p className="text-sm font-semibold">Compulsory update</p>
                  <p className="text-xs text-muted-foreground">Older versions cannot be used until they update. Use only for important fixes.</p>
                </div>
                <Switch id="mand" label="Compulsory update" checked={f.mandatory} onChange={(v) => setF({ ...f, mandatory: v })} />
              </div>
              <Button type="submit" className="col-span-2" loading={uploading}>{uploading ? progress : "Upload & publish"}</Button>
            </form>
        </SettingsSheet>
      </SettingsGroup>
      {releases.isLoading ? <LoadingState rows={2} /> : releases.error ? <ErrorState error={releases.error} onRetry={releases.refetch} /> : !releases.data?.length ? (
        <EmptyState icon={Smartphone} title="No versions published yet" description="Upload the APK you installed so the website download button and update checks work." />
      ) : (
        <SettingsGroup title="Versions">
          {releases.data.map((r, i) => (
            <SettingsSheet key={r.id} title={`Version ${r.version_name}`} icon={Smartphone} tone={r.published ? "default" : "warn"}
              label={`Version ${r.version_name}`} sub={`${formatDateTime(r.created_at)} · ${formatSize(r.file_size)}`}
              value={i === 0 && r.published ? <Badge variant="success">Latest</Badge> : !r.published ? <Badge variant="muted">Hidden</Badge> : r.mandatory ? <Badge variant="danger">Compulsory</Badge> : undefined}>
              <div className="space-y-3 text-sm">
                <p className="text-xs text-muted-foreground">Code {r.version_code}{r.mandatory ? " · compulsory" : ""}</p>
                {r.notes && <p className="whitespace-pre-line">{r.notes}</p>}
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" asChild><a href={r.download_url}>Download</a></Button>
                  <Button variant="outline" onClick={() => patch.mutate({ id: r.id, values: { published: !r.published } })}>{r.published ? "Hide" : "Publish"}</Button>
                  <Button variant="outline" onClick={() => patch.mutate({ id: r.id, values: { mandatory: !r.mandatory } })}>{r.mandatory ? "Make optional" : "Make compulsory"}</Button>
                  <Button variant="destructive" onClick={() => { if (confirm(`Delete version ${r.version_name}?`)) remove.mutate(r); }}><Trash2 /> Delete</Button>
                </div>
              </div>
            </SettingsSheet>
          ))}
        </SettingsGroup>
      )}
    </div>
  );
}
