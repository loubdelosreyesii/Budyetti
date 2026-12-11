alter table public.user_settings
  add column near_limit_percentage numeric(5, 2) not null default 20
    check (near_limit_percentage between 0 and 100);
