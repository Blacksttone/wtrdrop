import { useQueryClient } from "@tanstack/react-query";
import { Camera, Pencil } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { tr } from "@/i18n";

/** Opens a photo for drawing. Some phones' WebViews lack createImageBitmap for camera photos, so fall back to <img>. */
async function loadImage(file: File): Promise<{ img: CanvasImageSource; w: number; h: number; done: () => void }> {
  try {
    const bmp = await createImageBitmap(file);
    return { img: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    return { img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  }
}

/** Shrinks a photo to a small square JPEG (keeps uploads tiny and fast). */
async function squareJpeg(file: File, size = 384): Promise<Blob> {
  const { img, w, h, done } = await loadImage(file);
  const side = Math.min(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  canvas.getContext("2d")!.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
  done();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(tr("Could not read this photo. Try another one.")))), "image/jpeg", 0.85));
}

/** The signed-in person's round photo with name; tap to add or change the photo. */
export function ProfilePhoto({ name, subtitle }: { name: string; subtitle?: React.ReactNode }) {
  const { profile, session, refresh } = useAuth();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const photo = profile?.avatar_url ?? null;

  const qc = useQueryClient();
  const setPhoto = async (url: string | null) => {
    const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", profile!.id);
    if (error) throw error;
    await refresh();
    qc.invalidateQueries({ queryKey: ["supplier-customers"] });
  };
  const upload = async (file: File) => {
    if (file.type && !file.type.startsWith("image/")) return toast.error(tr("Choose a photo"));
    if (!session) return toast.error(tr("Please sign in again"));
    setBusy(true);
    try {
      const blob = await squareJpeg(file);
      const path = `${session.user.id}/avatar-${Date.now()}.jpg`;
      const { error } = await supabase.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: true });
      if (error) throw error;
      await setPhoto(supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
      toast.success(tr("Photo saved"));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4 px-1">
      <button type="button" data-tour="photo" className="relative shrink-0" onClick={() => input.current?.click()} disabled={busy}
        aria-label={photo ? tr("Change profile photo") : tr("Add profile photo")}>
        <Avatar name={name || "?"} src={photo} className={busy ? "h-16 w-16 animate-pulse text-xl" : "h-16 w-16 text-xl"} />
        <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-background bg-primary text-white">
          <Camera className="h-3 w-3" />
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => setEditing(true)} className="flex max-w-full items-center gap-1.5 text-left" aria-label={tr("Edit name and mobile")}>
          <span className="truncate text-lg font-bold">{name}</span><Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
        {subtitle && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
        {photo ? (
          <button type="button" className="text-xs text-muted-foreground underline" disabled={busy}
            onClick={async () => { try { await setPhoto(null); toast.success(tr("Photo removed")); } catch (e) { toast.error(errorMessage(e)); } }}>
            {tr("Remove photo")}
          </button>
        ) : <p className="text-xs text-primary">{tr("Tap the circle to add your photo")}</p>}
      </div>
      {editing && <EditProfileDialog onClose={() => setEditing(false)} />}
      <input ref={input} type="file" accept="image/*" className="sr-only" aria-label={tr("Profile photo")}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
    </div>
  );
}

/** Change your own name and mobile number (shown to your supplier / customers and on your QR). */
export function EditProfileDialog({ onClose }: { onClose: () => void }) {
  const { profile, refresh } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = React.useState(profile?.full_name ?? "");
  const [phone, setPhone] = React.useState(profile?.phone ?? "");
  const [saving, setSaving] = React.useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim(), ph = phone.trim();
    if (n.length < 2) return toast.error(tr("Enter your name"));
    if (ph && !/^\+?[0-9 ]{7,16}$/.test(ph)) return toast.error(tr("Enter a valid mobile number (digits only)"));
    setSaving(true);
    try {
      const { error } = await supabase.from("profiles").update({ full_name: n, phone: ph || null }).eq("id", profile!.id);
      if (error) throw error;
      await refresh();
      qc.invalidateQueries();
      toast.success(tr("Profile updated"));
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={tr("Edit profile")}>
        <form className="space-y-4" onSubmit={save}>
          <Field label={tr("Your name")} htmlFor="pf-name"><Input id="pf-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={tr("Mobile number")} htmlFor="pf-phone"><Input id="pf-phone" type="tel" inputMode="tel" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          {profile?.email && <p className="text-xs text-muted-foreground">{tr("Signed in as")}{" "}{profile.email}</p>}
          <Button type="submit" className="w-full" loading={saving}>{tr("Save")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
