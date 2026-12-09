alter table public.budget_income_sources
  add column starting_amount_enabled boolean not null default false,
  add column starting_amount numeric(14, 2) not null default 0
    check (starting_amount >= 0),
  add column starting_amount_month date not null
    default (date_trunc('month', current_date)::date)
    check (starting_amount_month = date_trunc('month', starting_amount_month)::date);

alter table public.budget_plans
  add column recurring_income_snapshot numeric(14, 2) not null default 0
    check (recurring_income_snapshot >= 0),
  add column starting_amount_snapshot numeric(14, 2) not null default 0
    check (starting_amount_snapshot >= 0),
  add column carry_forward_snapshot numeric(14, 2) not null default 0
    check (carry_forward_snapshot >= 0),
  add column unallocated_snapshot numeric(14, 2) not null default 0
    check (unallocated_snapshot >= 0),
  add column starting_amount_mode text not null default 'carry_forward'
    check (starting_amount_mode in ('carry_forward', 'reset_monthly'));

alter table public.budget_income_snapshots
  add column starting_amount_enabled boolean not null default false,
  add column starting_amount numeric(14, 2) not null default 0
    check (starting_amount >= 0),
  add column starting_amount_month date not null
    default (date_trunc('month', current_date)::date)
    check (starting_amount_month = date_trunc('month', starting_amount_month)::date);

update public.budget_plans plan
set recurring_income_snapshot = plan.income_snapshot,
    unallocated_snapshot = greatest(
      plan.income_snapshot - coalesce((
        select sum(allocation.amount)
        from public.budget_allocations allocation
        where allocation.plan_id = plan.id
      ), 0),
      0
    );

create function public.stamp_budget_starting_amount_month()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.starting_amount_enabled then
      new.starting_amount_month := date_trunc('month', current_date)::date;
    end if;
  elsif new.starting_amount_enabled and (
    not old.starting_amount_enabled
    or new.starting_amount is distinct from old.starting_amount
  ) then
    new.starting_amount_month := date_trunc('month', current_date)::date;
  end if;
  return new;
end;
$$;

create trigger budget_income_sources_stamp_starting_month
before insert or update on public.budget_income_sources
for each row execute function public.stamp_budget_starting_amount_month();

create function public.refresh_budget_plan_snapshots(p_user_id uuid, p_from_month date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_plan record;
  recurring_total numeric(14, 2);
  starting_total numeric(14, 2);
  carry_forward_total numeric(14, 2);
  available_total numeric(14, 2);
  allocated_total numeric(14, 2);
begin
  for current_plan in
    select plan.id, plan.plan_month, plan.currency, plan.starting_amount_mode
    from public.budget_plans plan
    where plan.user_id = p_user_id
      and plan.plan_month >= p_from_month
    order by plan.plan_month
    for update
  loop
    select coalesce(sum(public.monthly_income_amount(source.amount, source.frequency)), 0)
    into recurring_total
    from public.budget_income_sources source
    where source.user_id = p_user_id
      and source.active
      and source.currency = current_plan.currency;

    if current_plan.starting_amount_mode = 'reset_monthly' then
      carry_forward_total := 0;
      select coalesce(sum(source.starting_amount), 0)
      into starting_total
      from public.budget_income_sources source
      where source.user_id = p_user_id
        and source.active
        and source.starting_amount_enabled
        and source.currency = current_plan.currency
        and source.starting_amount_month <= current_plan.plan_month;
    else
      select plan.unallocated_snapshot
      into carry_forward_total
      from public.budget_plans plan
      where plan.user_id = p_user_id
        and plan.currency = current_plan.currency
        and plan.plan_month < current_plan.plan_month
      order by plan.plan_month desc
      limit 1;
      carry_forward_total := coalesce(carry_forward_total, 0);

      select coalesce(sum(source.starting_amount), 0)
      into starting_total
      from public.budget_income_sources source
      where source.user_id = p_user_id
        and source.active
        and source.starting_amount_enabled
        and source.currency = current_plan.currency
        and source.starting_amount_month <= current_plan.plan_month
        and not exists (
          select 1
          from public.budget_plans prior_plan
          where prior_plan.user_id = p_user_id
            and prior_plan.currency = current_plan.currency
            and prior_plan.plan_month >= source.starting_amount_month
            and prior_plan.plan_month < current_plan.plan_month
        );
    end if;

    available_total := recurring_total + starting_total + carry_forward_total;
    select coalesce(sum(allocation.amount), 0)
    into allocated_total
    from public.budget_allocations allocation
    where allocation.plan_id = current_plan.id;
    if allocated_total > available_total then
      raise exception 'Budget allocations exceed available income for %',
        to_char(current_plan.plan_month, 'YYYY-MM');
    end if;

    update public.budget_plans
    set recurring_income_snapshot = recurring_total,
        starting_amount_snapshot = starting_total,
        carry_forward_snapshot = carry_forward_total,
        income_snapshot = available_total,
        unallocated_snapshot = available_total - allocated_total
    where id = current_plan.id;

    delete from public.budget_income_snapshots
    where plan_id = current_plan.id;
    insert into public.budget_income_snapshots (
      plan_id,
      source_name,
      income_type,
      amount,
      currency,
      frequency,
      monthly_amount,
      starting_amount_enabled,
      starting_amount,
      starting_amount_month
    )
    select
      current_plan.id,
      source.name,
      source.income_type,
      source.amount,
      source.currency,
      source.frequency,
      public.monthly_income_amount(source.amount, source.frequency),
      source.starting_amount_enabled,
      source.starting_amount,
      source.starting_amount_month
    from public.budget_income_sources source
    where source.user_id = p_user_id
      and source.active
      and source.currency = current_plan.currency;
  end loop;
end;
$$;

do $$
declare
  plan_user record;
begin
  for plan_user in
    select distinct user_id
    from public.budget_plans
    where plan_month >= date_trunc('month', current_date)::date
  loop
    perform public.refresh_budget_plan_snapshots(
      plan_user.user_id,
      date_trunc('month', current_date)::date
    );
  end loop;
end;
$$;

create or replace function public.refresh_current_budget_income_snapshots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected_user uuid;
begin
  affected_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(affected_user::text), 0);
  perform public.refresh_budget_plan_snapshots(
    affected_user,
    date_trunc('month', current_date)::date
  );
  return null;
end;
$$;

drop function public.save_budget_plan(date, text, text, jsonb, jsonb);

create function public.save_budget_plan(
  p_month date,
  p_currency text,
  p_notes text,
  p_starting_amount_mode text,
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
    or coalesce(jsonb_typeof(p_card_allocations), '') <> 'array' then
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

  delete from public.budget_allocations where plan_id = saved_plan_id;
  delete from public.budget_card_allocations where plan_id = saved_plan_id;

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

  perform public.refresh_budget_plan_snapshots(current_user_id, p_month);
  return saved_plan_id;
end;
$$;

revoke all on function public.stamp_budget_starting_amount_month() from public, anon;
revoke all on function public.refresh_budget_plan_snapshots(uuid, date) from public, anon;
revoke all on function public.refresh_current_budget_income_snapshots() from public, anon;
revoke all on function public.save_budget_plan(date, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.save_budget_plan(date, text, text, text, jsonb, jsonb) to authenticated;
