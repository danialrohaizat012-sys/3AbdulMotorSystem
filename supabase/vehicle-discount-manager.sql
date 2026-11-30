-- A motorcycle sale discount needs the same authority as a POS discount:
-- POS manager or owner (counter-only staff cannot reduce the price).
-- One-time reviewed upgrade; apply after vehicle-sale-discount.sql.
begin;
create function private.guard_vehicle_discount() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if NEW.sale_discount>OLD.sale_discount and not private.staff_can('pos_manage') then
  raise exception 'Diskaun motosikal memerlukan kebenaran pengurus POS atau owner.';
 end if;
 return NEW;
end;$$;
revoke all on function private.guard_vehicle_discount() from public,anon,authenticated;
create trigger vehicles_discount_guard before update on public.vehicles for each row execute function private.guard_vehicle_discount();
commit;
