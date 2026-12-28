-- The loan sync trigger predates payday cutoffs. When a synced allocation
-- already existed it updated only `amount`, leaving stale cutoff amounts that
-- violated budget_allocations_split_total_check and blocked the loan save.
-- Rescale the existing split (keeping its mode) to the new amount instead.
create or replace function public.sync_loan_budget_allocations()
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
        insert into public.budget_allocations as allocation (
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
            category_notes = excluded.category_notes,
            split_mode = case
              when allocation.split_mode = 'CUSTOM' and allocation.amount <= 0 then 'FULL_1ST'
              else allocation.split_mode
            end,
            cutoff_1_amount = case
              when allocation.split_mode = 'FULL_2ND' then 0
              when allocation.split_mode = 'SPLIT_50_50' then round(excluded.amount / 2, 2)
              when allocation.split_mode = 'CUSTOM' and allocation.amount > 0
                then least(excluded.amount,
                  round(excluded.amount * allocation.cutoff_1_amount / allocation.amount, 2))
              else excluded.amount
            end,
            cutoff_2_amount = case
              when allocation.split_mode = 'FULL_2ND' then excluded.amount
              when allocation.split_mode = 'SPLIT_50_50'
                then excluded.amount - round(excluded.amount / 2, 2)
              when allocation.split_mode = 'CUSTOM' and allocation.amount > 0
                then excluded.amount - least(excluded.amount,
                  round(excluded.amount * allocation.cutoff_1_amount / allocation.amount, 2))
              else 0
            end;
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
