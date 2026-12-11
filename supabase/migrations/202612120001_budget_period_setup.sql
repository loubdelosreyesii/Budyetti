alter table public.budget_plans
  add column period_start_date date,
  add column period_end_date date,
  add column frequency text not null default 'monthly'
    check (frequency in ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
  add column income_source_mode text not null default 'existing'
    check (income_source_mode in ('existing', 'manual')),
  add column closed_at timestamptz;

update public.budget_plans
set period_start_date = plan_month,
    period_end_date = (plan_month + interval '1 month - 1 day')::date
where period_start_date is null
  or period_end_date is null;

alter table public.budget_plans
  alter column period_start_date set not null,
  alter column period_end_date set not null,
  add constraint budget_plans_period_dates_check check (period_end_date > period_start_date);

create function public.set_budget_plan_period_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.period_start_date := coalesce(new.period_start_date, new.plan_month);
  new.period_end_date := coalesce(
    new.period_end_date,
    (new.plan_month + interval '1 month - 1 day')::date
  );
  return new;
end;
$$;

create trigger budget_plans_set_period_defaults
before insert on public.budget_plans
for each row execute function public.set_budget_plan_period_defaults();

create or replace function public.refresh_budget_plan_snapshots(p_user_id uuid, p_from_month date)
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
    select plan.id, plan.plan_month, plan.currency, plan.starting_amount_mode,
      plan.income_snapshot, plan.income_source_mode
    from public.budget_plans plan
    where plan.user_id = p_user_id
      and plan.plan_month >= p_from_month
      and plan.closed_at is null
    order by plan.plan_month
    for update
  loop
    if current_plan.income_source_mode = 'manual' then
      select coalesce(sum(allocation.amount), 0)
      into allocated_total
      from public.budget_allocations allocation
      where allocation.plan_id = current_plan.id;
      if allocated_total > current_plan.income_snapshot then
        raise exception 'Budget allocations exceed available income for %',
          to_char(current_plan.plan_month, 'YYYY-MM');
      end if;
      continue;
    end if;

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
      plan_id, source_name, income_type, amount, currency, frequency,
      monthly_amount, starting_amount_enabled, starting_amount, starting_amount_month
    )
    select
      current_plan.id, source.name, source.income_type, source.amount, source.currency,
      source.frequency, public.monthly_income_amount(source.amount, source.frequency),
      source.starting_amount_enabled, source.starting_amount, source.starting_amount_month
    from public.budget_income_sources source
    where source.user_id = p_user_id
      and source.active
      and source.currency = current_plan.currency;
  end loop;
end;
$$;

create or replace function public.refresh_current_budget_category_snapshots()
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
      and plan.plan_month >= date_trunc('month', current_date)::date
      and plan.closed_at is null;
  end if;
  return null;
end;
$$;

create or replace function public.guard_budget_plan_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.closed_at is not null and new is distinct from old then
    raise exception 'Closed budget periods are read-only';
  end if;
  if old.plan_month < date_trunc('month', current_date)::date
    and (new.plan_month, new.currency, new.income_snapshot, new.notes)
      is distinct from (old.plan_month, old.currency, old.income_snapshot, old.notes) then
    raise exception 'Historical budget plans cannot be changed';
  end if;
  return new;
end;
$$;

create or replace function public.close_budget_period(p_plan_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  closed_plan public.budget_plans%rowtype;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(current_user_id::text), 1);
  select *
  into closed_plan
  from public.budget_plans plan
  where plan.id = p_plan_id
    and plan.user_id = current_user_id
    and plan.plan_month = date_trunc('month', current_date)::date
  for update;
  if not found then
    raise exception 'Only the current active budget can be closed' using errcode = '22023';
  end if;
  if closed_plan.closed_at is not null then
    raise exception 'This budget period is already closed' using errcode = '22023';
  end if;

  update public.budget_plans
  set closed_at = now()
  where id = closed_plan.id;
  return closed_plan.id;
end;
$$;

create or replace function public.create_budget_period_from_setup(
  p_month date,
  p_start_date date,
  p_end_date date,
  p_frequency text,
  p_currency text,
  p_notes text,
  p_starting_amount_mode text,
  p_income_entries jsonb,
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
  manual_income numeric(14, 2) := 0;
  allocated_total numeric(14, 2);
  carry_total numeric(14, 2);
  entry jsonb;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(current_user_id::text), 2);
  if p_month <> date_trunc('month', p_start_date)::date
    or p_start_date >= p_end_date
    or p_frequency not in ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly') then
    raise exception 'Choose a valid budget period' using errcode = '22023';
  end if;
  if exists (
    select 1
    from public.budget_plans plan
    where plan.user_id = current_user_id
      and daterange(plan.period_start_date, plan.period_end_date, '[]')
        && daterange(p_start_date, p_end_date, '[]')
      and plan.closed_at is null
  ) then
    raise exception 'This period overlaps an existing active budget' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.budget_plans plan
    where plan.user_id = current_user_id and plan.plan_month = p_month
  ) then
    raise exception 'A budget already exists for this month' using errcode = '22023';
  end if;

  if p_income_entries is not null then
    if jsonb_typeof(p_income_entries) <> 'array' then
      raise exception 'Manual income must be a valid list' using errcode = '22023';
    end if;
    for entry in select value from jsonb_array_elements(p_income_entries)
    loop
      if nullif(trim(entry ->> 'name'), '') is null
        or nullif(entry ->> 'amount', '') is null
        or nullif(entry ->> 'amount', '')::numeric < 0 then
        raise exception 'Each income entry requires a name and non-negative amount' using errcode = '22023';
      end if;
      manual_income := manual_income + round((entry ->> 'amount')::numeric, 2);
    end loop;
    carry_total := case
      when p_starting_amount_mode = 'carry_forward' then coalesce((
        select plan.unallocated_snapshot
        from public.budget_plans plan
        where plan.user_id = current_user_id
          and plan.currency = p_currency
          and plan.plan_month < p_month
        order by plan.plan_month desc
        limit 1
      ), 0)
      else 0
    end;
    insert into public.budget_plans (
      user_id, plan_month, period_start_date, period_end_date, frequency,
      currency, income_snapshot, recurring_income_snapshot,
      starting_amount_snapshot, carry_forward_snapshot, unallocated_snapshot,
      starting_amount_mode, income_source_mode, notes
    )
    values (
      current_user_id, p_month, p_start_date, p_end_date, p_frequency,
      p_currency, manual_income + carry_total, manual_income, 0,
      carry_total, manual_income + carry_total,
      p_starting_amount_mode, 'manual', coalesce(p_notes, '')
    );
  end if;

  saved_plan_id := public.save_budget_plan(
    p_month,
    p_currency,
    p_notes,
    p_starting_amount_mode,
    p_allocations,
    p_card_allocations,
    p_subcategories,
    p_subcategory_allocations
  );

  if p_income_entries is not null then
    select plan.carry_forward_snapshot
    into carry_total
    from public.budget_plans plan
    where plan.id = saved_plan_id;
    select coalesce(sum(allocation.amount), 0)
    into allocated_total
    from public.budget_allocations allocation
    where allocation.plan_id = saved_plan_id;
    if allocated_total > manual_income + carry_total then
      raise exception 'Budget allocations exceed available income' using errcode = '22023';
    end if;

    delete from public.budget_income_snapshots where plan_id = saved_plan_id;
    insert into public.budget_income_snapshots (
      plan_id, source_name, income_type, amount, currency, frequency,
      monthly_amount, starting_amount_enabled, starting_amount, starting_amount_month
    )
    select
      saved_plan_id, trim(entry ->> 'name'), 'others',
      round((entry ->> 'amount')::numeric, 2), p_currency, 'monthly',
      round((entry ->> 'amount')::numeric, 2), false, 0, p_month
    from jsonb_array_elements(p_income_entries) entry;

    update public.budget_plans
    set recurring_income_snapshot = manual_income,
        starting_amount_snapshot = 0,
        income_snapshot = manual_income + carry_total,
        unallocated_snapshot = manual_income + carry_total - allocated_total,
        income_source_mode = 'manual'
    where id = saved_plan_id;
  end if;

  update public.budget_plans
  set period_start_date = p_start_date,
      period_end_date = p_end_date,
      frequency = p_frequency,
      starting_amount_mode = p_starting_amount_mode
  where id = saved_plan_id;

  return saved_plan_id;
end;
$$;

revoke all on function public.close_budget_period(uuid) from public, anon;
revoke all on function public.create_budget_period_from_setup(
  date, date, date, text, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb
) from public, anon;
grant execute on function public.close_budget_period(uuid) to authenticated;
grant execute on function public.create_budget_period_from_setup(
  date, date, date, text, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb
) to authenticated;
