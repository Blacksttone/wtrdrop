import { Trash2 } from "lucide-react";
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { tr } from "@/i18n";

/** "Delete my account" with a typed confirmation. */
export function DeleteAccountCard({ isOwner = false }: { isOwner?: boolean }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("delete-account", { body: { confirm: "DELETE" } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const detail = ctx ? await ctx.json().catch(() => null) : null;
        throw new Error(detail?.error ?? error.message);
      }
      if (!data?.ok) throw new Error(tr("Could not delete the account"));
      toast.success(tr("Your account was deleted."));
      await signOut().catch(() => undefined);
      navigate("/", { replace: true });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="border-red-200">
      <CardContent className="space-y-2 p-4 text-sm">
        <p className="font-semibold text-destructive">{tr("Delete my account")}</p>
        <p className="text-muted-foreground">
          {tr("Removes your name, phone, email and login for good.")}{" "}
          {isOwner ? tr("Your business is hidden and paused. ") : ""}
          {tr("Bills and deliveries already recorded stay with the supplier for their accounts, without your details.")}
        </p>
        <Button variant="outline" className="text-destructive" onClick={() => setOpen(true)}><Trash2 />{" "}{tr("Delete my account")}</Button>
      </CardContent>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent title={tr("Delete your account?")} description={tr("This cannot be undone.")}>
            <div className="space-y-4">
              <Field label={tr("Type DELETE to confirm")} htmlFor="del-confirm"><Input id="del-confirm" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} /></Field>
              <Button variant="destructive" className="w-full" disabled={text.trim() !== "DELETE"} loading={busy} onClick={run}>{tr("Delete my account")}</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}
