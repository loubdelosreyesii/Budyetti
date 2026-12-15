alter table public.user_settings
  add column if not exists username text
    check (username is null or char_length(username) between 1 and 30);
