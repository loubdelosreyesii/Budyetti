create table public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  principal_amount numeric(14, 2) not null check (principal_amount > 0),
  interest_rate_pa numeric(7, 4) not null default 0 check (interest_rate_pa >= 0 and interest_rate_pa <= 100),
  duration_months integer not null check (duration_months between 1 and 600),
  start_date date not null,
  payment_day_of_month integer not null check (payment_day_of_month between 1 and 31),
  monthly_amortization numeric(14, 2) not null check (monthly_amortization > 0),
  linked_budget_category_id uuid references public.budget_categories (id) on delete set null,
  auto_sync_budget boolean not null default true,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'PAID_OFF', 'PAUSED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);

create table public.loan_installments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.loans (id) on delete cascade,
  installment_number integer not null check (installment_number >= 1),
  due_date date not null,
  payment_amount numeric(14, 2) not null check (payment_amount >= 0),
  principal_component numeric(14, 2) not null check (principal_component >= 0),
  interest_component numeric(14, 2) not null check (interest_component >= 0),
  remaining_balance numeric(14, 2) not null check (remaining_balance >= 0),
  status text not null default 'SCHEDULED' check (status in ('PAID', 'UPCOMING', 'SCHEDULED', 'OVERDUE')),
  paid_date date,
  synced_to_budget boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (loan_id, installment_number)
);

create index loans_user_status_idx on public.loans (user_id, status);
create index loan_installments_loan_due_idx on public.loan_installments (loan_id, due_date);
create index loan_installments_status_idx on public.loan_installments (status, paid_date);

alter table public.loans enable row level security;
alter table public.loan_installments enable row level security;

grant select, insert, update, delete on public.loans to authenticated;
grant select, insert, update, delete on public.loan_installments to authenticated;

create policy "Users manage their own loans"
on public.loans for all to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and (
    linked_budget_category_id is null
    or exists (
      select 1
      from public.budget_categories category
      where category.id = linked_budget_category_id
        and category.user_id = (select auth.uid())
        and category.deleted_at is null
    )
  )
);

create policy "Users manage installments for their loans"
on public.loan_installments for all to authenticated
using (exists (
  select 1
  from public.loans loan
  where loan.id = loan_id
    and loan.user_id = (select auth.uid())
))
with check (exists (
  select 1
  from public.loans loan
  where loan.id = loan_id
    and loan.user_id = (select auth.uid())
));

create trigger loans_set_updated_at
before update on public.loans
for each row execute function public.set_updated_at();

create trigger loan_installments_set_updated_at
before update on public.loan_installments
for each row execute function public.set_updated_at();

create function public.sync_loan_budget_allocations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected_category_id uuid;
  affected_plan record;
  affected_user_id uuid;
  synced_amount numeric(14, 2);
begin
  affected_user_id := case when tg_op = 'DELETE' then old.user_id else new.user_id end;

  for affected_category_id in
    select distinct category_id
    from unnest(array[
      case when tg_op in ('UPDATE', 'DELETE') then old.linked_budget_category_id end,
      case when tg_op in ('INSERT', 'UPDATE') then new.linked_budget_category_id end
    ]) category_ids(category_id)
    where category_id is not null
  loop
    for affected_plan in
      select plan.id, plan.user_id
      from public.budget_plans plan
      where plan.user_id = affected_user_id
        and plan.closed_at is null
        and plan.plan_month >= date_trunc('month', current_date)::date
    loop
      select coalesce(sum(loan.monthly_amortization), 0)
      into synced_amount
      from public.loans loan
      where loan.user_id = affected_plan.user_id
        and loan.linked_budget_category_id = affected_category_id
        and loan.auto_sync_budget
        and loan.status = 'ACTIVE';

      if synced_amount > 0 then
        insert into public.budget_allocations (
          plan_id, category_id, category_key, category_name,
          category_color, category_icon, category_notes, amount
        )
        select affected_plan.id, category.id, category.system_key,
          category.name, category.color, category.icon, category.notes,
          synced_amount
        from public.budget_categories category
        where category.id = affected_category_id
          and category.user_id = affected_plan.user_id
          and category.deleted_at is null
        on conflict (plan_id, category_id) do update
        set amount = excluded.amount,
            category_key = excluded.category_key,
            category_name = excluded.category_name,
            category_color = excluded.category_color,
            category_icon = excluded.category_icon,
            category_notes = excluded.category_notes;
      else
        delete from public.budget_allocations
        where plan_id = affected_plan.id
          and category_id = affected_category_id;
      end if;
    end loop;
  end loop;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger loans_sync_budget_allocations
after insert or update or delete on public.loans
for each row execute function public.sync_loan_budget_allocations();
