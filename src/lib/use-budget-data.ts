"use client";

import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type {
  BudgetAllocation,
  BudgetCardAllocation,
  BudgetCategory,
  BudgetSubcategory,
  BudgetSubcategoryAllocation,
  BudgetIncomeSnapshot,
  BudgetPlan,
  CardPayment,
  GroceryCart,
  IncomeSource,
} from "@/lib/budget";
import type { Loan, LoanInstallment } from "@/lib/loans";

export type BudgetData = {
  incomeSources: IncomeSource[];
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
};

const emptyData: BudgetData = {
  incomeSources: [],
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
};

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
      setError("Connect Supabase to load budget records.");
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
        installmentResult.error;
      if (failure) {
        setError(failure.message);
        setLoading(false);
        return;
      }
      setData({
        incomeSources: incomeResult.data ?? [],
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
