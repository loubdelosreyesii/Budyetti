drop policy if exists "Users can manage items in their own grocery carts"
on public.grocery_items;

create policy "Users can manage items in their own grocery carts"
on public.grocery_items for all to authenticated
using (
  exists (
    select 1 from public.grocery_carts cart
    where cart.id = cart_id and cart.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.grocery_carts cart
    where cart.id = cart_id and cart.user_id = (select auth.uid())
  )
);

create or replace function public.guard_grocery_cart_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'completed' and new.status <> old.status then
    raise exception 'Completed grocery carts cannot be reopened';
  end if;
  if new.status = 'completed' then
    if old.status <> 'completed'
      and not exists (select 1 from public.grocery_items item where item.cart_id = old.id) then
      raise exception 'Add at least one item before completing this cart';
    end if;
    select coalesce(sum(item.quantity * item.unit_price), 0)
    into new.total
    from public.grocery_items item
    where item.cart_id = old.id;
    new.completed_at := coalesce(old.completed_at, new.completed_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists grocery_items_completion_guard on public.grocery_items;
drop function if exists public.guard_grocery_item_update();

create function public.sync_completed_grocery_cart_total()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.grocery_carts cart
    set total = (
      select coalesce(sum(item.quantity * item.unit_price), 0)
      from public.grocery_items item
      where item.cart_id = old.cart_id
    )
    where cart.id = old.cart_id and cart.status = 'completed';
    return old;
  elsif tg_op = 'UPDATE' then
    if old.cart_id <> new.cart_id then
      update public.grocery_carts cart
      set total = (
        select coalesce(sum(item.quantity * item.unit_price), 0)
        from public.grocery_items item
        where item.cart_id = old.cart_id
      )
      where cart.id = old.cart_id and cart.status = 'completed';
    end if;
  end if;

  update public.grocery_carts cart
  set total = (
    select coalesce(sum(item.quantity * item.unit_price), 0)
    from public.grocery_items item
    where item.cart_id = new.cart_id
  )
  where cart.id = new.cart_id and cart.status = 'completed';
  return new;
end;
$$;

create trigger grocery_items_sync_completed_cart_total
after insert or update or delete on public.grocery_items
for each row execute function public.sync_completed_grocery_cart_total();

create or replace function public.reuse_grocery_items(p_cart_id uuid, p_items jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  source_item jsonb;
  matching_item_id uuid;
  copied_count integer := 0;
  item_quantity numeric;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if jsonb_typeof(p_items) <> 'array' then
    raise exception 'Items must be a JSON array' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.grocery_carts cart
    where cart.id = p_cart_id and cart.user_id = current_user_id
  ) then
    raise exception 'Grocery cart not found' using errcode = 'P0002';
  end if;

  for source_item in select value from jsonb_array_elements(p_items)
  loop
    item_quantity := (source_item ->> 'quantity')::numeric;
    if item_quantity <= 0 then
      raise exception 'Item quantity must be greater than zero' using errcode = '22023';
    end if;
    select item.id into matching_item_id
    from public.grocery_items item
    where item.cart_id = p_cart_id
      and lower(item.name) = lower(trim(source_item ->> 'name'))
      and lower(item.unit) = lower(trim(source_item ->> 'unit'))
    limit 1;
    if matching_item_id is null then
      insert into public.grocery_items (cart_id, name, quantity, unit, unit_price)
      values (
        p_cart_id,
        trim(source_item ->> 'name'),
        item_quantity,
        trim(source_item ->> 'unit'),
        (source_item ->> 'unit_price')::numeric
      );
    else
      update public.grocery_items
      set quantity = quantity + item_quantity
      where id = matching_item_id;
    end if;
    matching_item_id := null;
    copied_count := copied_count + 1;
  end loop;
  return copied_count;
end;
$$;

create or replace function public.import_grocery_items(p_cart_id uuid, p_items jsonb)
returns setof public.grocery_items
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  cart_status text;
  source_item jsonb;
  item_name text;
  item_unit text;
  item_quantity numeric;
  item_price numeric;
  duplicate_item_id uuid;
  duplicate_strategy text;
  existing_name text;
  existing_unit text;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if jsonb_typeof(p_items) <> 'array' then
    raise exception 'Items must be a JSON array' using errcode = '22023';
  end if;
  select cart.status into cart_status
  from public.grocery_carts cart
  where cart.id = p_cart_id and cart.user_id = current_user_id
  for update;
  if cart_status is null then
    raise exception 'Grocery cart not found' using errcode = 'P0002';
  end if;

  for source_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(source_item) <> 'object' then
      raise exception 'Each imported item must be an object' using errcode = '22023';
    end if;
    item_name := trim(source_item ->> 'name');
    item_unit := trim(source_item ->> 'unit');
    item_quantity := (source_item ->> 'quantity')::numeric;
    item_price := (source_item ->> 'unit_price')::numeric;
    duplicate_item_id := nullif(source_item ->> 'duplicate_item_id', '')::uuid;
    duplicate_strategy := coalesce(source_item ->> 'duplicate_strategy', 'add');

    if item_name is null or length(item_name) not between 1 and 100 then
      raise exception 'Imported item names must be between 1 and 100 characters' using errcode = '22023';
    end if;
    if item_unit is null or length(item_unit) not between 1 and 20 then
      raise exception 'Imported item units must be between 1 and 20 characters' using errcode = '22023';
    end if;
    if item_quantity is null or item_quantity <= 0 then
      raise exception 'Imported quantities must be greater than zero' using errcode = '22023';
    end if;
    if item_price is null or item_price < 0 then
      raise exception 'Imported prices cannot be negative' using errcode = '22023';
    end if;

    if duplicate_item_id is null then
      if duplicate_strategy <> 'add' then
        raise exception 'Choose a current item before applying a duplicate action' using errcode = '22023';
      end if;
      insert into public.grocery_items (cart_id, name, quantity, unit, unit_price)
      values (p_cart_id, item_name, item_quantity, item_unit, item_price);
    else
      select item.name, item.unit
      into existing_name, existing_unit
      from public.grocery_items item
      where item.id = duplicate_item_id and item.cart_id = p_cart_id
      for update;
      if existing_name is null
        or lower(existing_name) <> lower(item_name)
        or lower(existing_unit) <> lower(item_unit) then
        raise exception 'A duplicate item changed while this file was being reviewed' using errcode = '40001';
      end if;
      if duplicate_strategy = 'update' then
        update public.grocery_items
        set name = item_name,
            quantity = item_quantity,
            unit = item_unit,
            unit_price = item_price
        where id = duplicate_item_id;
      elsif duplicate_strategy = 'merge' then
        update public.grocery_items
        set quantity = quantity + item_quantity
        where id = duplicate_item_id;
      elsif duplicate_strategy <> 'skip' then
        raise exception 'Unsupported duplicate action' using errcode = '22023';
      end if;
    end if;
  end loop;

  return query
  select item.*
  from public.grocery_items item
  where item.cart_id = p_cart_id
  order by item.created_at, item.id;
end;
$$;
