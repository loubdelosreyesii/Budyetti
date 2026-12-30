"use client";

import { Plus } from "lucide-react";
import { useEffect, useMemo } from "react";
import { ExpenseFormDialog } from "@/components/expense-log";
import { calculateBudgetActuals, expenseTotals, roundMoney } from "@/lib/budget";
import { acceptsExpenses, frequentCategoryIds, localDate, planCurrencyForMonth } from "@/lib/expenses";
import { loanAllocationForCategory } from "@/lib/loans";
import type { BudgetData } from "@/lib/use-budget-data";

/** Categories that can take a logged expense: not card or loan categories. */
export function expenseCategoriesFor(data: Pick<BudgetData, "categories" | "loans">) {
  const loanCategoryIds = new Set(data.categories
    .filter((category) => loanAllocationForCategory(category.id, data.loans) > 0)
    .map((category) => category.id));
  return data.categories.filter((category) => acceptsExpenses(category, loanCategoryIds));
}

/**
 * Quick-add: a floating "+" on phones (the top bar has the desktop button) and
 * Ctrl/⌘+K anywhere open a short expense sheet with the most-used categories as chips.
 */
export function QuickAddExpense({
  open,
  onOpenChange,
  data,
  currentDate,
  defaultCurrency,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: BudgetData;
  currentDate: string;
  defaultCurrency: string;
  onSaved: (message: string) => Promise<void>;
}) {
  const categories = useMemo(() => expenseCategoriesFor(data), [data]);
  const available = categories.length > 0;
  const month = currentDate.slice(0, 7);
  const quickIds = useMemo(
    () => frequentCategoryIds(data.expenses, categories.map((category) => category.id), currentDate),
    [categories, currentDate, data.expenses],
  );

  useEffect(() => {
    if (!available) return;
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [available, onOpenChange]);

  function currencyForMonth(value: string) {
    return planCurrencyForMonth(data.plans, value, defaultCurrency);
  }

  function remainingFor(categoryId: string, subcategoryId: string, value: string) {
    if (value !== month) return null;
    const currency = currencyForMonth(month);
    if (!subcategoryId) {
      const actuals = calculateBudgetActuals({ month, currency, ...data });
      return actuals.categories.find((row) => row.category_id === categoryId)?.remaining ?? null;
    }
    const plan = data.plans.find((row) => row.plan_month.slice(0, 7) === month);
    const allocation = data.subcategoryAllocations.find((row) => row.plan_id === plan?.id && row.subcategory_id === subcategoryId);
    if (!allocation) return null;
    const totals = expenseTotals({
      expenses: data.expenses,
      month,
      currency,
      categoryIds: data.categories.map((row) => row.id),
      subcategoryIds: data.subcategories.map((row) => row.id),
    });
    return roundMoney(Number(allocation.amount) - (totals.bySubcategory[subcategoryId] ?? 0));
  }

  if (!available) return null;
  return <>
    <button type="button" className="quick-add-fab" aria-label="Add expense" title="Add expense (Ctrl+K)" onClick={() => onOpenChange(true)}><Plus size={26} aria-hidden="true" /></button>
    {open && <ExpenseFormDialog
      target={{ categoryId: quickIds[0] ?? "", subcategoryId: "", spentAt: localDate() }}
      categories={categories}
      subcategories={data.subcategories}
      currencyForMonth={currencyForMonth}
      remainingFor={remainingFor}
      quickCategoryIds={quickIds}
      onClose={() => onOpenChange(false)}
      onSaved={async (message) => {
        onOpenChange(false);
        await onSaved(message);
      }}
    />}
  </>;
}
