create or replace function public.save_budget_cutoff_plan(
  p_month date,
  p_cutoffs jsonb,
  p_splits jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  saved_plan_id uuid;
  entry jsonb;
  split_kind text;
  item_id uuid;
  item_label text;
  saved_allocation numeric(14, 2);
  item_split_mode text;
  split_first numeric(14, 2);
  split_second numeric(14, 2);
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
    item_split_mode := coalesce(entry ->> 'split_mode', '');

    if item_split_mode not in ('FULL_1ST', 'FULL_2ND', 'SPLIT_50_50', 'CUSTOM') then
      raise exception 'Payday split mode must be valid' using errcode = '22023';
    end if;

    if split_kind = 'category' then
      select round(allocation.amount, 2), allocation.category_name
      into saved_allocation, item_label
      from public.budget_allocations allocation
      where allocation.plan_id = saved_plan_id and allocation.category_id = item_id;
    elsif split_kind = 'card' then
      select round(allocation.amount, 2), allocation.card_name
      into saved_allocation, item_label
      from public.budget_card_allocations allocation
      where allocation.plan_id = saved_plan_id and allocation.card_id = item_id;
    elsif split_kind = 'subcategory' then
      select round(allocation.amount, 2), allocation.subcategory_name
      into saved_allocation, item_label
      from public.budget_subcategory_allocations allocation
      where allocation.plan_id = saved_plan_id and allocation.subcategory_id = item_id;
    else
      raise exception 'Unknown payday split item type' using errcode = '22023';
    end if;

    if not found then
      raise exception 'The payday split item is no longer available' using errcode = '22023';
    end if;

    if item_split_mode = 'FULL_1ST' then
      split_first := saved_allocation;
      split_second := 0;
    elsif item_split_mode = 'FULL_2ND' then
      split_first := 0;
      split_second := saved_allocation;
    elsif item_split_mode = 'SPLIT_50_50' then
      split_first := round(saved_allocation / 2, 2);
      split_second := round(saved_allocation - split_first, 2);
    else
      split_first := round(coalesce((entry ->> 'cutoff_1_amount')::numeric, 0), 2);
      if split_first < 0 or split_first > saved_allocation then
        raise exception 'The % payday split must stay within its saved allocation', item_label
          using errcode = '22023';
      end if;
      split_second := round(saved_allocation - split_first, 2);
    end if;

    if split_kind = 'category' then
      update public.budget_allocations
      set split_mode = item_split_mode,
          cutoff_1_amount = split_first,
          cutoff_2_amount = split_second
      where plan_id = saved_plan_id and category_id = item_id;
    elsif split_kind = 'card' then
      update public.budget_card_allocations
      set split_mode = item_split_mode,
          cutoff_1_amount = split_first,
          cutoff_2_amount = split_second
      where plan_id = saved_plan_id and card_id = item_id;
    else
      update public.budget_subcategory_allocations
      set split_mode = item_split_mode,
          cutoff_1_amount = split_first,
          cutoff_2_amount = split_second
      where plan_id = saved_plan_id and subcategory_id = item_id;
    end if;
  end loop;

  return saved_plan_id;
end;
$$;

revoke all on function public.save_budget_cutoff_plan(date, jsonb, jsonb) from public, anon;
grant execute on function public.save_budget_cutoff_plan(date, jsonb, jsonb) to authenticated;
