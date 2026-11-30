-- Stock deletion follows the same permissions as editing stock.
-- Read-only inventory staff cannot delete; a catalogue listing needs catalogue
-- permission; a reservation with a buyer can only be removed by the owner.
-- One-time reviewed upgrade; apply after staff-delete-inventory.sql.
begin;
create or replace function public.delete_unused_vehicle(p_vehicle bigint,p_version integer)
returns void language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 actor_name text;
 actor_role text;
 vehicle public.vehicles;
begin
 select display_name,role into actor_name,actor_role from public.staff
 where id=actor and enabled and not must_change_password;
 if not found or not private.staff_can('inventory_edit') then raise exception 'Akses Inventori: edit diperlukan untuk padam stok.'; end if;

 select * into vehicle from public.vehicles where id=p_vehicle for update;
 if not found then raise exception 'Stok tidak dijumpai.'; end if;
 if vehicle.version is distinct from p_version then
  raise exception 'Stok telah berubah. Buka semula rekod sebelum memadam.';
 end if;
 if vehicle.status='sold' then
  raise exception 'Rekod jualan motosikal tidak boleh dipadam. Nombor plat rekod Sold boleh digunakan semula.';
 end if;
 if vehicle.published and not private.staff_can('publish_catalogue') then
  raise exception 'Stok ini dipaparkan di katalog. Minta staf yang boleh urus katalog untuk sembunyikan atau padam.';
 end if;
 if trim(vehicle.buyer)<>'' and actor_role<>'owner' then
  raise exception 'Stok ini sudah ditempah oleh %. Hanya owner boleh padam tempahan.',vehicle.buyer;
 end if;
 begin
  delete from public.vehicles where id=p_vehicle;
 exception when foreign_key_violation then
  raise exception 'Stok ini mempunyai rekod bayaran, perakaunan atau pergerakan stok. Rekod asal perlu disimpan.';
 end;
 insert into public.audit_log(record_kind,record_id,action,actor,actor_name)
 values('vehicles',p_vehicle,'DELETE',actor,actor_name);
end;
$$;
revoke all on function public.delete_unused_vehicle(bigint,integer) from public,anon;
grant execute on function public.delete_unused_vehicle(bigint,integer) to authenticated;
commit;
