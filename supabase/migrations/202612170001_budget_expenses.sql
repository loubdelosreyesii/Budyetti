-- Dated expenses that count toward a budget category. Grocery carts, card payments,
-- and paid loan installments are counted from their own tables and are not repeated here.
create table public.budget_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid references public.budget_categories (id) on delete set null,
  subcategory_id uuid references public.budget_subcategories (id) on delete set null,
  category_name text not null,
  amount numeric(14, 2) not null check (amount > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  spent_at date not null check (spent_at >= date '2000-01-01'),
  payment_method text not null default 'cash'
    check (payment_method in ('cash', 'debit', 'e_wallet')),
  notes text not null default '' check (length(notes) <= 500),
  import_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, import_key)
);

create index budget_expenses_user_date_idx
  on public.budget_expenses (user_id, spent_at desc);
create index budget_expenses_category_idx on public.budget_expenses (category_id);
create index budget_expenses_subcategory_idx on public.budget_expenses (subcategory_id);

alter table public.budget_expenses enable row level security;

grant select, insert, update, delete on public.budget_expenses to authenticated;

create policy "Users manage their own budget expenses"
on public.budget_expenses for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create function public.guard_budget_expense()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  is_insert boolean := tg_op = 'INSERT';
  category_changed boolean := true;
  saved_name text;
  saved_key text;
begin
  if not is_insert then
    if new.user_id is distinct from old.user_id then
      raise exception 'An expense cannot be moved to another account' using errcode = '42501';
    end if;
    category_changed := new.category_id is distinct from old.category_id;
  end if;

  -- One day of slack covers time zones that are ahead of the database clock.
  if (is_insert or new.spent_at is distinct from old.spent_at)
    and new.spent_at > current_date + 1 then
    raise exception 'An expense cannot be dated in the future' using errcode = '22023';
  end if;

  if new.category_id is null then
    if is_insert then
      raise exception 'Choose a budget category for this expense' using errcode = '22023';
    end if;
    -- Reached when a category row is removed: keep the expense and its saved name.
    new.subcategory_id := null;
    return new;
  end if;

  if category_changed then
    select category.name, category.system_key
    into saved_name, saved_key
    from public.budget_categories category
    where category.id = new.category_id
      and category.user_id = new.user_id
      and category.deleted_at is null;
    if not found then
      raise exception 'The selected budget category is not available' using errcode = '22023';
    end if;
    if saved_key = 'credit_cards' then
      raise exception 'Record credit card spending as a card payment' using errcode = '22023';
    end if;
    new.category_name := saved_name;
  end if;

  if new.subcategory_id is not null
    and (category_changed or new.subcategory_id is distinct from old.subcategory_id)
    and not exists (
      select 1
      from public.budget_subcategories subcategory
      where subcategory.id = new.subcategory_id
        and subcategory.category_id = new.category_id
        and subcategory.user_id = new.user_id
        and subcategory.deleted_at is null
    ) then
    raise exception 'The selected subcategory is not available' using errcode = '22023';
  end if;

  return new;
end;
$$;

create trigger budget_expenses_validate
before insert or update on public.budget_expenses
for each row execute function public.guard_budget_expense();

create trigger budget_expenses_set_updated_at
before update on public.budget_expenses
for each row execute function public.set_updated_at();
