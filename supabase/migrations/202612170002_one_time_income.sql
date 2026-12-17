-- Money received once, such as a side job. It counts toward the budget of the month it was
-- received and never repeats, so it is kept apart from the recurring income sources.
create table public.budget_one_time_income (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  income_type text not null default 'others' check (income_type in (
    'salary', 'business', 'freelance', 'commission', 'allowance',
    'rental_income', 'investment_income', 'others'
  )),
  amount numeric(14, 2) not null check (amount > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  received_on date not null check (received_on >= date '2000-01-01'),
  notes text not null default '' check (length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index budget_one_time_income_user_date_idx
  on public.budget_one_time_income (user_id, received_on desc);

alter table public.budget_one_time_income enable row level security;

grant select, insert, update, delete on public.budget_one_time_income to authenticated;

create policy "Users manage their own one-time income"
on public.budget_one_time_income for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

alter table public.budget_plans
  add column one_time_income_snapshot numeric(14, 2) not null default 0
    check (one_time_income_snapshot >= 0);

create function public.guard_one_time_income()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'Income cannot be moved to another account' using errcode = '42501';
  end if;
  -- One day of slack covers time zones that are ahead of the database clock.
  if (tg_op = 'INSERT' or new.received_on is distinct from old.received_on)
    and new.received_on > current_date + 1 then
    raise exception 'One-time income cannot be dated in the future' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_one_time_income() from public, anon;

create trigger budget_one_time_income_validate
before insert or update on public.budget_one_time_income
for each row execute function public.guard_one_time_income();

create trigger budget_one_time_income_set_updated_at
before update on public.budget_one_time_income
for each row execute function public.set_updated_at();

-- Same as before, plus the one-time income received in each plan's month.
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
  one_time_total numeric(14, 2);
  carry_forward_total numeric(14, 2);
  available_total numeric(14, 2);
  allocated_total numeric(14, 2);
begin
  for current_plan in
    select plan.id, plan.plan_month, plan.currency, plan.starting_amount_mode,
      plan.recurring_income_snapshot, plan.carry_forward_snapshot, plan.income_source_mode
    from public.budget_plans plan
    where plan.user_id = p_user_id
      and plan.plan_month >= p_from_month
      and plan.closed_at is null
    order by plan.plan_month
    for update
  loop
    select coalesce(sum(entry.amount), 0)
    into one_time_total
    from public.budget_one_time_income entry
    where entry.user_id = p_user_id
      and entry.currency = current_plan.currency
      and entry.received_on >= current_plan.plan_month
      and entry.received_on < (current_plan.plan_month + interval '1 month')::date;

    if current_plan.income_source_mode = 'manual' then
      available_total := current_plan.recurring_income_snapshot
        + current_plan.carry_forward_snapshot + one_time_total;
      select coalesce(sum(allocation.amount), 0)
      into allocated_total
      from public.budget_allocations allocation
      where allocation.plan_id = current_plan.id;
      if allocated_total > available_total then
        raise exception 'Budget allocations exceed available income for %',
          to_char(current_plan.plan_month, 'YYYY-MM');
      end if;
      update public.budget_plans
      set one_time_income_snapshot = one_time_total,
          income_snapshot = available_total,
          unallocated_snapshot = available_total - allocated_total
      where id = current_plan.id;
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

    available_total := recurring_total + starting_total + carry_forward_total + one_time_total;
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
        one_time_income_snapshot = one_time_total,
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

-- Same as before, plus one-time income for budgets with manually entered income. Also fixes the
-- snapshot insert, where "entry" named both a variable and a column and made every manual setup fail.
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
  one_time_total numeric(14, 2);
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
    select plan.carry_forward_snapshot, plan.one_time_income_snapshot
    into carry_total, one_time_total
    from public.budget_plans plan
    where plan.id = saved_plan_id;
    select coalesce(sum(allocation.amount), 0)
    into allocated_total
    from public.budget_allocations allocation
    where allocation.plan_id = saved_plan_id;
    if allocated_total > manual_income + carry_total + one_time_total then
      raise exception 'Budget allocations exceed available income' using errcode = '22023';
    end if;

    delete from public.budget_income_snapshots where plan_id = saved_plan_id;
    insert into public.budget_income_snapshots (
      plan_id, source_name, income_type, amount, currency, frequency,
      monthly_amount, starting_amount_enabled, starting_amount, starting_amount_month
    )
    select
      saved_plan_id, trim(income_row.item ->> 'name'), 'others',
      round((income_row.item ->> 'amount')::numeric, 2), p_currency, 'monthly',
      round((income_row.item ->> 'amount')::numeric, 2), false, 0, p_month
    from jsonb_array_elements(p_income_entries) as income_row(item);

    update public.budget_plans
    set recurring_income_snapshot = manual_income,
        starting_amount_snapshot = 0,
        income_snapshot = manual_income + carry_total + one_time_total,
        unallocated_snapshot = manual_income + carry_total + one_time_total - allocated_total,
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

-- Updates open budgets from the current month on. Past and closed budgets keep their totals.
create trigger budget_one_time_income_refresh_snapshots
after insert or update or delete on public.budget_one_time_income
for each row execute function public.refresh_current_budget_income_snapshots();
