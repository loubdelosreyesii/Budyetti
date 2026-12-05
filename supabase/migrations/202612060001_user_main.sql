create table public.user_main (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.user_main (user_id, email)
select profile.user_id, auth_user.email
from public.profiles profile
join auth.users auth_user on auth_user.id = profile.user_id
on conflict (user_id) do nothing;

grant select, insert, update, delete on public.user_main to authenticated;

create trigger user_main_set_updated_at
before update on public.user_main
for each row execute function public.set_updated_at();

create function public.create_user_main_for_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_main (user_id, email)
  select new.user_id, auth_user.email
  from auth.users auth_user
  where auth_user.id = new.user_id
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger profiles_create_user_main
after insert on public.profiles
for each row execute function public.create_user_main_for_profile();

create function public.sync_user_main_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.user_main
  set email = new.email
  where user_id = new.id;
  return new;
end;
$$;

create trigger auth_user_email_updated
after update of email on auth.users
for each row
when (old.email is distinct from new.email)
execute function public.sync_user_main_email();

alter table public.user_main enable row level security;

create policy "Users can read their own account"
on public.user_main for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own account"
on public.user_main for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own account"
on public.user_main for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own account"
on public.user_main for delete to authenticated
using ((select auth.uid()) = user_id);
