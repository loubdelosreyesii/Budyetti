create table public.grocery_share_sessions (
  id uuid primary key default gen_random_uuid(),
  grocery_cart_id uuid not null references public.grocery_carts (id) on delete cascade,
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  access_code char(6) not null,
  max_coauthors integer not null default 3 check (max_coauthors between 1 and 10),
  duration_minutes integer not null default 60 check (duration_minutes in (30, 60, 120, 240, 1440)),
  expires_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.grocery_coauthor_sessions (
  id uuid primary key default gen_random_uuid(),
  share_session_id uuid not null references public.grocery_share_sessions (id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 60),
  session_token text not null unique,
  status text not null default 'ONLINE' check (status in ('ONLINE', 'EDITING', 'DISCONNECTED')),
  active_item_id uuid references public.grocery_items (id) on delete set null,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index grocery_share_sessions_cart_active_idx
  on public.grocery_share_sessions (grocery_cart_id, is_active, expires_at);
create unique index grocery_share_sessions_active_code_idx
  on public.grocery_share_sessions (access_code)
  where is_active;
create index grocery_coauthor_sessions_share_seen_idx
  on public.grocery_coauthor_sessions (share_session_id, last_seen_at desc);
create index grocery_coauthor_sessions_token_idx
  on public.grocery_coauthor_sessions (session_token);

alter table public.grocery_share_sessions enable row level security;
alter table public.grocery_coauthor_sessions enable row level security;

create function public.generate_grocery_access_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text := '';
  index_value integer;
begin
  loop
    candidate := '';
    for index_value in 1..6 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
    end loop;
    if not exists (
      select 1
      from public.grocery_share_sessions session
      where session.access_code = candidate
        and session.is_active
        and session.expires_at > now()
    ) then
      return candidate;
    end if;
  end loop;
end;
$$;

create function public.owner_grocery_share_state(p_cart_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_session public.grocery_share_sessions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.grocery_carts cart
    where cart.id = p_cart_id and cart.user_id = auth.uid()
  ) then
    raise exception 'Grocery cart not found' using errcode = 'P0002';
  end if;

  select session.* into saved_session
  from public.grocery_share_sessions session
  where session.grocery_cart_id = p_cart_id
    and session.owner_user_id = auth.uid()
    and session.is_active
    and session.expires_at > now()
  order by session.created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('session', null, 'coauthors', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'session', jsonb_build_object(
      'id', saved_session.id,
      'grocery_cart_id', saved_session.grocery_cart_id,
      'access_code', saved_session.access_code,
      'max_coauthors', saved_session.max_coauthors,
      'duration_minutes', saved_session.duration_minutes,
      'expires_at', saved_session.expires_at,
      'is_active', saved_session.is_active,
      'created_at', saved_session.created_at
    ),
    'coauthors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', coauthor.id,
        'display_name', coauthor.display_name,
        'status', case
          when coauthor.last_seen_at < now() - interval '20 seconds' then 'DISCONNECTED'
          else coauthor.status
        end,
        'active_item_id', coauthor.active_item_id,
        'joined_at', coauthor.joined_at,
        'last_seen_at', coauthor.last_seen_at
      ) order by coauthor.joined_at)
      from public.grocery_coauthor_sessions coauthor
      where coauthor.share_session_id = saved_session.id
        and coauthor.last_seen_at >= now() - interval '2 minutes'
        and coauthor.status <> 'DISCONNECTED'
    ), '[]'::jsonb)
  );
end;
$$;

create function public.create_grocery_share_session(
  p_cart_id uuid,
  p_duration_minutes integer default 60,
  p_max_coauthors integer default 3
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  saved_session public.grocery_share_sessions%rowtype;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_duration_minutes not in (30, 60, 120, 240, 1440) then
    raise exception 'Choose a supported sharing duration';
  end if;
  if p_max_coauthors not between 1 and 10 then
    raise exception 'Co-author limit must be between 1 and 10';
  end if;
  if not exists (
    select 1 from public.grocery_carts cart
    where cart.id = p_cart_id and cart.user_id = current_user_id and cart.status = 'in_progress'
  ) then
    raise exception 'Only an active grocery cart can be shared' using errcode = 'P0002';
  end if;
  update public.grocery_share_sessions
  set is_active = false
  where is_active and expires_at <= now();

  update public.grocery_share_sessions
  set is_active = false
  where grocery_cart_id = p_cart_id
    and owner_user_id = current_user_id
    and is_active;

  insert into public.grocery_share_sessions (
    grocery_cart_id, owner_user_id, access_code, max_coauthors,
    duration_minutes, expires_at, is_active
  )
  values (
    p_cart_id, current_user_id, public.generate_grocery_access_code(),
    p_max_coauthors, p_duration_minutes, now() + make_interval(mins => p_duration_minutes), true
  )
  returning * into saved_session;
  return public.owner_grocery_share_state(p_cart_id);
end;
$$;

create function public.update_grocery_share_session(
  p_cart_id uuid,
  p_duration_minutes integer,
  p_max_coauthors integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_duration_minutes not in (30, 60, 120, 240, 1440) then
    raise exception 'Choose a supported sharing duration';
  end if;
  if p_max_coauthors not between 1 and 10 then
    raise exception 'Co-author limit must be between 1 and 10';
  end if;
  update public.grocery_share_sessions session
  set duration_minutes = p_duration_minutes,
      max_coauthors = p_max_coauthors,
      expires_at = greatest(session.expires_at, now()) + make_interval(
        mins => p_duration_minutes - session.duration_minutes
      )
  where session.grocery_cart_id = p_cart_id
    and session.owner_user_id = auth.uid()
    and session.is_active
    and session.expires_at > now();
  if not found then
    raise exception 'No active sharing session is available';
  end if;
  return public.owner_grocery_share_state(p_cart_id);
end;
$$;

create function public.regenerate_grocery_share_code(p_cart_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  update public.grocery_share_sessions
  set is_active = false
  where is_active and expires_at <= now();
  update public.grocery_share_sessions session
  set access_code = public.generate_grocery_access_code()
  where session.grocery_cart_id = p_cart_id
    and session.owner_user_id = auth.uid()
    and session.is_active
    and session.expires_at > now();
  if not found then
    raise exception 'No active sharing session is available';
  end if;
  delete from public.grocery_coauthor_sessions coauthor
  using public.grocery_share_sessions session
  where coauthor.share_session_id = session.id
    and session.grocery_cart_id = p_cart_id
    and session.owner_user_id = auth.uid()
    and session.is_active;
  return public.owner_grocery_share_state(p_cart_id);
end;
$$;

create function public.remove_grocery_coauthor(p_cart_id uuid, p_coauthor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  delete from public.grocery_coauthor_sessions coauthor
  using public.grocery_share_sessions session
  where coauthor.id = p_coauthor_id
    and coauthor.share_session_id = session.id
    and session.grocery_cart_id = p_cart_id
    and session.owner_user_id = auth.uid();
  return public.owner_grocery_share_state(p_cart_id);
end;
$$;

create function public.join_grocery_share(
  p_access_code text,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_session public.grocery_share_sessions%rowtype;
  saved_coauthor public.grocery_coauthor_sessions%rowtype;
  active_count integer;
  owner_display_name text;
  cart_name text;
begin
  perform pg_advisory_xact_lock(hashtext(upper(trim(p_access_code))));
  select session.* into saved_session
  from public.grocery_share_sessions session
  where session.access_code = upper(trim(p_access_code))
    and session.is_active
    and session.expires_at > now();
  if not found then
    raise exception 'This invite code has expired or is invalid.' using errcode = 'P0002';
  end if;

  update public.grocery_coauthor_sessions
  set status = 'DISCONNECTED', active_item_id = null
  where share_session_id = saved_session.id
    and last_seen_at < now() - interval '2 minutes'
    and status <> 'DISCONNECTED';

  select count(*) into active_count
  from public.grocery_coauthor_sessions coauthor
  where coauthor.share_session_id = saved_session.id
    and coauthor.last_seen_at >= now() - interval '2 minutes'
    and coauthor.status <> 'DISCONNECTED';
  if active_count >= saved_session.max_coauthors then
    select cart.name, coalesce(profile.display_name, 'List owner')
    into cart_name, owner_display_name
    from public.grocery_carts cart
    left join public.profiles profile on profile.user_id = cart.user_id
    where cart.id = saved_session.grocery_cart_id;
    raise exception 'MAX_COAUTHORS|%|%|%', cart_name, owner_display_name, saved_session.max_coauthors
      using errcode = 'P0001';
  end if;

  insert into public.grocery_coauthor_sessions (
    share_session_id,
    display_name,
    session_token,
    status
  )
  values (
    saved_session.id,
    coalesce(nullif(trim(p_display_name), ''), 'Guest ' || (active_count + 1)),
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    'ONLINE'
  )
  returning * into saved_coauthor;

  return jsonb_build_object(
    'token', saved_coauthor.session_token,
    'coauthor_id', saved_coauthor.id,
    'cart_id', saved_session.grocery_cart_id,
    'expires_at', saved_session.expires_at
  );
end;
$$;

create function public.grocery_coauthor_state(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_coauthor public.grocery_coauthor_sessions%rowtype;
  saved_session public.grocery_share_sessions%rowtype;
  owner_name text;
begin
  select coauthor.* into saved_coauthor
  from public.grocery_coauthor_sessions coauthor
  join public.grocery_share_sessions session on session.id = coauthor.share_session_id
  where coauthor.session_token = p_token
    and session.is_active
    and session.expires_at > now()
    and coauthor.status <> 'DISCONNECTED'
  for update of coauthor;
  if not found then
    raise exception 'Your temporary grocery editing session has ended.' using errcode = 'P0002';
  end if;
  select session.* into saved_session
  from public.grocery_share_sessions session
  where session.id = saved_coauthor.share_session_id;
  update public.grocery_coauthor_sessions
  set last_seen_at = now(), status = case when status = 'EDITING' then status else 'ONLINE' end
  where id = saved_coauthor.id;
  select coalesce((
    select profile.display_name
    from public.profiles profile
    where profile.user_id = saved_session.owner_user_id
  ), 'List owner') into owner_name;

  return jsonb_build_object(
    'coauthor_id', saved_coauthor.id,
    'display_name', saved_coauthor.display_name,
    'expires_at', saved_session.expires_at,
    'max_coauthors', saved_session.max_coauthors,
    'owner_name', owner_name,
    'cart', (
      select jsonb_build_object(
        'id', cart.id, 'name', cart.name, 'frequency', cart.frequency,
        'start_date', cart.start_date, 'end_date', cart.end_date,
        'currency', cart.currency, 'status', cart.status
      )
      from public.grocery_carts cart
      where cart.id = saved_session.grocery_cart_id
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', item.id, 'cart_id', item.cart_id, 'name', item.name,
        'quantity', item.quantity, 'unit', item.unit,
        'unit_price', item.unit_price, 'in_cart', item.in_cart,
        'created_at', item.created_at, 'updated_at', item.updated_at
      ) order by item.created_at, item.id)
      from public.grocery_items item
      where item.cart_id = saved_session.grocery_cart_id
    ), '[]'::jsonb),
    'coauthors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', coauthor.id, 'display_name', coauthor.display_name,
        'status', case
          when coauthor.last_seen_at < now() - interval '20 seconds' then 'DISCONNECTED'
          else coauthor.status
        end,
        'active_item_id', coauthor.active_item_id
      ) order by coauthor.joined_at)
      from public.grocery_coauthor_sessions coauthor
      where coauthor.share_session_id = saved_session.id
        and coauthor.last_seen_at >= now() - interval '2 minutes'
        and coauthor.status <> 'DISCONNECTED'
    ), '[]'::jsonb)
  );
end;
$$;

create function public.mutate_grocery_coauthor_item(
  p_token text,
  p_action text,
  p_item jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_coauthor public.grocery_coauthor_sessions%rowtype;
  saved_session public.grocery_share_sessions%rowtype;
  saved_item public.grocery_items%rowtype;
  item_id uuid;
begin
  select coauthor.* into saved_coauthor
  from public.grocery_coauthor_sessions coauthor
  join public.grocery_share_sessions session on session.id = coauthor.share_session_id
  where coauthor.session_token = p_token
    and session.is_active
    and session.expires_at > now()
    and coauthor.status <> 'DISCONNECTED'
  for update of coauthor;
  if not found then
    raise exception 'Your temporary grocery editing session has ended.';
  end if;
  select session.* into saved_session
  from public.grocery_share_sessions session
  where session.id = saved_coauthor.share_session_id;
  if not exists (
    select 1 from public.grocery_carts cart
    where cart.id = saved_session.grocery_cart_id and cart.status = 'in_progress'
  ) then
    raise exception 'This grocery cart is no longer editable.';
  end if;

  if p_action = 'presence' then
    update public.grocery_coauthor_sessions
    set status = case when nullif(p_item ->> 'item_id', '') is null then 'ONLINE' else 'EDITING' end,
        active_item_id = nullif(p_item ->> 'item_id', '')::uuid,
        last_seen_at = now()
    where id = saved_coauthor.id;
  elsif p_action = 'add' then
    insert into public.grocery_items (cart_id, name, quantity, unit, unit_price, in_cart)
    values (
      saved_session.grocery_cart_id,
      trim(p_item ->> 'name'),
      (p_item ->> 'quantity')::numeric,
      trim(p_item ->> 'unit'),
      (p_item ->> 'unit_price')::numeric,
      coalesce((p_item ->> 'in_cart')::boolean, false)
    )
    returning * into saved_item;
  elsif p_action in ('edit', 'toggle') then
    item_id := (p_item ->> 'id')::uuid;
    update public.grocery_items item
    set name = case when p_action = 'edit' then trim(p_item ->> 'name') else item.name end,
        quantity = case when p_action = 'edit' then (p_item ->> 'quantity')::numeric else item.quantity end,
        unit = case when p_action = 'edit' then trim(p_item ->> 'unit') else item.unit end,
        unit_price = case when p_action = 'edit' then (p_item ->> 'unit_price')::numeric else item.unit_price end,
        in_cart = case when p_action = 'toggle' then not item.in_cart else item.in_cart end
    where item.id = item_id
      and item.cart_id = saved_session.grocery_cart_id
    returning * into saved_item;
    if saved_item.id is null then
      raise exception 'Grocery item not found';
    end if;
  elsif p_action = 'delete' then
    item_id := (p_item ->> 'id')::uuid;
    delete from public.grocery_items item
    where item.id = item_id
      and item.cart_id = saved_session.grocery_cart_id;
    if not found then raise exception 'Grocery item not found'; end if;
  else
    raise exception 'Unsupported grocery item action';
  end if;

  update public.grocery_coauthor_sessions
  set status = 'ONLINE', active_item_id = null, last_seen_at = now()
  where id = saved_coauthor.id and p_action <> 'presence';
  return public.grocery_coauthor_state(p_token);
end;
$$;

create function public.end_grocery_coauthor_session(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.grocery_coauthor_sessions
  set status = 'DISCONNECTED', active_item_id = null, last_seen_at = now()
  where session_token = p_token;
  return found;
end;
$$;

revoke all on function public.generate_grocery_access_code() from public, anon, authenticated;
revoke all on function public.owner_grocery_share_state(uuid) from public, anon;
revoke all on function public.create_grocery_share_session(uuid, integer, integer) from public, anon;
revoke all on function public.update_grocery_share_session(uuid, integer, integer) from public, anon;
revoke all on function public.regenerate_grocery_share_code(uuid) from public, anon;
revoke all on function public.remove_grocery_coauthor(uuid, uuid) from public, anon;
revoke all on function public.join_grocery_share(text, text) from public;
revoke all on function public.grocery_coauthor_state(text) from public;
revoke all on function public.mutate_grocery_coauthor_item(text, text, jsonb) from public;
revoke all on function public.end_grocery_coauthor_session(text) from public;
grant execute on function public.owner_grocery_share_state(uuid) to authenticated;
grant execute on function public.create_grocery_share_session(uuid, integer, integer) to authenticated;
grant execute on function public.update_grocery_share_session(uuid, integer, integer) to authenticated;
grant execute on function public.regenerate_grocery_share_code(uuid) to authenticated;
grant execute on function public.remove_grocery_coauthor(uuid, uuid) to authenticated;
grant execute on function public.join_grocery_share(text, text) to anon, authenticated;
grant execute on function public.grocery_coauthor_state(text) to anon, authenticated;
grant execute on function public.mutate_grocery_coauthor_item(text, text, jsonb) to anon, authenticated;
grant execute on function public.end_grocery_coauthor_session(text) to anon, authenticated;

revoke all on public.grocery_share_sessions from public, anon, authenticated;
revoke all on public.grocery_coauthor_sessions from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'grocery_items'
  ) then
    alter publication supabase_realtime add table public.grocery_items;
  end if;
exception
  when undefined_object then
    null;
end;
$$;
