import { Camera } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import { Avatar } from "@/components/ui/avatar";
import { errorMessage } from "@/lib/errors";
import { supabase } from "@/lib/supabase";

/** Shrinks a photo to a small square JPEG (keeps uploads tiny and fast). */
async function squareJpeg(file: File, size = 384): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  canvas.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  bmp.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read this photo"))), "image/jpeg", 0.85));
}

/** The signed-in person's round photo with name; tap to add or change the photo. */
export function ProfilePhoto({ name, subtitle }: { name: string; subtitle?: React.ReactNode }) {
  const { profile, session, refresh } = useAuth();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const photo = profile?.avatar_url ?? null;

  const setPhoto = async (url: string | null) => {
    const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", profile!.id);
    if (error) throw error;
    await refresh();
  };
  const upload = async (file: File) => {
    if (!file.type.startsWith("image/")) return toast.error("Choose a photo");
    setBusy(true);
    try {
      const blob = await squareJpeg(file);
      const path = `${session!.user.id}/avatar-${Date.now()}.jpg`;
      const { error } = await supabase.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: true });
      if (error) throw error;
      await setPhoto(supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl);
      toast.success("Photo saved");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4 px-1">
      <button type="button" data-tour="photo" className="relative shrink-0" onClick={() => input.current?.click()} disabled={busy}
        aria-label={photo ? "Change profile photo" : "Add profile photo"}>
        <Avatar name={name || "?"} src={photo} className={busy ? "h-16 w-16 animate-pulse text-xl" : "h-16 w-16 text-xl"} />
        <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-background bg-primary text-white">
          <Camera className="h-3 w-3" />
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-bold">{name}</p>
        {subtitle && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
        {photo ? (
          <button type="button" className="text-xs text-muted-foreground underline" disabled={busy}
            onClick={async () => { try { await setPhoto(null); toast.success("Photo removed"); } catch (e) { toast.error(errorMessage(e)); } }}>
            Remove photo
          </button>
        ) : <p className="text-xs text-primary">Tap the circle to add your photo</p>}
      </div>
      <input ref={input} type="file" accept="image/*" className="sr-only" aria-label="Profile photo"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
    </div>
  );
}
