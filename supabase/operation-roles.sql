-- Keep existing motor discount settings independent of garage POS rights.
do $$
declare fn regprocedure; def text;
begin
 foreach fn in array array['private.guard_vehicle()'::regprocedure,'private.guard_vehicle_discount()'::regprocedure,'public.sell_vehicle(bigint,integer,uuid,jsonb)'::regprocedure] loop
  def:=pg_get_functiondef(fn);
  if position('private.staff_can(''pos_' in def)=0 then raise exception 'Unexpected function %',fn;end if;
  execute replace(replace(def,'private.staff_can(''pos_sell'')','private.staff_can(''motor_sell'')'),'private.staff_can(''pos_manage'')','private.staff_can(''motor_discount'')');
 end loop;
end;$$;
create or replace function private.staff_can(action text) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.staff s where s.id=auth.uid() and s.enabled and not s.must_change_password and
 (s.role='owner' or case
 when action='inventory_view' then s.role in ('inventory','both')
 when action='garage_view' then s.role in ('garage','both')
 when action in ('inventory_edit','publish_catalogue','manage_whatsapp','manage_photos') then s.role in ('inventory','both') and coalesce((s.permissions->>action)::boolean,false)
 when action='garage_edit' then s.role in ('garage','both') and coalesce((s.permissions->>action)::boolean,false)
 when action='receive_payments' then coalesce((s.permissions->>action)::boolean,false)
 when action in ('motor_sell','motor_discount') then s.role in ('inventory','both') and coalesce((s.permissions->>(case when action='motor_sell' then 'pos_sell' else 'pos_manage' end))::boolean,false)
 when action in ('pos_sell','pos_manage') then s.role in ('garage','both') and coalesce((s.permissions->>action)::boolean,false)
 when action='pos_view' then s.role in ('garage','both') and (coalesce((s.permissions->>'pos_sell')::boolean,false) or coalesce((s.permissions->>'pos_manage')::boolean,false))
 else false end));
$$;
create policy operation_products_scope on public.pos_products as restrictive for all to authenticated
 using ((select private.staff_can('garage_view'))) with check ((select private.staff_can('garage_view')));
create policy operation_moves_scope on public.pos_stock_moves as restrictive for all to authenticated
 using ((select private.staff_can('garage_view')) and (vehicle_id is null or (select private.staff_can('inventory_view'))))
 with check ((select private.staff_can('garage_view')) and (vehicle_id is null or (select private.staff_can('inventory_view'))));
