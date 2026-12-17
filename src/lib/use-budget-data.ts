"use client";

import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type {
  BudgetAllocation,
  BudgetCardAllocation,
  BudgetCategory,
  BudgetExpense,
  BudgetSubcategory,
  BudgetSubcategoryAllocation,
  BudgetIncomeSnapshot,
  BudgetPlan,
  CardPayment,
  GroceryCart,
  IncomeSource,
  OneTimeIncome,
} from "@/lib/budget";
import type { Loan, LoanInstallment } from "@/lib/loans";

export type BudgetData = {
  incomeSources: IncomeSource[];
  oneTimeIncome: OneTimeIncome[];
  categories: BudgetCategory[];
  plans: BudgetPlan[];
  incomeSnapshots: BudgetIncomeSnapshot[];
  allocations: BudgetAllocation[];
  cardAllocations: BudgetCardAllocation[];
  subcategories: BudgetSubcategory[];
  subcategoryAllocations: BudgetSubcategoryAllocation[];
  cardPayments: CardPayment[];
  groceryCarts: GroceryCart[];
  loans: Loan[];
  loanInstallments: LoanInstallment[];
  expenses: BudgetExpense[];
};

const emptyData: BudgetData = {
  incomeSources: [],
  oneTimeIncome: [],
  categories: [],
  plans: [],
  incomeSnapshots: [],
  allocations: [],
  cardAllocations: [],
  subcategories: [],
  subcategoryAllocations: [],
  cardPayments: [],
  groceryCarts: [],
  loans: [],
  loanInstallments: [],
  expenses: [],
};

const expensePageSize = 1000;

/** Reads every expense. The server caps the rows in one response, so a long log needs several. */
async function loadExpenses(supabase: NonNullable<ReturnType<typeof createSupabaseBrowserClient>>) {
  const rows: BudgetExpense[] = [];
  for (;;) {
    const { data, error, count } = await supabase
      .from("budget_expenses")
      .select("*", { count: "exact" })
      .order("spent_at", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + expensePageSize - 1);
    if (error) return { data: null, error };
    rows.push(...data);
    if (!data?.length || rows.length >= (count ?? 0)) return { data: rows, error: null };
  }
}

export function useBudgetData(previewMode: boolean) {
  const [data, setData] = useState<BudgetData>(emptyData);
  const [loading, setLoading] = useState(!previewMode);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (previewMode) {
      setData(emptyData);
      setLoading(false);
      setError("");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setLoading(false);
      setError("We can't load budget records right now. Please try again later.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const [
        incomeResult,
        categoryResult,
        planResult,
        incomeSnapshotResult,
        allocationResult,
        cardAllocationResult,
        subcategoryResult,
        subcategoryAllocationResult,
        paymentResult,
        groceryResult,
        loanResult,
        installmentResult,
        expenseResult,
        oneTimeResult,
      ] = await Promise.all([
        supabase.from("budget_income_sources").select("*").order("created_at"),
        supabase.from("budget_categories").select("*").is("deleted_at", null).order("name"),
        supabase.from("budget_plans").select("*").order("plan_month", { ascending: false }),
        supabase.from("budget_income_snapshots").select("*"),
        supabase.from("budget_allocations").select("*"),
        supabase.from("budget_card_allocations").select("*"),
        supabase.from("budget_subcategories").select("*").is("deleted_at", null).order("name"),
        supabase.from("budget_subcategory_allocations").select("*"),
        supabase.from("card_payments").select("*").order("paid_at", { ascending: false }),
        supabase.from("grocery_carts").select("*").order("completed_at", { ascending: false }),
        supabase.from("loans").select("*").order("created_at"),
        supabase.from("loan_installments").select("*").order("due_date"),
        loadExpenses(supabase),
        supabase.from("budget_one_time_income").select("*").order("received_on", { ascending: false }).order("created_at", { ascending: false }),
      ]);
      const failure =
        incomeResult.error ??
        categoryResult.error ??
        planResult.error ??
        incomeSnapshotResult.error ??
        allocationResult.error ??
        cardAllocationResult.error ??
        subcategoryResult.error ??
        subcategoryAllocationResult.error ??
        paymentResult.error ??
        groceryResult.error ??
        loanResult.error ??
        installmentResult.error ??
        expenseResult.error ??
        oneTimeResult.error;
      if (failure) {
        setError(failure.message);
        setLoading(false);
        return;
      }
      setData({
        incomeSources: incomeResult.data ?? [],
        oneTimeIncome: oneTimeResult.data ?? [],
        categories: categoryResult.data ?? [],
        plans: planResult.data ?? [],
        incomeSnapshots: incomeSnapshotResult.data ?? [],
        allocations: allocationResult.data ?? [],
        cardAllocations: cardAllocationResult.data ?? [],
        subcategories: subcategoryResult.data ?? [],
        subcategoryAllocations: subcategoryAllocationResult.data ?? [],
        cardPayments: paymentResult.data ?? [],
        groceryCarts: groceryResult.data ?? [],
        loans: loanResult.data ?? [],
        loanInstallments: installmentResult.data ?? [],
        expenses: expenseResult.data ?? [],
      });
    } catch {
      setError("Budget records could not be loaded. Check your connection and try again.");
    }
    setLoading(false);
  }, [previewMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  return { ...data, loading, error, refresh };
}
