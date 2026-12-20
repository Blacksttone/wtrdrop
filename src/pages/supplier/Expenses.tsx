import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Fuel, Home, IndianRupee, Package, Plug, Plus, Trash2, Users, Wrench, MoreHorizontal } from "lucide-react";
import * as React from "react";
import { useAuth, useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/states";
import { formatDate, formatMoney, todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

export const EXPENSE_CATS = [
  { key: "fuel", label: "Fuel", icon: Fuel, color: "#f59e0b" },
  { key: "salary", label: "Salary", icon: Users, color: "#8b5cf6" },
  { key: "rent", label: "Rent", icon: Home, color: "#0ea5e9" },
  { key: "cans", label: "Cans & caps", icon: Package, color: "#10b981" },
  { key: "electricity", label: "Electricity", icon: Plug, color: "#ef4444" },
  { key: "maintenance", label: "Repairs", icon: Wrench, color: "#64748b" },
  { key: "other", label: "Other", icon: MoreHorizontal, color: "#a3a3a3" },
] as const;
type Cat = (typeof EXPENSE_CATS)[number]["key"];
type Expense = { id: string; spent_on: string; category: Cat; amount: number; note: string | null; created_by: string | null; created_at: string };
type Profit = {
  month: string; cans: number; water: number; bottles: number; income: number; expenses: number; profit: number;
  cost_per_can: number | null; profit_per_can: number | null; by_category: Partial<Record<Cat, number>>;
  series: { month: string; income: number; expenses: number; profit: number }[];
};
const catOf = (k: string) => EXPENSE_CATS.find((c) => c.key === k) ?? EXPENSE_CATS[6];
const monthISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;

/** Income vs expenses for 6 months, as paired columns; profit under each month. */
function SixMonths({ rows }: { rows: Profit["series"] }) {
  const max = Math.max(1, ...rows.flatMap((r) => [Number(r.income), Number(r.expenses)]));
  return (
    <figure className="space-y-2" data-testid="profit-chart">
      <figcaption className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">{tr("Last 6 months")}</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />{tr("Income")}</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />{tr("Expenses")}</span>
      </figcaption>
      <div className="grid h-32 grid-cols-6 items-end gap-2 border-b">
        {rows.map((r) => (
          <div key={r.month} className="flex h-full items-end justify-center gap-0.5" title={`${formatDate(r.month, "MMM")}: ${formatMoney(r.income)} / ${formatMoney(r.expenses)}`}>
            <span className="w-3 rounded-t bg-primary" style={{ height: `${(Number(r.income) / max) * 100}%` }} />
            <span className="w-3 rounded-t bg-amber-400" style={{ height: `${(Number(r.expenses) / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-6 gap-2 text-center text-[11px]">
        {rows.map((r) => (
          <div key={r.month}><p className="text-muted-foreground">{formatDate(r.month, "MMM")}</p>
            <p className={cn("font-semibold tabular-nums", Number(r.profit) < 0 ? "text-red-600" : "text-emerald-700")}>{Number(r.profit) < 0 ? "−" : ""}₹{Math.abs(Math.round(Number(r.profit))).toLocaleString("en-IN")}</p></div>
        ))}
      </div>
    </figure>
  );
}

function AddExpense({ onClose }: { onClose: () => void }) {
  const { supplierRole } = useAuth();
  const boss = supplierRole === "owner" || supplierRole === "manager";
  const [cat, setCat] = React.useState<Cat>("fuel");
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(todayISO());
  const [note, setNote] = React.useState("");
  const save = useAction(() => rpc("add_expense", { p_category: cat, p_amount: Number(amount), p_spent_on: date, p_note: note || null }), {
    success: tr("Expense saved"), invalidate: [["expenses"], ["profit"]], onSuccess: onClose,
  });
  const cats = EXPENSE_CATS.filter((c) => boss || (c.key !== "salary" && c.key !== "rent"));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={tr("Add expense")}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (Number(amount) > 0) save.mutate(undefined); }}>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={tr("Type")}>
            {cats.map((c) => (
              <button key={c.key} type="button" role="radio" aria-checked={cat === c.key} data-testid={`cat-${c.key}`} onClick={() => setCat(c.key)}
                className={cn("flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-semibold", cat === c.key ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground")}>
                <c.icon className="h-5 w-5" style={{ color: cat === c.key ? undefined : c.color }} />{tr(c.label)}
              </button>
            ))}
          </div>
          <Field label={tr("Amount (₹)")} htmlFor="exp-amt">
            <Input id="exp-amt" type="number" inputMode="decimal" min={1} required autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={tr("Date")} htmlFor="exp-date"><Input id="exp-date" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label={tr("Note (optional)")} htmlFor="exp-note"><Input id="exp-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={!(Number(amount) > 0)} loading={save.isPending} data-testid="exp-save">{tr("Save expense")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Expenses & profit: owner / manager see the month's profit; everyone can add their own expenses (fuel, etc.). */
export default function Expenses() {
  const supplier = useSupplier();
  const { supplierRole, profile } = useAuth();
  const boss = supplierRole === "owner" || supplierRole === "manager";
  const [month, setMonth] = React.useState(() => monthISO(new Date()));
  const [adding, setAdding] = React.useState(false);
  const shift = (n: number) => { const d = new Date(month); d.setMonth(d.getMonth() + n); setMonth(monthISO(d)); };
  const isThisMonth = month === monthISO(new Date());
  const profit = useQuery({ queryKey: ["profit", month], enabled: boss, queryFn: () => rpc<Profit>("supplier_profit", { p_month: month }) });
  const end = (() => { const d = new Date(month); d.setMonth(d.getMonth() + 1); return monthISO(d); })();
  const list = useQuery({
    queryKey: ["expenses", supplier.id, month],
    queryFn: async () => {
      const { data, error } = await supabase.from("supplier_expenses").select("id, spent_on, category, amount, note, created_by, created_at")
        .eq("supplier_id", supplier.id).gte("spent_on", month).lt("spent_on", end).order("spent_on", { ascending: false }).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Expense[];
    },
  });
  const remove = useAction((id: string) => rpc("delete_expense", { p_id: id }), { success: tr("Removed"), invalidate: [["expenses"], ["profit"]] });
  const p = profit.data;
  const catTotal = boss && p ? EXPENSE_CATS.map((c) => ({ ...c, total: Number(p.by_category[c.key] ?? 0) })).filter((c) => c.total > 0) : [];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={tr("Expenses & profit")} description={boss ? tr("What you earn, what you spend, what is left.") : tr("Add the fuel and other money you spend for deliveries.")}
        actions={<Button onClick={() => setAdding(true)} data-testid="add-expense"><Plus /> {tr("Add expense")}</Button>} />
      <div className="flex items-center justify-between rounded-xl border bg-card p-1">
        <Button variant="ghost" size="icon" aria-label={tr("Previous month")} onClick={() => shift(-1)}><ChevronLeft /></Button>
        <p className="font-bold">{formatDate(month, "MMMM yyyy")}</p>
        <Button variant="ghost" size="icon" aria-label={tr("Next month")} disabled={isThisMonth} onClick={() => shift(1)}><ChevronRight /></Button>
      </div>
      {boss && (profit.isLoading ? <LoadingState rows={2} /> : profit.error ? <ErrorState error={profit.error} onRetry={profit.refetch} /> : p && (
        <Card><CardContent className="space-y-4 p-4" data-testid="profit-card">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-sky-50 p-3"><p className="text-xs font-medium text-sky-800">{tr("Income")}</p><p className="text-lg font-extrabold tabular-nums text-sky-900">{formatMoney(p.income)}</p></div>
            <div className="rounded-xl bg-amber-50 p-3"><p className="text-xs font-medium text-amber-800">{tr("Expenses")}</p><p className="text-lg font-extrabold tabular-nums text-amber-900">{formatMoney(p.expenses)}</p></div>
            <div className={cn("rounded-xl p-3", Number(p.profit) < 0 ? "bg-red-50" : "bg-emerald-50")}>
              <p className={cn("text-xs font-medium", Number(p.profit) < 0 ? "text-red-800" : "text-emerald-800")}>{Number(p.profit) < 0 ? tr("Loss") : tr("Profit")}</p>
              <p className={cn("text-lg font-extrabold tabular-nums", Number(p.profit) < 0 ? "text-red-700" : "text-emerald-800")}>{formatMoney(Math.abs(Number(p.profit)))}</p></div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <p><span className="block text-xs text-muted-foreground">{tr("Cans delivered")}</span><b className="tabular-nums">{p.cans}</b></p>
            <p><span className="block text-xs text-muted-foreground">{tr("Cost per can")}</span><b className="tabular-nums">{p.cost_per_can != null ? formatMoney(p.cost_per_can) : "—"}</b></p>
            <p><span className="block text-xs text-muted-foreground">{tr("Profit per can")}</span><b className={cn("tabular-nums", Number(p.profit_per_can) < 0 && "text-red-600")}>{p.profit_per_can != null ? formatMoney(p.profit_per_can) : "—"}</b></p>
          </div>
          {Number(p.bottles) > 0 && <p className="text-xs text-muted-foreground">{tr("Income")}: {tr("water")} {formatMoney(p.water)} + {tr("bottle cases")} {formatMoney(p.bottles)}</p>}
          {catTotal.length > 0 && (
            <div className="space-y-1.5">
              {catTotal.map((c) => (
                <div key={c.key} className="flex items-center gap-2 text-sm">
                  <c.icon className="h-4 w-4 shrink-0" style={{ color: c.color }} /><span className="w-24 shrink-0">{tr(c.label)}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${(c.total / Number(p.expenses)) * 100}%`, background: c.color }} /></span>
                  <b className="w-20 shrink-0 text-right tabular-nums">{formatMoney(c.total)}</b>
                </div>
              ))}
            </div>
          )}
          {p.series.length > 0 && <SixMonths rows={p.series} />}
        </CardContent></Card>
      ))}
      <div>
        <p className="mb-2 font-bold">{boss ? tr("Expenses this month") : tr("My expenses this month")}</p>
        {list.isLoading ? <LoadingState rows={3} /> : list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : !list.data?.length ? (
          <EmptyState icon={IndianRupee} title={tr("No expenses yet")} description={tr("Add fuel, salary, rent and other costs to see your real profit.")} />
        ) : (
          <Card><CardContent className="divide-y p-0" data-testid="expense-list">
            {list.data.map((e) => {
              const c = catOf(e.category);
              const mine = e.created_by === profile?.id;
              return (
                <div key={e.id} className="flex items-center gap-3 p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: `${c.color}22`, color: c.color }}><c.icon className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{tr(c.label)}{e.note ? <span className="font-normal text-muted-foreground"> · {e.note}</span> : null}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(e.spent_on, "d MMM")}</p>
                  </div>
                  <b className="tabular-nums">{formatMoney(e.amount)}</b>
                  {(boss || mine) && <button type="button" aria-label={tr("Remove")} className="rounded p-1.5 text-muted-foreground hover:bg-secondary" onClick={() => window.confirm(tr("Remove this expense?")) && remove.mutate(e.id)}><Trash2 className="h-4 w-4" /></button>}
                </div>
              );
            })}
          </CardContent></Card>
        )}
      </div>
      {adding && <AddExpense onClose={() => setAdding(false)} />}
    </div>
  );
}
