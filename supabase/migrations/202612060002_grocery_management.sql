create table public.grocery_carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  frequency text not null check (
    frequency in ('daily', 'weekly', 'biweekly', 'twice_monthly', 'monthly', 'custom_range')
  ),
  start_date date not null,
  end_date date not null,
  currency char(3) not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  total numeric(14, 2) not null default 0 check (total >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (start_date <= end_date),
  unique (id, user_id)
);

create table public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.grocery_carts (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  quantity numeric(12, 3) not null check (quantity > 0),
  unit text not null check (length(trim(unit)) between 1 and 20),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  in_cart boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index grocery_carts_user_date_idx
  on public.grocery_carts (user_id, start_date desc);
create index grocery_items_cart_idx on public.grocery_items (cart_id);

grant select, insert, update, delete on public.grocery_carts to authenticated;
grant select, insert, update, delete on public.grocery_items to authenticated;

alter table public.grocery_carts enable row level security;
alter table public.grocery_items enable row level security;

create policy "Users can manage their own grocery carts"
on public.grocery_carts for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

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
    where cart.id = cart_id
      and cart.user_id = (select auth.uid())
      and cart.status = 'in_progress'
  )
);

create trigger grocery_carts_set_updated_at
before update on public.grocery_carts
for each row execute function public.set_updated_at();

create trigger grocery_items_set_updated_at
before update on public.grocery_items
for each row execute function public.set_updated_at();

create function public.guard_grocery_cart_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'completed' then
    raise exception 'Completed grocery carts cannot be changed';
  end if;
  if new.status = 'completed' then
    if not exists (select 1 from public.grocery_items item where item.cart_id = old.id) then
      raise exception 'Add at least one item before completing this cart';
    end if;
    select coalesce(sum(item.quantity * item.unit_price), 0)
    into new.total
    from public.grocery_items item
    where item.cart_id = old.id;
    new.completed_at := coalesce(new.completed_at, now());
  end if;
  return new;
end;
$$;

create trigger grocery_carts_completion_guard
before update on public.grocery_carts
for each row execute function public.guard_grocery_cart_update();

create function public.guard_grocery_item_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent_status text;
begin
  if tg_op = 'UPDATE' then
    select cart.status into parent_status
    from public.grocery_carts cart
    where cart.id = old.cart_id
    for share;
    if parent_status = 'completed' then
      raise exception 'Items in completed grocery carts cannot be changed';
    end if;
    select cart.status into parent_status
    from public.grocery_carts cart
    where cart.id = new.cart_id
    for share;
    if parent_status = 'completed' then
      raise exception 'Items in completed grocery carts cannot be changed';
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then
      return old;
    end if;
    select cart.status into parent_status
    from public.grocery_carts cart
    where cart.id = old.cart_id
    for share;
    if parent_status = 'completed' then
      raise exception 'Items in completed grocery carts cannot be changed';
    end if;
    return old;
  end if;

  select cart.status into parent_status
  from public.grocery_carts cart
  where cart.id = new.cart_id
  for share;
  if parent_status = 'completed' then
    raise exception 'Items in completed grocery carts cannot be changed';
  end if;
  return new;
end;
$$;

create trigger grocery_items_completion_guard
before insert or update or delete on public.grocery_items
for each row execute function public.guard_grocery_item_update();

create function public.complete_grocery_cart(p_cart_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  completed_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  update public.grocery_carts
  set status = 'completed'
  where id = p_cart_id
    and user_id = current_user_id
    and status = 'in_progress'
  returning id into completed_id;
  if completed_id is null then
    raise exception 'Grocery cart not found or already completed' using errcode = 'P0002';
  end if;
  return completed_id;
end;
$$;

create function public.reuse_grocery_items(p_cart_id uuid, p_items jsonb)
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
    where cart.id = p_cart_id
      and cart.user_id = current_user_id
      and cart.status = 'in_progress'
  ) then
    raise exception 'An active grocery cart is required' using errcode = 'P0002';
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

create function public.import_grocery_items(p_cart_id uuid, p_items jsonb)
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
  where cart.id = p_cart_id
    and cart.user_id = current_user_id
  for update;
  if cart_status is distinct from 'in_progress' then
    raise exception 'An active grocery cart is required' using errcode = 'P0002';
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
      where item.id = duplicate_item_id
        and item.cart_id = p_cart_id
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

revoke all on function public.complete_grocery_cart(uuid) from public, anon;
revoke all on function public.reuse_grocery_items(uuid, jsonb) from public, anon;
revoke all on function public.import_grocery_items(uuid, jsonb) from public, anon;
grant execute on function public.complete_grocery_cart(uuid) to authenticated;
grant execute on function public.reuse_grocery_items(uuid, jsonb) to authenticated;
grant execute on function public.import_grocery_items(uuid, jsonb) to authenticated;
