drop trigger if exists budget_categories_soft_delete_guard
  on public.budget_categories;

drop function if exists public.guard_budget_category_deletion();
