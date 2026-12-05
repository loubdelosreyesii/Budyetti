create extension if not exists pg_cron with schema pg_catalog;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  default_currency char(3) not null default 'PHP'
    check (default_currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  issuer text not null check (length(trim(issuer)) between 1 and 80),
  network text not null check (length(trim(network)) between 1 and 40),
  credit_limit numeric(14, 2) check (credit_limit is null or credit_limit >= 0),
  currency char(3) not null default 'PHP' check (currency ~ '^[A-Z]{3}$'),
  apr numeric(5, 2) check (apr is null or apr between 0 and 100),
  billing_cycle_start_day smallint check (
    billing_cycle_start_day is null or billing_cycle_start_day between 1 and 31
  ),
  payment_due_day smallint check (
    payment_due_day is null or payment_due_day between 1 and 31
  ),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.statements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid not null,
  statement_start_date date not null,
  statement_end_date date not null,
  payment_due_date date not null,
  total_due numeric(14, 2) not null check (total_due >= 0),
  minimum_due numeric(14, 2) not null check (minimum_due >= 0),
  interest_amount numeric(14, 2) not null check (interest_amount >= 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  check (statement_start_date <= statement_end_date),
  check (minimum_due <= total_due),
  unique (card_id, statement_end_date),
  unique (id, user_id),
  foreign key (card_id, user_id)
    references public.credit_cards (id, user_id) on delete cascade
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  statement_id uuid not null,
  transaction_date date not null,
  description text not null check (length(trim(description)) between 1 and 240),
  amount numeric(14, 2) not null,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  foreign key (statement_id, user_id)
    references public.statements (id, user_id) on delete cascade
);

grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.user_settings to authenticated;
grant select, delete on public.credit_cards to authenticated;
grant insert (
  user_id, name, issuer, network, credit_limit, currency, apr,
  billing_cycle_start_day, payment_due_day
) on public.credit_cards to authenticated;
grant update (
  name, issuer, network, credit_limit, currency, apr,
  billing_cycle_start_day, payment_due_day
) on public.credit_cards to authenticated;
grant select, insert, update, delete on public.statements to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;

create index credit_cards_user_active_idx
  on public.credit_cards (user_id, name) where deleted_at is null;
create index credit_cards_user_deleted_idx
  on public.credit_cards (user_id, deleted_at) where deleted_at is not null;
create index statements_user_cycle_idx
  on public.statements (user_id, statement_end_date desc);
create index statements_user_card_cycle_idx
  on public.statements (user_id, card_id, statement_end_date desc);
create index transactions_user_statement_idx
  on public.transactions (user_id, statement_id, transaction_date);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger user_settings_set_updated_at
before update on public.user_settings
for each row execute function public.set_updated_at();

create trigger credit_cards_set_updated_at
before update on public.credit_cards
for each row execute function public.set_updated_at();

create function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (user_id) do nothing;
  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.create_profile_for_new_user();

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.credit_cards enable row level security;
alter table public.statements enable row level security;
alter table public.transactions enable row level security;

create policy "Users can read their own profile"
on public.profiles for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can update their own profile"
on public.profiles for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can read their own settings"
on public.user_settings for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own settings"
on public.user_settings for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own settings"
on public.user_settings for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can read their own cards"
on public.credit_cards for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own cards"
on public.credit_cards for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own cards"
on public.credit_cards for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can permanently delete their own cards"
on public.credit_cards for delete to authenticated
using ((select auth.uid()) = user_id);

create function public.soft_delete_credit_card(p_card_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  update public.credit_cards
  set deleted_at = now()
  where id = p_card_id
    and user_id = auth.uid()
    and deleted_at is null
  returning id into changed_id;
  if changed_id is null then
    raise exception 'Card not found or already archived' using errcode = 'P0002';
  end if;
  return changed_id;
end;
$$;

create function public.restore_credit_card(p_card_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  update public.credit_cards
  set deleted_at = null
  where id = p_card_id
    and user_id = auth.uid()
    and deleted_at > now() - interval '30 days'
  returning id into changed_id;
  if changed_id is null then
    raise exception 'Card not found or its 30-day recovery period has ended' using errcode = 'P0002';
  end if;
  return changed_id;
end;
$$;

revoke all on function public.soft_delete_credit_card(uuid) from public, anon;
revoke all on function public.restore_credit_card(uuid) from public, anon;
grant execute on function public.soft_delete_credit_card(uuid) to authenticated;
grant execute on function public.restore_credit_card(uuid) to authenticated;

create policy "Users can read their own statements"
on public.statements for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create statements for their own cards"
on public.statements for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.credit_cards card
    where card.id = card_id
      and card.user_id = (select auth.uid())
      and card.deleted_at is null
  )
);

create policy "Users can update their own statements"
on public.statements for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own statements"
on public.statements for delete to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can read their own transactions"
on public.transactions for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create transactions for their own statements"
on public.transactions for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.statements statement
    where statement.id = statement_id and statement.user_id = (select auth.uid())
  )
);

create policy "Users can update their own transactions"
on public.transactions for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own transactions"
on public.transactions for delete to authenticated
using ((select auth.uid()) = user_id);

create function public.save_confirmed_statement(p_statement jsonb, p_transactions jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  new_statement_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if jsonb_typeof(p_transactions) <> 'array' then
    raise exception 'Transactions must be a JSON array' using errcode = '22023';
  end if;

  insert into public.statements (
    user_id, card_id, statement_start_date, statement_end_date, payment_due_date,
    total_due, minimum_due, interest_amount, currency
  ) values (
    current_user_id,
    (p_statement ->> 'card_id')::uuid,
    (p_statement ->> 'statement_start_date')::date,
    (p_statement ->> 'statement_end_date')::date,
    (p_statement ->> 'payment_due_date')::date,
    (p_statement ->> 'total_due')::numeric,
    (p_statement ->> 'minimum_due')::numeric,
    (p_statement ->> 'interest_amount')::numeric,
    upper(p_statement ->> 'currency')
  )
  returning id into new_statement_id;

  insert into public.transactions (
    user_id, statement_id, transaction_date, description, amount, currency
  )
  select
    current_user_id,
    new_statement_id,
    (item ->> 'transaction_date')::date,
    item ->> 'description',
    (item ->> 'amount')::numeric,
    upper(coalesce(item ->> 'currency', p_statement ->> 'currency'))
  from jsonb_array_elements(p_transactions) as tx(item);

  return new_statement_id;
end;
$$;

revoke all on function public.save_confirmed_statement(jsonb, jsonb) from public, anon;
grant execute on function public.save_confirmed_statement(jsonb, jsonb) to authenticated;

create function public.purge_expired_cards()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count integer;
begin
  delete from public.credit_cards
  where deleted_at is not null
    and deleted_at <= now() - interval '30 days';
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.purge_expired_cards() from public, anon, authenticated;
grant execute on function public.purge_expired_cards() to service_role;

do $$
begin
  if not exists (
    select 1 from cron.job where jobname = 'budyetti-purge-expired-cards'
  ) then
    perform cron.schedule(
      'budyetti-purge-expired-cards',
      '15 3 * * *',
      'select public.purge_expired_cards();'
    );
  end if;
end;
$$;
