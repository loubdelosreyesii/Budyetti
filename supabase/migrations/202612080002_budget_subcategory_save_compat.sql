alter table public.budget_subcategories
  drop constraint if exists budget_subcategories_category_id_name_key;

create unique index if not exists budget_subcategories_active_name_idx
  on public.budget_subcategories (category_id, name)
  where deleted_at is null;

do $$
begin
  if to_regprocedure(
    'public.save_budget_plan(date,text,text,text,jsonb,jsonb,jsonb)'
  ) is not null then
    execute $function$
      create or replace function public.save_budget_plan(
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
      as $body$
      declare
        current_user_id uuid := auth.uid();
        entry jsonb;
        subcategory_id_value uuid;
        category_id_value uuid;
        subcategory_name_value text;
      begin
        if current_user_id is null then
          raise exception 'Authentication required' using errcode = '28000';
        end if;
        if coalesce(jsonb_typeof(p_subcategories), '') <> 'array' then
          raise exception 'Budget subcategories must be a valid list' using errcode = '22023';
        end if;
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

        for entry in select value from jsonb_array_elements(p_subcategories)
        loop
          subcategory_id_value := nullif(entry ->> 'id', '')::uuid;
          category_id_value := nullif(entry ->> 'category_id', '')::uuid;
          subcategory_name_value := nullif(trim(entry ->> 'name'), '');
          if subcategory_id_value is null
            or category_id_value is null
            or subcategory_name_value is null
            or length(subcategory_name_value) > 80 then
            raise exception 'Each subcategory requires a valid id, parent category, and name' using errcode = '22023';
          end if;
          if exists (
            select 1
            from public.budget_subcategories existing
            where existing.id = subcategory_id_value
              and existing.user_id <> current_user_id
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

        insert into public.budget_subcategories (
          id,
          user_id,
          category_id,
          name,
          deleted_at
        )
        select
          draft.id,
          current_user_id,
          draft.category_id,
          trim(draft.name),
          null
        from jsonb_to_recordset(p_subcategories)
          as draft(id uuid, category_id uuid, name text)
        on conflict (id) do update
        set category_id = excluded.category_id,
            name = excluded.name,
            deleted_at = null,
            updated_at = now()
        where public.budget_subcategories.user_id = current_user_id;

        update public.budget_subcategories subcategory
        set deleted_at = now(),
            updated_at = now()
        where subcategory.user_id = current_user_id
          and subcategory.deleted_at is null
          and not exists (
            select 1
            from jsonb_to_recordset(p_subcategories)
              as draft(id uuid, category_id uuid, name text)
            where draft.id = subcategory.id
          );

        return public.save_budget_plan(
          p_month,
          p_currency,
          p_notes,
          p_starting_amount_mode,
          p_allocations,
          p_card_allocations,
          p_subcategory_allocations
        );
      end;
      $body$;
    $function$;
  end if;
end;
$$;

do $$
begin
  if to_regprocedure(
    'public.save_budget_plan(date,text,text,text,jsonb,jsonb,jsonb,jsonb)'
  ) is not null then
    revoke all on function public.save_budget_plan(
      date,
      text,
      text,
      text,
      jsonb,
      jsonb,
      jsonb,
      jsonb
    ) from public, anon;
    grant execute on function public.save_budget_plan(
      date,
      text,
      text,
      text,
      jsonb,
      jsonb,
      jsonb,
      jsonb
    ) to authenticated;
  end if;
end;
$$;
