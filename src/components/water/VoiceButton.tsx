import { Mic } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { listenOnce, voiceAvailable } from "@/lib/voice";
import { cn } from "@/lib/utils";
import { getLang, tr } from "@/i18n";

/** Mic button: tap, say a name, the text goes into the search box. Hidden where the phone can't listen. */
export function VoiceButton({ onText, className }: { onText: (t: string) => void; className?: string }) {
  const [ok, setOk] = React.useState(false);
  const [listening, setListening] = React.useState(false);
  React.useEffect(() => { voiceAvailable().then(setOk).catch(() => setOk(false)); }, []);
  if (!ok) return null;
  const go = async () => {
    setListening(true);
    try {
      const said = await listenOnce(getLang() === "ta" ? "ta-IN" : "en-IN");
      if (said) onText(said.replace(/[.,!?।]+$/u, "").trim()); else toast(tr("Didn't catch that. Try again."));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setListening(false);
    }
  };
  return (
    <button type="button" aria-label={tr("Search by voice")} data-testid="voice-search" onMouseDown={(e) => e.preventDefault()} onClick={go}
      className={cn("rounded-full p-2 text-primary hover:bg-primary/10", listening && "animate-pulse bg-primary/15", className)}>
      <Mic className="h-5 w-5" />
    </button>
  );
}
