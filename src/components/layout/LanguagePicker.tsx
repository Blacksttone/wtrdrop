import { Check, Languages } from "lucide-react";
import { SettingsSheet } from "@/components/ui/settings-list";
import { getLang, setLang, useLang, type Lang } from "@/i18n";
import { cn } from "@/lib/utils";

export const LANG_INFO: [Lang, string, string][] = [
  ["ta", "தமிழ்", "Tamil"], ["en", "English", "ஆங்கிலம்"], ["hi", "हिन्दी", "Hindi"], ["te", "తెలుగు", "Telugu"], ["ml", "മലയാളം", "Malayalam"],
];
const LANGS = LANG_INFO;
export const langName = (l: Lang) => LANG_INFO.find((x) => x[0] === l)?.[1] ?? "English";

/** Big buttons: தமிழ் / English / हिन्दी / తెలుగు / മലയാളം. */
export function LanguageButtons({ onDone }: { onDone?: () => void }) {
  const lang = useLang();
  return (
    <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Language / மொழி">
      {LANGS.map(([code, name, sub]) => (
        <button key={code} type="button" role="radio" aria-checked={lang === code}
          onClick={() => { setLang(code); onDone?.(); }}
          className={cn("flex items-center justify-between rounded-xl border-2 p-4 text-left", lang === code ? "border-primary bg-primary/5" : "border-border")}>
          <span><span className="block text-lg font-bold">{name}</span><span className="text-xs text-muted-foreground">{sub}</span></span>
          {lang === code && <Check className="h-5 w-5 text-primary" />}
        </button>
      ))}
    </div>
  );
}

/** Settings row "Language / மொழி". */
export function LanguageRow() {
  return (
    <SettingsSheet icon={Languages} label="Language / மொழி" value={langName(getLang())} title="Language / மொழி">
      {(close) => <LanguageButtons onDone={close} />}
    </SettingsSheet>
  );
}

/** Small "தமிழ் | English" switch for the sign-in pages (other languages: Settings). */
export function LanguageToggle({ className }: { className?: string }) {
  const lang = useLang();
  const shown = LANGS.filter(([c]) => c === "ta" || c === "en" || c === lang);
  return (
    <div className={cn("inline-flex rounded-full border bg-card p-0.5 text-sm", className)} role="radiogroup" aria-label="Language / மொழி">
      {shown.map(([code, name]) => (
        <button key={code} type="button" role="radio" aria-checked={lang === code} onClick={() => setLang(code)}
          className={cn("rounded-full px-3 py-1 font-medium", lang === code ? "bg-primary text-white" : "text-muted-foreground")}>{name}</button>
      ))}
    </div>
  );
}
