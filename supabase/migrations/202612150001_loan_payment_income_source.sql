-- Records which income source paid a loan installment. The amount left on a source
-- is calculated from paid installments, so no balance is stored here.
alter table public.loan_installments
  add column paid_income_source_id uuid
    references public.budget_income_sources (id) on delete set null;

create index loan_installments_paid_income_source_idx
  on public.loan_installments (paid_income_source_id)
  where paid_income_source_id is not null;

drop policy "Users manage installments for their loans" on public.loan_installments;

create policy "Users manage installments for their loans"
on public.loan_installments for all to authenticated
using (exists (
  select 1
  from public.loans loan
  where loan.id = loan_id
    and loan.user_id = (select auth.uid())
))
with check (
  exists (
    select 1
    from public.loans loan
    where loan.id = loan_id
      and loan.user_id = (select auth.uid())
  )
  and (
    paid_income_source_id is null
    or exists (
      select 1
      from public.budget_income_sources source
      where source.id = paid_income_source_id
        and source.user_id = (select auth.uid())
    )
  )
);
