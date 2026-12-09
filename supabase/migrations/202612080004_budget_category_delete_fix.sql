create or replace function public.delete_budget_categories(p_category_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  requesting_user_id uuid := auth.uid();
  deleted_count integer;
begin
  if requesting_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if coalesce(array_length(p_category_ids, 1), 0) = 0 then
    return 0;
  end if;

  if exists (
    select 1
    from unnest(p_category_ids) as requested(category_id)
    left join public.budget_categories as category
      on category.id = requested.category_id
    where category.id is null
      or category.user_id <> requesting_user_id
  ) then
    raise exception 'A budget category is not available for the current user' using errcode = '42501';
  end if;

  update public.budget_subcategories as subcategory
  set deleted_at = now(),
      updated_at = now()
  where subcategory.category_id = any(p_category_ids)
    and subcategory.user_id = requesting_user_id
    and subcategory.deleted_at is null;

  update public.budget_categories as category
  set deleted_at = now(),
      updated_at = now()
  where category.id = any(p_category_ids)
    and category.user_id = requesting_user_id
    and category.deleted_at is null;

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.delete_budget_categories(uuid[]) from public, anon;
grant execute on function public.delete_budget_categories(uuid[]) to authenticated;
