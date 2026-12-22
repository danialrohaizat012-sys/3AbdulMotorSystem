CREATE OR REPLACE FUNCTION private.guard_vehicle()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare net bigint; role_name text; key text; dup boolean;
begin
 if not private.staff_can('inventory_view') then raise exception 'Akses inventori tidak dibenarkan.';end if;
 if TG_OP='INSERT' and not private.staff_can('inventory_edit') then raise exception 'Anda hanya mempunyai akses baca inventori.';end if;
 if TG_OP='UPDATE' and not private.staff_can('inventory_edit') and (to_jsonb(NEW)-array['paid','version','updated_at']) is distinct from (to_jsonb(OLD)-array['paid','version','updated_at']) then raise exception 'Anda tidak dibenarkan mengubah stok.';end if;
 if not private.staff_can('publish_catalogue') and ((TG_OP='INSERT' and NEW.published) or (TG_OP='UPDATE' and NEW.published is distinct from OLD.published)) then raise exception 'Anda tidak dibenarkan mengubah paparan katalog.';end if;
 if not private.staff_can('manage_photos') and ((TG_OP='INSERT' and (NEW.photo<>'' or cardinality(NEW.photos)>0)) or (TG_OP='UPDATE' and (NEW.photos is distinct from OLD.photos or NEW.photo is distinct from OLD.photo))) then raise exception 'Anda tidak dibenarkan mengubah foto stok.';end if;
 select role into role_name from public.staff where id=auth.uid() and enabled;
 NEW.plate:=upper(trim(NEW.plate));NEW.chassis:=upper(trim(NEW.chassis));
 if TG_OP='UPDATE' then
  NEW.version:=OLD.version+1;
  if NEW.sale_discount<>OLD.sale_discount then
   if not private.staff_can('pos_sell') or OLD.status='sold'
    or (NEW.sale_discount<OLD.sale_discount and not (
     role_name='owner' and OLD.status='reserved' and NEW.status='available'
     and OLD.paid=0 and NEW.sale_discount=0 and NEW.price=OLD.price+OLD.sale_discount
     and NEW.buyer='' and NEW.buyer_phone='' and NEW.sale_seller is null))
    or (role_name<>'owner' and (NEW.price>=OLD.price or OLD.price-NEW.price<>NEW.sale_discount-OLD.sale_discount)) then
    raise exception 'Diskaun jualan tidak sah atau akses kaunter tidak dibenarkan.';
   end if;
  elsif NEW.price<>OLD.price and role_name is distinct from 'owner' then
   raise exception 'Hanya owner boleh mengubah harga jualan.';
  end if;
  if OLD.status='sold' and NEW.status<>'sold' and role_name is distinct from 'owner' then raise exception 'Hanya owner boleh membuka semula jualan.';end if;
 end if;
 if TG_OP='INSERT' and NEW.sale_discount<>0 then raise exception 'Rekod diskaun melalui jualan motosikal.';end if;
 if not private.valid_job_items(NEW.prep_items) then raise exception 'Pecahan kos persediaan tidak sah.';end if;
 NEW.prep:=private.job_total(NEW.prep_items);
 select coalesce(sum(amount),0) into net from public.payments where vehicle_id=NEW.id;
 if NEW.paid<>net then raise exception 'Bayaran mesti direkod melalui transaksi bayaran.';end if;
 if NEW.paid>NEW.price then raise exception 'Harga tidak boleh lebih rendah daripada bayaran yang sudah diterima.';end if;
 if NEW.published and NEW.price<=0 then raise exception 'Masukkan harga jualan sebelum paparkan stok di katalog.';end if;
 if NEW.status='sold' then
  if NEW.price<=0 or NEW.paid<>NEW.price or trim(NEW.buyer)='' or trim(NEW.buyer_phone)='' then raise exception 'Sold memerlukan harga sah, nama dan telefon pembeli serta bayaran penuh.';end if;
  if TG_OP='INSERT' then NEW.sold_at:=now();elsif OLD.status<>'sold' then NEW.sold_at:=now();else NEW.sold_at:=OLD.sold_at;end if;
 else NEW.sold_at:=null;end if;
 if NEW.status<>'sold' and NEW.plate<>'' and (TG_OP='INSERT' or OLD.status='sold' or regexp_replace(NEW.plate,'[^A-Z0-9]','','g')<>regexp_replace(OLD.plate,'[^A-Z0-9]','','g')) then
  perform pg_advisory_xact_lock(hashtext('3am-plate'),hashtext(regexp_replace(NEW.plate,'[^A-Z0-9]','','g')));
  select exists(select 1 from public.vehicles where id<>NEW.id and status<>'sold' and regexp_replace(upper(plate),'[^A-Z0-9]','','g')=regexp_replace(NEW.plate,'[^A-Z0-9]','','g')) into dup;
  if dup and length(trim(NEW.duplicate_reason))<5 then raise exception 'Nombor plat ini sudah ada dalam stok aktif. Semak atau isi sebab rekod pendua.';end if;
 end if;
 if cardinality(NEW.photos)>10 then raise exception 'Maksimum 10 gambar setiap stok.';end if;
 if NEW.photo<>'' and not NEW.photo=any(NEW.photos) then NEW.photos:=array_prepend(NEW.photo,NEW.photos);end if;
 if cardinality(NEW.photos)>10 then raise exception 'Maksimum 10 gambar setiap stok.';end if;
 NEW.photo:=coalesce(NEW.photos[1],'');
 foreach key in array NEW.photos loop
  if key!~'^[a-z0-9-]+\.(jpg|png|webp)$' or not exists(select 1 from storage.objects where bucket_id='vehicle-photos' and name=key) then raise exception 'Foto tidak tersedia. Muat naik gambar semula.';end if;
 end loop;
 return NEW;
end;$function$
;
create table public.motor_cancellations(
 id uuid primary key default gen_random_uuid(), vehicle_id bigint not null, sold_at timestamptz not null,
 cancelled_at timestamptz not null default now(), actor uuid not null default auth.uid(),
 reason text not null check(length(trim(reason)) between 5 and 400),
 original_sale jsonb not null, unique(vehicle_id,sold_at)
);
alter table public.motor_cancellations enable row level security;
revoke all on public.motor_cancellations from anon,public,authenticated;
grant select,insert on public.motor_cancellations to authenticated;
create policy cancellations_owner on public.motor_cancellations for all to authenticated
 using((select private.accounting_owner())) with check((select private.accounting_owner()) and actor=auth.uid());
create function public.cancel_motor_sale(p_vehicle bigint,p_sold_at timestamptz,p_price bigint,p_reason text)
 returns void language plpgsql security invoker set search_path='' as $$
declare v public.vehicles; item record; refunded bigint:=0;
begin
 if private.accounting_owner() is not true then raise exception 'Hanya owner boleh membatalkan jualan.';end if;
 if p_reason is null or length(trim(p_reason)) not between 5 and 400 then raise exception 'Isi sebab pembatalan (5 hingga 400 aksara).';end if;
 select * into v from public.vehicles where id=p_vehicle for update;
 if v.status is distinct from 'sold' or v.sold_at is null or v.sold_at is distinct from p_sold_at or v.price is distinct from p_price or v.paid<>v.price then
  raise exception 'Jualan sudah berubah atau dibatalkan. Muat semula rekod.';
 end if;
 insert into public.motor_cancellations(vehicle_id,sold_at,reason,original_sale)
 values(v.id,v.sold_at,trim(p_reason),jsonb_build_object('brand',v.brand,'model',v.model,'plate',v.plate,'stock_no',v.stock_no,'buyer',v.buyer,'buyer_phone',v.buyer_phone,'price',v.price,'discount',v.sale_discount,'seller',v.sale_seller));
 update public.vehicles set status='reserved' where id=v.id;
 for item in select p.id,p.method,p.amount+coalesce((select sum(r.amount) from public.payments r where r.reverses_id=p.id),0) remaining
 from public.payments p where p.vehicle_id=v.id and p.amount>0 order by p.id loop
  if item.remaining>0 then
   insert into public.payments(request_id,vehicle_id,amount,method,purpose,note,reverses_id,created_by)
   values(gen_random_uuid(),v.id,-item.remaining,item.method,'refund','Batal jualan motor · '||trim(p_reason),item.id,auth.uid());
   refunded:=refunded+item.remaining;
  end if;
 end loop;
 if refunded<>v.paid then raise exception 'Jumlah bayaran tidak sepadan. Pembatalan dihentikan.';end if;
 update public.vehicles set status='available',buyer='',buyer_phone='',sale_seller=null,price=v.price+v.sale_discount,sale_discount=0 where id=v.id and paid=0 and status='reserved';
 if not found then raise exception 'Stok gagal dipulihkan.';end if;
end;$$;
revoke all on function public.cancel_motor_sale(bigint,timestamptz,bigint,text) from public,anon;
grant execute on function public.cancel_motor_sale(bigint,timestamptz,bigint,text) to authenticated;
