create or replace function public.guard_grocery_cart_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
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
  elsif old.status = 'completed' and new.status = 'in_progress' then
    new.completed_at := null;
    new.total := 0;
  end if;
  return new;
end;
$$;
