create table public.budget_income_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  income_type text not null check (income_type in (
    'salary', 'business', 'freelance', 'commission', 'allowance',
    'rental_income', 'investment_income', 'others'
  )),
  amount numeric(14, 2) not null check (amount >= 0),
  currency char(3) not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  frequency text not null check (frequency in ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
  notes text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.budget_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  system_key text,
  name text not null check (length(trim(name)) between 1 and 80),
  color text not null default '#08a84f' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon text not null default 'circle',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name),
  unique (user_id, system_key)
);

create table public.budget_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_month date not null check (plan_month = date_trunc('month', plan_month)::date),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  income_snapshot numeric(14, 2) not null default 0 check (income_snapshot >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, plan_month),
  unique (id, user_id)
);

create table public.budget_income_snapshots (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.budget_plans (id) on delete cascade,
  source_name text not null,
  income_type text not null,
  amount numeric(14, 2) not null check (amount >= 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  frequency text not null,
  monthly_amount numeric(14, 2) not null check (monthly_amount >= 0),
  created_at timestamptz not null default now()
);

create table public.budget_allocations (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.budget_plans (id) on delete cascade,
  category_id uuid not null references public.budget_categories (id) on delete restrict,
  category_key text,
  category_name text not null,
  category_color text not null,
  category_icon text not null,
  category_notes text not null default '',
  amount numeric(14, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (plan_id, category_id)
);

create table public.budget_card_allocations (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.budget_plans (id) on delete cascade,
  card_id uuid references public.credit_cards (id) on delete set null,
  card_name text not null,
  amount numeric(14, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (plan_id, card_id)
);

create table public.card_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid references public.credit_cards (id) on delete set null,
  card_name text not null,
  amount numeric(14, 2) not null check (amount > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  paid_at date not null default current_date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create index budget_income_sources_user_idx on public.budget_income_sources (user_id, active);
create index budget_categories_user_idx on public.budget_categories (user_id, name);
create index budget_plans_user_month_idx on public.budget_plans (user_id, plan_month desc);
create index budget_income_snapshots_plan_idx on public.budget_income_snapshots (plan_id);
create index budget_allocations_plan_idx on public.budget_allocations (plan_id);
create index budget_card_allocations_plan_idx on public.budget_card_allocations (plan_id);
create index card_payments_user_date_idx on public.card_payments (user_id, paid_at desc);

alter table public.budget_income_sources enable row level security;
alter table public.budget_categories enable row level security;
alter table public.budget_plans enable row level security;
alter table public.budget_income_snapshots enable row level security;
alter table public.budget_allocations enable row level security;
alter table public.budget_card_allocations enable row level security;
alter table public.card_payments enable row level security;

grant select, insert, update, delete on public.budget_income_sources to authenticated;
grant select, insert, update, delete on public.budget_categories to authenticated;
grant select on public.budget_plans, public.budget_income_snapshots,
  public.budget_allocations, public.budget_card_allocations to authenticated;
grant select, insert, update, delete on public.card_payments to authenticated;

create policy "Users manage their own budget income"
on public.budget_income_sources for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users manage their own budget categories"
on public.budget_categories for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users read their own budget plans"
on public.budget_plans for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users read income snapshots for their own plans"
on public.budget_income_snapshots for select to authenticated
using (exists (
  select 1 from public.budget_plans plan
  where plan.id = plan_id and plan.user_id = (select auth.uid())
));

create policy "Users read allocations for their own plans"
on public.budget_allocations for select to authenticated
using (exists (
  select 1 from public.budget_plans plan
  where plan.id = plan_id and plan.user_id = (select auth.uid())
));

create policy "Users read card allocations for their own plans"
on public.budget_card_allocations for select to authenticated
using (exists (
  select 1 from public.budget_plans plan
  where plan.id = plan_id and plan.user_id = (select auth.uid())
));

create policy "Users manage their own card payments"
on public.card_payments for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create trigger budget_income_sources_set_updated_at
before update on public.budget_income_sources
for each row execute function public.set_updated_at();

create trigger budget_categories_set_updated_at
before update on public.budget_categories
for each row execute function public.set_updated_at();

create function public.guard_budget_category_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.system_key is not null then
      raise exception 'Default budget categories cannot be removed';
    end if;
    return old;
  end if;
  if new.system_key is distinct from old.system_key then
    raise exception 'Default budget category identifiers cannot be changed';
  end if;
  return new;
end;
$$;

create trigger budget_categories_identity_guard
before update or delete on public.budget_categories
for each row execute function public.guard_budget_category_identity();

create trigger budget_plans_set_updated_at
before update on public.budget_plans
for each row execute function public.set_updated_at();

create function public.monthly_income_amount(p_amount numeric, p_frequency text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(case p_frequency
    when 'weekly' then p_amount * 52 / 12
    when 'biweekly' then p_amount * 26 / 12
    when 'monthly' then p_amount
    when 'quarterly' then p_amount / 3
    when 'yearly' then p_amount / 12
    else 0
  end, 2);
$$;

create function public.refresh_current_budget_income_snapshots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected_user uuid;
  current_plan record;
  monthly_total numeric(14, 2);
  allocated_total numeric(14, 2);
begin
  affected_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(affected_user::text), 0);

  for current_plan in
    select plan.id, plan.currency
    from public.budget_plans plan
    where plan.user_id = affected_user
      and plan.plan_month >= date_trunc('month', current_date)::date
    for update
  loop
    select coalesce(sum(public.monthly_income_amount(source.amount, source.frequency)), 0)
    into monthly_total
    from public.budget_income_sources source
    where source.user_id = affected_user
      and source.active
      and source.currency = current_plan.currency;
    select coalesce(sum(allocation.amount), 0)
    into allocated_total
    from public.budget_allocations allocation
    where allocation.plan_id = current_plan.id;
    if allocated_total > monthly_total then
      raise exception 'Income change would leave a budget plan over its available income';
    end if;

    update public.budget_plans
    set income_snapshot = monthly_total
    where id = current_plan.id;
    delete from public.budget_income_snapshots where plan_id = current_plan.id;
    insert into public.budget_income_snapshots (
      plan_id, source_name, income_type, amount, currency, frequency, monthly_amount
    )
    select current_plan.id, source.name, source.income_type, source.amount, source.currency,
      source.frequency, public.monthly_income_amount(source.amount, source.frequency)
    from public.budget_income_sources source
    where source.user_id = affected_user
      and source.active
      and source.currency = current_plan.currency;
  end loop;
  return null;
end;
$$;

create trigger budget_income_sources_refresh_snapshots
after insert or update or delete on public.budget_income_sources
for each row execute function public.refresh_current_budget_income_snapshots();

create function public.refresh_current_budget_category_snapshots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    update public.budget_allocations allocation
    set category_key = new.system_key,
        category_name = new.name,
        category_color = new.color,
        category_icon = new.icon,
        category_notes = new.notes
    from public.budget_plans plan
    where allocation.plan_id = plan.id
      and allocation.category_id = new.id
      and plan.user_id = new.user_id
      and plan.plan_month >= date_trunc('month', current_date)::date;
  end if;
  return null;
end;
$$;

create trigger budget_categories_refresh_snapshots
after update on public.budget_categories
for each row execute function public.refresh_current_budget_category_snapshots();

create function public.guard_budget_payment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  owner_id uuid;
  saved_name text;
  saved_currency char(3);
begin
  if tg_op = 'INSERT' and (
    new.card_id is null or new.user_id is distinct from auth.uid()
  ) then
    raise exception 'Choose a credit card for this payment';
  end if;
  if new.card_id is not null then
    select card.user_id, card.name, card.currency
    into owner_id, saved_name, saved_currency
    from public.credit_cards card
    where card.id = new.card_id;
    if owner_id is distinct from new.user_id or new.user_id is distinct from auth.uid() then
      raise exception 'The selected credit card is not available';
    end if;
    if new.currency is distinct from saved_currency then
      raise exception 'Payment currency must match the selected card';
    end if;
    new.card_name := saved_name;
  elsif auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception 'Authentication required';
  end if;
  return new;
end;
$$;

create trigger card_payments_validate
before insert or update on public.card_payments
for each row execute function public.guard_budget_payment();

create function public.guard_budget_plan_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.plan_month < date_trunc('month', current_date)::date
    and (new.plan_month, new.currency, new.income_snapshot, new.notes)
      is distinct from (old.plan_month, old.currency, old.income_snapshot, old.notes) then
    raise exception 'Historical budget plans cannot be changed';
  end if;
  return new;
end;
$$;

create trigger budget_plans_immutable_history
before update on public.budget_plans
for each row execute function public.guard_budget_plan_update();

create function public.save_budget_plan(
  p_month date,
  p_currency text,
  p_notes text,
  p_allocations jsonb,
  p_card_allocations jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  saved_plan_id uuid;
  monthly_income numeric(14, 2);
  total_allocated numeric(14, 2) := 0;
  credit_card_budget numeric(14, 2) := 0;
  total_card_allocated numeric(14, 2) := 0;
  entry jsonb;
  category_id_value uuid;
  category_system_key text;
  category_name_value text;
  category_color_value text;
  category_icon_value text;
  category_notes_value text;
  allocation_amount numeric(14, 2);
  card_id_value uuid;
  card_name_value text;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(current_user_id::text), 0);
  if p_month <> date_trunc('month', p_month)::date or p_month < date_trunc('month', current_date)::date then
    raise exception 'Historical budget months cannot be created or changed' using errcode = '22023';
  end if;
  if p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Choose a valid budget currency' using errcode = '22023';
  end if;
  if jsonb_typeof(p_allocations) <> 'array' or jsonb_typeof(p_card_allocations) <> 'array' then
    raise exception 'Budget allocations must be valid lists' using errcode = '22023';
  end if;

  select coalesce(sum(public.monthly_income_amount(source.amount, source.frequency)), 0)
  into monthly_income
  from public.budget_income_sources source
  where source.user_id = current_user_id
    and source.active
    and source.currency = p_currency;

  for entry in select value from jsonb_array_elements(p_allocations)
  loop
    category_id_value := nullif(entry ->> 'category_id', '')::uuid;
    allocation_amount := nullif(entry ->> 'amount', '')::numeric;
    if category_id_value is null or allocation_amount is null or allocation_amount < 0 then
      raise exception 'Each category allocation requires a valid category and non-negative amount' using errcode = '22023';
    end if;
    select category.system_key, category.name, category.color, category.icon, category.notes
    into category_system_key, category_name_value, category_color_value, category_icon_value, category_notes_value
    from public.budget_categories category
    where category.id = category_id_value and category.user_id = current_user_id;
    if not found then
      raise exception 'A budget category is no longer available' using errcode = '22023';
    end if;
    total_allocated := total_allocated + allocation_amount;
    if category_system_key = 'credit_cards' then
      credit_card_budget := allocation_amount;
    end if;
  end loop;

  if (select count(*) from jsonb_array_elements(p_allocations)) <>
    (select count(distinct value ->> 'category_id') from jsonb_array_elements(p_allocations)) then
    raise exception 'Each budget category can be allocated only once' using errcode = '22023';
  end if;
  if total_allocated > monthly_income then
    raise exception 'Allocation exceeds available income.' using errcode = '22023';
  end if;

  for entry in select value from jsonb_array_elements(p_card_allocations)
  loop
    card_id_value := nullif(entry ->> 'card_id', '')::uuid;
    allocation_amount := nullif(entry ->> 'amount', '')::numeric;
    if card_id_value is null or allocation_amount is null or allocation_amount < 0 then
      raise exception 'Each card allocation requires a valid card and non-negative amount' using errcode = '22023';
    end if;
    select card.name into card_name_value
    from public.credit_cards card
    where card.id = card_id_value
      and card.user_id = current_user_id
      and card.deleted_at is null
      and card.currency = p_currency;
    if not found then
      raise exception 'Card allocations must use an active card in the budget currency' using errcode = '22023';
    end if;
    total_card_allocated := total_card_allocated + allocation_amount;
  end loop;
  if (select count(*) from jsonb_array_elements(p_card_allocations)) <>
    (select count(distinct value ->> 'card_id') from jsonb_array_elements(p_card_allocations)) then
    raise exception 'Each card can be allocated only once' using errcode = '22023';
  end if;
  if total_card_allocated > credit_card_budget then
    raise exception 'Card sub-allocations cannot exceed the Credit Cards category budget' using errcode = '22023';
  end if;

  insert into public.budget_plans (user_id, plan_month, currency, income_snapshot, notes)
  values (current_user_id, p_month, p_currency, monthly_income, coalesce(p_notes, ''))
  on conflict (user_id, plan_month) do update
  set currency = excluded.currency,
      income_snapshot = excluded.income_snapshot,
      notes = excluded.notes
  returning id into saved_plan_id;

  delete from public.budget_income_snapshots where plan_id = saved_plan_id;
  delete from public.budget_allocations where plan_id = saved_plan_id;
  delete from public.budget_card_allocations where plan_id = saved_plan_id;

  insert into public.budget_income_snapshots (
    plan_id, source_name, income_type, amount, currency, frequency, monthly_amount
  )
  select saved_plan_id, source.name, source.income_type, source.amount, source.currency,
    source.frequency, public.monthly_income_amount(source.amount, source.frequency)
  from public.budget_income_sources source
  where source.user_id = current_user_id
    and source.active
    and source.currency = p_currency;

  for entry in select value from jsonb_array_elements(p_allocations)
  loop
    category_id_value := (entry ->> 'category_id')::uuid;
    allocation_amount := (entry ->> 'amount')::numeric;
    select category.system_key, category.name, category.color, category.icon, category.notes
    into category_system_key, category_name_value, category_color_value, category_icon_value, category_notes_value
    from public.budget_categories category
    where category.id = category_id_value and category.user_id = current_user_id;
    insert into public.budget_allocations (
      plan_id, category_id, category_key, category_name, category_color,
      category_icon, category_notes, amount
    ) values (
      saved_plan_id, category_id_value, category_system_key, category_name_value,
      category_color_value, category_icon_value, category_notes_value, allocation_amount
    );
  end loop;

  for entry in select value from jsonb_array_elements(p_card_allocations)
  loop
    allocation_amount := (entry ->> 'amount')::numeric;
    if allocation_amount > 0 then
      card_id_value := (entry ->> 'card_id')::uuid;
      select card.name into card_name_value
      from public.credit_cards card
      where card.id = card_id_value and card.user_id = current_user_id;
      insert into public.budget_card_allocations (plan_id, card_id, card_name, amount)
      values (saved_plan_id, card_id_value, card_name_value, allocation_amount);
    end if;
  end loop;
  return saved_plan_id;
end;
$$;

revoke all on function public.monthly_income_amount(numeric, text) from public, anon;
revoke all on function public.refresh_current_budget_income_snapshots() from public, anon;
revoke all on function public.refresh_current_budget_category_snapshots() from public, anon;
revoke all on function public.guard_budget_payment() from public, anon;
revoke all on function public.guard_budget_plan_update() from public, anon;
revoke all on function public.guard_budget_category_identity() from public, anon;
revoke all on function public.save_budget_plan(date, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_budget_plan(date, text, text, jsonb, jsonb) to authenticated;

create function public.seed_budget_categories_for_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.budget_categories (user_id, system_key, name, color, icon)
  values
    (new.id, 'housing', 'Housing', '#08a84f', 'home'),
    (new.id, 'utilities', 'Utilities', '#3c82c4', 'zap'),
    (new.id, 'groceries', 'Groceries', '#50a66c', 'shopping-basket'),
    (new.id, 'transportation', 'Transportation', '#d28a28', 'car'),
    (new.id, 'credit_cards', 'Credit Cards', '#8070c5', 'credit-card'),
    (new.id, 'savings', 'Savings', '#24a69a', 'piggy-bank'),
    (new.id, 'investments', 'Investments', '#548ac7', 'trending-up'),
    (new.id, 'insurance', 'Insurance', '#557c9c', 'shield'),
    (new.id, 'healthcare', 'Healthcare', '#ce6d72', 'heart-pulse'),
    (new.id, 'education', 'Education', '#ae78bd', 'book-open'),
    (new.id, 'emergency_fund', 'Emergency Fund', '#d18b3b', 'life-buoy'),
    (new.id, 'entertainment', 'Entertainment', '#c16ea0', 'ticket'),
    (new.id, 'others', 'Others', '#829087', 'circle')
  on conflict (user_id, system_key) do nothing;
  return new;
end;
$$;

revoke all on function public.seed_budget_categories_for_user() from public, anon;

create trigger on_auth_user_created_budget_categories
after insert on auth.users
for each row execute function public.seed_budget_categories_for_user();

insert into public.budget_categories (user_id, system_key, name, color, icon)
select users.id, defaults.system_key, defaults.name, defaults.color, defaults.icon
from auth.users users
cross join (values
  ('housing', 'Housing', '#08a84f', 'home'),
  ('utilities', 'Utilities', '#3c82c4', 'zap'),
  ('groceries', 'Groceries', '#50a66c', 'shopping-basket'),
  ('transportation', 'Transportation', '#d28a28', 'car'),
  ('credit_cards', 'Credit Cards', '#8070c5', 'credit-card'),
  ('savings', 'Savings', '#24a69a', 'piggy-bank'),
  ('investments', 'Investments', '#548ac7', 'trending-up'),
  ('insurance', 'Insurance', '#557c9c', 'shield'),
  ('healthcare', 'Healthcare', '#ce6d72', 'heart-pulse'),
  ('education', 'Education', '#ae78bd', 'book-open'),
  ('emergency_fund', 'Emergency Fund', '#d18b3b', 'life-buoy'),
  ('entertainment', 'Entertainment', '#c16ea0', 'ticket'),
  ('others', 'Others', '#829087', 'circle')
) as defaults(system_key, name, color, icon)
on conflict (user_id, system_key) do nothing;
