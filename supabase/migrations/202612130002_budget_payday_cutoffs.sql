alter table public.budget_plans
  add column if not exists payday_cutoffs jsonb not null default
    '[{"key":"cutoff_1","label":"1st Cutoff","startDay":1,"endDay":15,"incomeSourceIds":[]},{"key":"cutoff_2","label":"2nd Cutoff","startDay":16,"endDay":31,"incomeSourceIds":[]}]'::jsonb;

update public.budget_allocations
set cutoff_1_amount = amount, cutoff_2_amount = 0
where cutoff_1_amount = 0 and cutoff_2_amount = 0 and amount <> 0;

update public.budget_card_allocations
set cutoff_1_amount = amount, cutoff_2_amount = 0
where cutoff_1_amount = 0 and cutoff_2_amount = 0 and amount <> 0;

update public.budget_subcategory_allocations
set cutoff_1_amount = amount, cutoff_2_amount = 0
where cutoff_1_amount = 0 and cutoff_2_amount = 0 and amount <> 0;

alter table public.budget_allocations
  add column if not exists split_mode text not null default 'FULL_1ST',
  add column if not exists cutoff_1_amount numeric(14, 2) not null default 0,
  add column if not exists cutoff_2_amount numeric(14, 2) not null default 0;

alter table public.budget_card_allocations
  add column if not exists split_mode text not null default 'FULL_1ST',
  add column if not exists cutoff_1_amount numeric(14, 2) not null default 0,
  add column if not exists cutoff_2_amount numeric(14, 2) not null default 0;

alter table public.budget_subcategory_allocations
  add column if not exists split_mode text not null default 'FULL_1ST',
  add column if not exists cutoff_1_amount numeric(14, 2) not null default 0,
  add column if not exists cutoff_2_amount numeric(14, 2) not null default 0;

alter table public.budget_allocations
  drop constraint if exists budget_allocations_split_mode_check,
  add constraint budget_allocations_split_mode_check
    check (split_mode in ('FULL_1ST', 'FULL_2ND', 'SPLIT_50_50', 'CUSTOM')),
  drop constraint if exists budget_allocations_split_total_check,
  add constraint budget_allocations_split_total_check
    check (round(cutoff_1_amount + cutoff_2_amount, 2) = round(amount, 2));

alter table public.budget_card_allocations
  drop constraint if exists budget_card_allocations_split_mode_check,
  add constraint budget_card_allocations_split_mode_check
    check (split_mode in ('FULL_1ST', 'FULL_2ND', 'SPLIT_50_50', 'CUSTOM')),
  drop constraint if exists budget_card_allocations_split_total_check,
  add constraint budget_card_allocations_split_total_check
    check (round(cutoff_1_amount + cutoff_2_amount, 2) = round(amount, 2));

alter table public.budget_subcategory_allocations
  drop constraint if exists budget_subcategory_allocations_split_mode_check,
  add constraint budget_subcategory_allocations_split_mode_check
    check (split_mode in ('FULL_1ST', 'FULL_2ND', 'SPLIT_50_50', 'CUSTOM')),
  drop constraint if exists budget_subcategory_allocations_split_total_check,
  add constraint budget_subcategory_allocations_split_total_check
    check (round(cutoff_1_amount + cutoff_2_amount, 2) = round(amount, 2));

create or replace function public.copy_budget_cutoff_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  previous_cutoffs jsonb;
begin
  if new.payday_cutoffs = '[{"key":"cutoff_1","label":"1st Cutoff","startDay":1,"endDay":15,"incomeSourceIds":[]},{"key":"cutoff_2","label":"2nd Cutoff","startDay":16,"endDay":31,"incomeSourceIds":[]}]'::jsonb then
    select prior.payday_cutoffs
    into previous_cutoffs
    from public.budget_plans prior
    where prior.user_id = new.user_id
      and prior.currency = new.currency
      and prior.plan_month < new.plan_month
    order by prior.plan_month desc
    limit 1;
    if previous_cutoffs is not null then
      new.payday_cutoffs := previous_cutoffs;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists budget_plans_copy_cutoff_defaults on public.budget_plans;
create trigger budget_plans_copy_cutoff_defaults
before insert on public.budget_plans
for each row execute function public.copy_budget_cutoff_defaults();

create or replace function public.copy_budget_allocation_split()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  previous_amount numeric(14, 2);
  previous_first numeric(14, 2);
  previous_mode text;
begin
  if tg_table_name = 'budget_allocations' then
    select prior.amount, prior.cutoff_1_amount, prior.split_mode
    into previous_amount, previous_first, previous_mode
    from public.budget_plans owner_plan
    join public.budget_allocations prior
      on prior.category_id = new.category_id
    join public.budget_plans prior_plan on prior_plan.id = prior.plan_id
    where owner_plan.id = new.plan_id
      and prior_plan.user_id = owner_plan.user_id
      and prior_plan.currency = owner_plan.currency
      and prior_plan.plan_month < owner_plan.plan_month
    order by prior_plan.plan_month desc
    limit 1;
  elsif tg_table_name = 'budget_card_allocations' then
    select prior.amount, prior.cutoff_1_amount, prior.split_mode
    into previous_amount, previous_first, previous_mode
    from public.budget_plans owner_plan
    join public.budget_card_allocations prior on prior.card_id = new.card_id
    join public.budget_plans prior_plan on prior_plan.id = prior.plan_id
    where owner_plan.id = new.plan_id
      and prior_plan.user_id = owner_plan.user_id
      and prior_plan.currency = owner_plan.currency
      and prior_plan.plan_month < owner_plan.plan_month
    order by prior_plan.plan_month desc
    limit 1;
  else
    select prior.amount, prior.cutoff_1_amount, prior.split_mode
    into previous_amount, previous_first, previous_mode
    from public.budget_plans owner_plan
    join public.budget_subcategory_allocations prior on prior.subcategory_id = new.subcategory_id
    join public.budget_plans prior_plan on prior_plan.id = prior.plan_id
    where owner_plan.id = new.plan_id
      and prior_plan.user_id = owner_plan.user_id
      and prior_plan.currency = owner_plan.currency
      and prior_plan.plan_month < owner_plan.plan_month
    order by prior_plan.plan_month desc
    limit 1;
  end if;

  if previous_mode is not null and previous_amount > 0 then
    new.split_mode := previous_mode;
    if previous_mode = 'FULL_1ST' then
      new.cutoff_1_amount := new.amount;
      new.cutoff_2_amount := 0;
    elsif previous_mode = 'FULL_2ND' then
      new.cutoff_1_amount := 0;
      new.cutoff_2_amount := new.amount;
    else
      new.cutoff_1_amount := round(new.amount * previous_first / previous_amount, 2);
      new.cutoff_2_amount := round(new.amount - new.cutoff_1_amount, 2);
    end if;
  else
    new.cutoff_1_amount := new.amount;
    new.cutoff_2_amount := 0;
  end if;
  return new;
end;
$$;

drop trigger if exists budget_allocations_copy_split on public.budget_allocations;
create trigger budget_allocations_copy_split
before insert on public.budget_allocations
for each row execute function public.copy_budget_allocation_split();

drop trigger if exists budget_card_allocations_copy_split on public.budget_card_allocations;
create trigger budget_card_allocations_copy_split
before insert on public.budget_card_allocations
for each row execute function public.copy_budget_allocation_split();

drop trigger if exists budget_subcategory_allocations_copy_split on public.budget_subcategory_allocations;
create trigger budget_subcategory_allocations_copy_split
before insert on public.budget_subcategory_allocations
for each row execute function public.copy_budget_allocation_split();

create or replace function public.save_budget_cutoff_plan(
  p_month date,
  p_cutoffs jsonb,
  p_splits jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  saved_plan_id uuid;
  entry jsonb;
  split_total numeric(14, 2);
  split_first numeric(14, 2);
  split_second numeric(14, 2);
  split_kind text;
  item_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  select plan.id into saved_plan_id
  from public.budget_plans plan
  where plan.user_id = current_user_id and plan.plan_month = p_month;
  if saved_plan_id is null then
    raise exception 'Budget plan not found' using errcode = '22023';
  end if;
  if jsonb_typeof(p_cutoffs) <> 'array' or jsonb_array_length(p_cutoffs) <> 2
    or jsonb_typeof(p_splits) <> 'array' then
    raise exception 'Payday cutoff settings must be valid lists' using errcode = '22023';
  end if;

  update public.budget_plans
  set payday_cutoffs = p_cutoffs
  where id = saved_plan_id and closed_at is null;

  for entry in select value from jsonb_array_elements(p_splits)
  loop
    split_kind := entry ->> 'kind';
    item_id := nullif(entry ->> 'item_id', '')::uuid;
    split_first := round(coalesce((entry ->> 'cutoff_1_amount')::numeric, 0), 2);
    split_second := round(coalesce((entry ->> 'cutoff_2_amount')::numeric, 0), 2);
    split_total := round(split_first + split_second, 2);
    if split_first < 0 or split_second < 0
      or coalesce(entry ->> 'split_mode', '') not in ('FULL_1ST', 'FULL_2ND', 'SPLIT_50_50', 'CUSTOM') then
      raise exception 'Payday split amounts must be non-negative and use a valid split mode' using errcode = '22023';
    end if;

    if split_kind = 'category' then
      update public.budget_allocations
      set split_mode = entry ->> 'split_mode',
          cutoff_1_amount = split_first,
          cutoff_2_amount = split_second
      where plan_id = saved_plan_id and category_id = item_id and round(amount, 2) = split_total;
    elsif split_kind = 'card' then
      update public.budget_card_allocations
      set split_mode = entry ->> 'split_mode',
          cutoff_1_amount = split_first,
          cutoff_2_amount = split_second
      where plan_id = saved_plan_id and card_id = item_id and round(amount, 2) = split_total;
    elsif split_kind = 'subcategory' then
      update public.budget_subcategory_allocations
      set split_mode = entry ->> 'split_mode',
          cutoff_1_amount = split_first,
          cutoff_2_amount = split_second
      where plan_id = saved_plan_id and subcategory_id = item_id and round(amount, 2) = split_total;
    else
      raise exception 'Unknown payday split item type' using errcode = '22023';
    end if;

    if not found then
      raise exception 'Payday split amounts must equal the item total allocation' using errcode = '22023';
    end if;
  end loop;

  return saved_plan_id;
end;
$$;

revoke all on function public.save_budget_cutoff_plan(date, jsonb, jsonb) from public, anon;
grant execute on function public.save_budget_cutoff_plan(date, jsonb, jsonb) to authenticated;
