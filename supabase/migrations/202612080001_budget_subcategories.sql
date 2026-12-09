alter table public.budget_categories
  add column deleted_at timestamptz;

create table public.budget_subcategories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid not null references public.budget_categories (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (category_id, name),
  unique (id, user_id)
);

create table public.budget_subcategory_allocations (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.budget_plans (id) on delete cascade,
  category_id uuid not null references public.budget_categories (id) on delete restrict,
  subcategory_id uuid references public.budget_subcategories (id) on delete set null,
  subcategory_name text not null,
  amount numeric(14, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (plan_id, subcategory_id)
);

create index budget_subcategories_user_category_idx
  on public.budget_subcategories (user_id, category_id, name);
create index budget_subcategory_allocations_plan_idx
  on public.budget_subcategory_allocations (plan_id, category_id);

alter table public.budget_subcategories enable row level security;
alter table public.budget_subcategory_allocations enable row level security;

grant select, insert, update on public.budget_subcategories to authenticated;
grant select on public.budget_subcategory_allocations to authenticated;

create policy "Users manage their own budget subcategories"
on public.budget_subcategories for all to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1
    from public.budget_categories category
    where category.id = category_id
      and category.user_id = (select auth.uid())
      and category.deleted_at is null
  )
);

create policy "Users read subcategory allocations for their own plans"
on public.budget_subcategory_allocations for select to authenticated
using (exists (
  select 1
  from public.budget_plans plan
  where plan.id = plan_id and plan.user_id = (select auth.uid())
));

create trigger budget_subcategories_set_updated_at
before update on public.budget_subcategories
for each row execute function public.set_updated_at();

create function public.delete_budget_categories(p_category_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  deleted_count integer;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if coalesce(array_length(p_category_ids, 1), 0) = 0 then
    return 0;
  end if;
  update public.budget_subcategories
  set deleted_at = now()
  where category_id = any(p_category_ids)
    and user_id = current_user_id
    and deleted_at is null;
  update public.budget_categories
  set deleted_at = now()
  where id = any(p_category_ids)
    and user_id = current_user_id
    and deleted_at is null;
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

drop function public.save_budget_plan(date, text, text, text, jsonb, jsonb);

create function public.save_budget_plan(
  p_month date,
  p_currency text,
  p_notes text,
  p_starting_amount_mode text,
  p_allocations jsonb,
  p_card_allocations jsonb,
  p_subcategories jsonb,
  p_subcategory_allocations jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  saved_plan_id uuid;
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
  category_budget numeric(14, 2);
  allocation_amount numeric(14, 2);
  card_id_value uuid;
  card_name_value text;
  subcategory_id_value uuid;
  subcategory_name_value text;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(current_user_id::text), 0);
  if p_month is null
    or p_month <> date_trunc('month', p_month)::date
    or p_month < date_trunc('month', current_date)::date then
    raise exception 'Historical budget months cannot be created or changed' using errcode = '22023';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Choose a valid budget currency' using errcode = '22023';
  end if;
  if p_starting_amount_mode is null
    or p_starting_amount_mode not in ('carry_forward', 'reset_monthly') then
    raise exception 'Choose a valid starting amount behavior' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_allocations), '') <> 'array'
    or coalesce(jsonb_typeof(p_card_allocations), '') <> 'array'
    or coalesce(jsonb_typeof(p_subcategories), '') <> 'array'
    or coalesce(jsonb_typeof(p_subcategory_allocations), '') <> 'array' then
    raise exception 'Budget allocations must be valid lists' using errcode = '22023';
  end if;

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
    where category.id = category_id_value
      and category.user_id = current_user_id
      and category.deleted_at is null;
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

  for entry in select value from jsonb_array_elements(p_subcategory_allocations)
  loop
    category_id_value := nullif(entry ->> 'category_id', '')::uuid;
    subcategory_id_value := nullif(entry ->> 'subcategory_id', '')::uuid;
    allocation_amount := nullif(entry ->> 'amount', '')::numeric;
    if category_id_value is null or subcategory_id_value is null
      or allocation_amount is null or allocation_amount < 0 then
      raise exception 'Each subcategory allocation requires a valid subcategory and non-negative amount' using errcode = '22023';
    end if;
    select draft.name
    into subcategory_name_value
    from jsonb_to_recordset(p_subcategories) as draft(id uuid, category_id uuid, name text)
    where draft.id = subcategory_id_value
      and draft.category_id = category_id_value;
    if not found then
      raise exception 'A budget subcategory is no longer available' using errcode = '22023';
    end if;
    select entry_allocation.amount
    into category_budget
    from jsonb_to_recordset(p_allocations) as entry_allocation(category_id uuid, amount numeric)
    where entry_allocation.category_id = category_id_value;
    if category_budget is null then
      raise exception 'Every subcategory allocation requires a parent category allocation' using errcode = '22023';
    end if;
  end loop;

  for entry in select value from jsonb_array_elements(p_subcategories)
  loop
    subcategory_id_value := nullif(entry ->> 'id', '')::uuid;
    category_id_value := nullif(entry ->> 'category_id', '')::uuid;
    subcategory_name_value := nullif(trim(entry ->> 'name'), '');
    if subcategory_id_value is null or category_id_value is null
      or subcategory_name_value is null
      or length(subcategory_name_value) > 80 then
      raise exception 'Each subcategory requires a valid id, parent category, and name' using errcode = '22023';
    end if;
    if exists (
      select 1
      from public.budget_subcategories subcategory
      where subcategory.id = subcategory_id_value
        and subcategory.user_id <> current_user_id
    ) then
      raise exception 'A budget subcategory is not owned by the current user' using errcode = '42501';
    end if;
    if not exists (
      select 1
      from public.budget_categories category
      where category.id = category_id_value
        and category.user_id = current_user_id
        and category.deleted_at is null
    ) then
      raise exception 'A subcategory parent category is no longer available' using errcode = '22023';
    end if;
  end loop;

  if (select count(*) from jsonb_array_elements(p_subcategories)) <>
    (select count(distinct value ->> 'id') from jsonb_array_elements(p_subcategories)) then
    raise exception 'Each budget subcategory can be saved only once' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_subcategories) as draft(id uuid, category_id uuid, name text)
    group by draft.category_id, lower(trim(draft.name))
    having count(*) > 1
  ) then
    raise exception 'Subcategory names must be unique within a category' using errcode = '22023';
  end if;

  if (select count(*) from jsonb_array_elements(p_subcategory_allocations)) <>
    (select count(distinct value ->> 'subcategory_id') from jsonb_array_elements(p_subcategory_allocations)) then
    raise exception 'Each budget subcategory can be allocated only once' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_allocations) as parent(category_id uuid, amount numeric)
    join public.budget_categories category
      on category.id = parent.category_id
      and category.user_id = current_user_id
    where coalesce((
      select sum(child.amount)
      from jsonb_to_recordset(p_subcategory_allocations)
        as child(category_id uuid, subcategory_id uuid, amount numeric)
      where child.category_id = parent.category_id
    ), 0) + case
      when category.system_key = 'credit_cards' then coalesce((
        select sum(card_child.amount)
        from jsonb_to_recordset(p_card_allocations)
          as card_child(card_id uuid, amount numeric)
      ), 0)
      else 0
    end > parent.amount
  ) then
    raise exception 'Subcategory allocations cannot exceed their parent category budget' using errcode = '22023';
  end if;

  insert into public.budget_plans (
    user_id,
    plan_month,
    currency,
    income_snapshot,
    recurring_income_snapshot,
    starting_amount_snapshot,
    carry_forward_snapshot,
    unallocated_snapshot,
    starting_amount_mode,
    notes
  )
  values (
    current_user_id,
    p_month,
    p_currency,
    0,
    0,
    0,
    0,
    0,
    p_starting_amount_mode,
    coalesce(p_notes, '')
  )
  on conflict (user_id, plan_month) do update
  set currency = excluded.currency,
      starting_amount_mode = excluded.starting_amount_mode,
      notes = excluded.notes
  returning id into saved_plan_id;

  insert into public.budget_subcategories (id, user_id, category_id, name, deleted_at)
  select draft.id, current_user_id, draft.category_id, trim(draft.name), null
  from jsonb_to_recordset(p_subcategories) as draft(id uuid, category_id uuid, name text)
  on conflict (id) do update
  set category_id = excluded.category_id,
      name = excluded.name,
      deleted_at = null,
      updated_at = now()
  where public.budget_subcategories.user_id = current_user_id
    and public.budget_subcategories.id = excluded.id;

  update public.budget_subcategories subcategory
  set deleted_at = now()
  where subcategory.user_id = current_user_id
    and subcategory.deleted_at is null
    and not exists (
      select 1
      from jsonb_to_recordset(p_subcategories) as draft(id uuid, category_id uuid, name text)
      where draft.id = subcategory.id
    );

  delete from public.budget_allocations where plan_id = saved_plan_id;
  delete from public.budget_card_allocations where plan_id = saved_plan_id;
  delete from public.budget_subcategory_allocations where plan_id = saved_plan_id;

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

  for entry in select value from jsonb_array_elements(p_subcategory_allocations)
  loop
    allocation_amount := (entry ->> 'amount')::numeric;
    if allocation_amount > 0 then
      category_id_value := (entry ->> 'category_id')::uuid;
      subcategory_id_value := (entry ->> 'subcategory_id')::uuid;
      select subcategory.name
      into subcategory_name_value
      from public.budget_subcategories subcategory
      where subcategory.id = subcategory_id_value
        and subcategory.category_id = category_id_value
        and subcategory.user_id = current_user_id
        and subcategory.deleted_at is null;
      if not found then
        raise exception 'A budget subcategory is no longer available' using errcode = '22023';
      end if;
      insert into public.budget_subcategory_allocations (
        plan_id, category_id, subcategory_id, subcategory_name, amount
      ) values (
        saved_plan_id, category_id_value, subcategory_id_value, subcategory_name_value, allocation_amount
      );
    end if;
  end loop;

  perform public.refresh_budget_plan_snapshots(current_user_id, p_month);
  return saved_plan_id;
end;
$$;

revoke all on function public.save_budget_plan(date, text, text, text, jsonb, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.delete_budget_categories(uuid[]) from public, anon;
grant execute on function public.delete_budget_categories(uuid[]) to authenticated;
grant execute on function public.save_budget_plan(date, text, text, text, jsonb, jsonb, jsonb, jsonb) to authenticated;
