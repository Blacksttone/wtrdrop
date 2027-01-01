import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Droplets, ExternalLink, Star } from "lucide-react";
import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { EditableSection } from "@/components/ui/editable-section";
import { Field, Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { openExternal } from "@/lib/native";
import { rpc } from "@/lib/supabase";
import { tr } from "@/i18n";

export interface WaterQuality {
  tds_ppm?: number; tested_on?: string; bis_license?: string; fssai_license?: string; source?: string; process?: string; report_url?: string;
}
interface SupplierQuality { business_name: string; verified?: boolean; quality: WaterQuality; rating: { average: number | null; ratings: number; open_complaints: number } | null }

/** TDS guide for drinking water (BIS IS 10500: up to 500 mg/L acceptable). */
export function tdsLabel(ppm: number) {
  if (ppm < 50) return "very low minerals";
  if (ppm <= 150) return "excellent";
  if (ppm <= 300) return "good";
  if (ppm <= 500) return "acceptable";
  return "high";
}

export function useSupplierQuality(customerId: string) {
  return useQuery({ queryKey: ["supplier-quality", customerId], queryFn: () => rpc<SupplierQuality>("my_supplier_quality", { p_customer_id: customerId }) });
}

/** One quiet line: rating, TDS and licences (used in the customer's home list). */
export function QualityLine({ customerId }: { customerId: string }) {
  const d = useSupplierQuality(customerId).data;
  if (!d) return null;
  const w = d.quality ?? {};
  const r = d.rating;
  const parts: React.ReactNode[] = [];
  if (r?.average != null && r.ratings > 0) parts.push(<span key="r" className="inline-flex items-center gap-0.5"><Star className="h-3 w-3 fill-amber-400 text-amber-400" />{r.average}</span>);
  if (w.tds_ppm != null) parts.push(<span key="t">{tr("TDS")}{" "}{w.tds_ppm}</span>);
  if (w.bis_license) parts.push(<span key="b">{tr("BIS")}{" ✓"}</span>);
  if (w.fssai_license) parts.push(<span key="f">{tr("FSSAI")}{" ✓"}</span>);
  if (w.report_url) parts.push(<button key="l" type="button" className="font-semibold text-primary" onClick={(e) => { e.preventDefault(); openExternal(w.report_url!); }}>{tr("Lab report")}</button>);
  if (!parts.length) return null;
  return <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">{parts.map((x, i) => <React.Fragment key={i}>{i > 0 && <span aria-hidden>·</span>}{x}</React.Fragment>)}</p>;
}

/** Customer: what their supplier says about the water, plus the supplier's rating. */
export function WaterQualityCard({ customerId }: { customerId: string }) {
  const q = useSupplierQuality(customerId);
  const d = q.data;
  if (!d) return null;
  const w = d.quality ?? {};
  const has = Object.keys(w).length > 0;
  const r = d.rating;
  if (!has && !r?.ratings && !d.verified) return null;
  return (
    <Card>
      <CardContent className="space-y-2 p-4 text-sm">
        <div className="flex items-center gap-2">
          <Droplets className="h-5 w-5 text-primary" />
          <p className="flex-1 font-semibold">{tr("Your water ·")}{" "}{d.business_name}{d.verified && <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-sky-100 px-1.5 py-0.5 align-middle text-[10px] font-bold text-sky-700"><BadgeCheck className="h-3 w-3" />{" "}{tr("Verified")}</span>}</p>
          {r?.average != null && r.ratings > 0 && (
            <span className="inline-flex items-center gap-1 font-semibold"><Star className="h-4 w-4 fill-amber-400 text-amber-400" />{r.average} <span className="text-xs font-normal text-muted-foreground">({r.ratings})</span></span>
          )}
        </div>
        {w.tds_ppm != null && <p>{tr("TDS")}{" "}<b>{w.tds_ppm}{" "}{tr("ppm")}</b> · {tdsLabel(w.tds_ppm)}{w.tested_on ? ` · tested ${formatDate(w.tested_on)}` : ""}</p>}
        {(w.bis_license || w.fssai_license) && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {w.bis_license && <span className="inline-flex items-center gap-1"><BadgeCheck className="h-4 w-4 text-stock-ok" />{tr("BIS")}{" "}{w.bis_license}</span>}
            {w.fssai_license && <span className="inline-flex items-center gap-1"><BadgeCheck className="h-4 w-4 text-stock-ok" />{tr("FSSAI")}{" "}{w.fssai_license}</span>}
          </p>
        )}
        {(w.source || w.process) && <p className="text-muted-foreground">{[w.source, w.process].filter(Boolean).join(" · ")}</p>}
        {w.report_url && (
          <button type="button" className="inline-flex items-center gap-1 font-semibold text-primary underline" onClick={() => openExternal(w.report_url!)}>
            <ExternalLink className="h-4 w-4" />{" "}{tr("Lab report")}
          </button>
        )}
      </CardContent>
    </Card>
  );
}

/** Supplier owner: edit the water quality details customers see. */
export function WaterQualityEditor({ value }: { value: WaterQuality }) {
  const qc = useQueryClient();
  const init = () => ({
    tds_ppm: value.tds_ppm == null ? "" : String(value.tds_ppm), tested_on: value.tested_on ?? "", bis_license: value.bis_license ?? "",
    fssai_license: value.fssai_license ?? "", source: value.source ?? "", process: value.process ?? "", report_url: value.report_url ?? "",
  });
  const [f, setF] = React.useState(init);
  const save = useAction(() => rpc("set_water_quality", { p: f }), { success: tr("Water quality saved"), onSuccess: () => qc.invalidateQueries() });
  const set = (k: keyof ReturnType<typeof init>) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <EditableSection title={tr("Water quality")} description={tr("Shown to your customers in their app. Builds trust.")} onSave={() => save.mutateAsync(undefined)} onCancel={() => setF(init())} saving={save.isPending}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tr("TDS (ppm)")} htmlFor="tds" hint={tr("From your last test")}><Input id="tds" type="number" inputMode="numeric" min={0} max={2000} value={f.tds_ppm} onChange={set("tds_ppm")} /></Field>
        <Field label={tr("Tested on")} htmlFor="tdt"><Input id="tdt" type="date" value={f.tested_on} onChange={set("tested_on")} /></Field>
        <Field label={tr("BIS licence no.")} htmlFor="bis"><Input id="bis" maxLength={60} placeholder={tr("e.g. CM/L-1234567")} value={f.bis_license} onChange={set("bis_license")} /></Field>
        <Field label={tr("FSSAI licence no.")} htmlFor="fss"><Input id="fss" maxLength={60} value={f.fssai_license} onChange={set("fssai_license")} /></Field>
        <Field label={tr("Water source")} htmlFor="src"><Input id="src" maxLength={200} placeholder={tr("e.g. Borewell, Anna Nagar plant")} value={f.source} onChange={set("source")} /></Field>
        <Field label={tr("Purification")} htmlFor="prc"><Input id="prc" maxLength={300} placeholder={tr("e.g. RO + UV + Ozone")} value={f.process} onChange={set("process")} /></Field>
        <Field label={tr("Lab report link (optional)")} htmlFor="rep" className="sm:col-span-2" hint={tr("A https:// link to a photo or PDF of the report")}><Input id="rep" type="url" placeholder="https://" value={f.report_url} onChange={set("report_url")} /></Field>
      </div>
    </EditableSection>
  );
}
